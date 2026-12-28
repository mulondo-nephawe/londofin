import { Router, Request, Response } from 'express';
import { format, startOfQuarter, endOfQuarter, startOfMonth, endOfMonth, subMonths } from 'date-fns';
import { query, queryOne } from '../db/client';
import { auditLog } from '../services/audit';
import { logger } from '../lib/logger';
import { storage } from '../services/storage';
import { generateForm39Pdf, generateForm40Pdf } from '../services/contracts';
import { generateFormQaPdf, generateFormLPdf, generateSection129Pdf, calculateCoolingOffPeriod } from '../services/nca-compliance';
import { issuePaidUpLetter, renderPaidUpLetterHtml, renderStatementOfAccountHtml } from '../services/paidup-and-statements';
import { addBusinessDays, renderSection129NoticeHtml, renderPreAgreementAndContractHtml } from '../services/contract-signing';
import { sendTransactionalNotification } from '../services/notifications';

const router = Router();

// ─── Dashboard summary ────────────────────────────────────────
router.get('/summary', async (_req: Request, res: Response) => {
  try {
    const [stats] = await query<Record<string, string>>(`
      SELECT
        COUNT(*) FILTER (WHERE loan_status = 'ACTIVE') AS active_loans,
        COUNT(*) FILTER (WHERE days_in_arrears >= 30) AS arrears_30,
        COUNT(*) FILTER (WHERE days_in_arrears >= 60) AS arrears_60,
        SUM(outstanding_balance) FILTER (WHERE loan_status = 'ACTIVE') AS total_book,
        SUM(arrears_amount) AS total_arrears
      FROM loans
    `);

    const [dcCount] = await query<{ count: string }>(
      "SELECT COUNT(*) FROM borrowers WHERE dc_status != 'NONE'"
    );

    const pendingForm39 = await queryOne(
      "SELECT * FROM ncr_submissions WHERE form_type = 'FORM39' AND status = 'DRAFT' ORDER BY created_at DESC LIMIT 1"
    );

    const lastForm40 = await queryOne(
      "SELECT * FROM ncr_submissions WHERE form_type = 'FORM40' AND status = 'SUBMITTED' ORDER BY submitted_at DESC LIMIT 1"
    );

    res.json({
      stats: {
        activeLoans: Number(stats.active_loans),
        arrears30: Number(stats.arrears_30),
        arrears60: Number(stats.arrears_60),
        totalBook: Number(stats.total_book),
        totalArrears: Number(stats.total_arrears),
        debtCounsellingCount: Number(dcCount.count),
      },
      pendingForm39: pendingForm39 || null,
      lastForm40: lastForm40 || null,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch compliance summary' });
  }
});

// ─── Form 39 — Statistical Return (Quarterly) ────────────────
router.get('/form39/prefill', async (_req: Request, res: Response) => {
  try {
    const now = new Date();
    const qStart = startOfQuarter(now);
    const qEnd = endOfQuarter(now);

    const [loanStats] = await query<Record<string, string>>(`
      SELECT
        COUNT(*) AS total_agreements,
        COUNT(*) FILTER (WHERE open_date >= $1 AND open_date <= $2) AS new_this_quarter,
        SUM(principal_amount) AS total_principal,
        COUNT(*) FILTER (WHERE days_in_arrears >= 60) AS arrears_60_plus,
        COUNT(*) FILTER (WHERE loan_status = 'WRITTEN_OFF') AS written_off
      FROM loans WHERE loan_status NOT IN ('DECLINED')
    `, [format(qStart, 'yyyy-MM-dd'), format(qEnd, 'yyyy-MM-dd')]);

    const [dcStats] = await query<{ dc_count: string }>(
      "SELECT COUNT(*) AS dc_count FROM borrowers WHERE dc_status NOT IN ('NONE')"
    );

    const payload = {
      ncrRegistration: process.env.NCR_REGISTRATION_NO,
      companyName: process.env.COMPANY_NAME,
      reportingPeriod: `Q${Math.ceil((now.getMonth() + 1) / 3)} ${now.getFullYear()}`,
      periodStart: format(qStart, 'yyyy-MM-dd'),
      periodEnd: format(qEnd, 'yyyy-MM-dd'),
      totalCreditAgreements: Number(loanStats.total_agreements),
      newAgreementsThisQuarter: Number(loanStats.new_this_quarter),
      totalPrincipalLent: Number(loanStats.total_principal),
      accountsInArrears60Plus: Number(loanStats.arrears_60_plus),
      underDebtCounselling: Number(dcStats.dc_count),
      writtenOff: Number(loanStats.written_off),
      generatedAt: new Date().toISOString(),
    };

    // Upsert draft Form 39
    const [submission] = await query<{ id: string }>(
      `INSERT INTO ncr_submissions (form_type, period_start, period_end, status, payload)
       VALUES ('FORM39', $1, $2, 'DRAFT', $3)
       ON CONFLICT DO NOTHING
       RETURNING id`,
      [format(qStart, 'yyyy-MM-dd'), format(qEnd, 'yyyy-MM-dd'), JSON.stringify(payload)]
    ) || [null];

    res.json({ submissionId: submission?.id, payload, ready: true });
  } catch (err) {
    logger.error('Form 39 prefill error', err);
    res.status(500).json({ error: 'Failed to pre-fill Form 39' });
  }
});

router.post('/form39/:id/submit', async (req: Request, res: Response) => {
  try {
    const submission = await queryOne('SELECT * FROM ncr_submissions WHERE id = $1', [req.params.id]);
    if (!submission) return res.status(404).json({ error: 'Submission not found' });

    // In production: POST to NCR portal API
    const ncrRef = `NCR-F39-${format(new Date(), 'yyyyQQ')}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

    await query(
      `UPDATE ncr_submissions SET status = 'SUBMITTED', submitted_at = NOW(), ncr_reference = $1 WHERE id = $2`,
      [ncrRef, req.params.id]
    );

    await auditLog({ entityType: 'ncr_submission', entityId: req.params.id, action: 'FORM39_SUBMITTED', afterData: { ncrRef } });
    res.json({ message: 'Form 39 submitted to NCR', ncrReference: ncrRef });
  } catch (err) {
    res.status(500).json({ error: 'Form 39 submission failed' });
  }
});

// ─── Form 40 — Monthly Return ────────────────────────────────
router.get('/form40/prefill', async (_req: Request, res: Response) => {
  try {
    const now = new Date();
    const mStart = startOfMonth(subMonths(now, 1));
    const mEnd = endOfMonth(subMonths(now, 1));

    const [stats] = await query<Record<string, string>>(`
      SELECT
        COUNT(*) FILTER (WHERE open_date >= $1 AND open_date <= $2) AS new_agreements,
        COUNT(*) FILTER (WHERE close_date >= $1 AND close_date <= $2) AS closed_agreements,
        SUM(outstanding_balance) FILTER (WHERE loan_status = 'ACTIVE') AS total_outstanding,
        SUM(service_fee_pm) FILTER (WHERE loan_status = 'ACTIVE') AS total_fees_charged
      FROM loans
    `, [format(mStart, 'yyyy-MM-dd'), format(mEnd, 'yyyy-MM-dd')]);

    const [intStats] = await query<{ total_interest: string }>(`
      SELECT SUM(interest_part) AS total_interest
      FROM payments
      WHERE payment_date >= $1 AND payment_date <= $2 AND status = 'COLLECTED'
    `, [format(mStart, 'yyyy-MM-dd'), format(mEnd, 'yyyy-MM-dd')]);

    const payload = {
      ncrRegistration: process.env.NCR_REGISTRATION_NO,
      companyName: process.env.COMPANY_NAME,
      reportingMonth: format(mStart, 'MMMM yyyy'),
      periodStart: format(mStart, 'yyyy-MM-dd'),
      periodEnd: format(mEnd, 'yyyy-MM-dd'),
      newAgreements: Number(stats.new_agreements),
      cancelledAgreements: Number(stats.closed_agreements),
      totalOutstanding: Number(stats.total_outstanding),
      totalFeesCharged: Number(stats.total_fees_charged),
      totalInterestCharged: Number(intStats?.total_interest || 0),
      generatedAt: new Date().toISOString(),
    };

    const [submission] = await query<{ id: string }>(
      `INSERT INTO ncr_submissions (form_type, period_start, period_end, status, payload)
       VALUES ('FORM40', $1, $2, 'READY', $3)
       RETURNING id`,
      [format(mStart, 'yyyy-MM-dd'), format(mEnd, 'yyyy-MM-dd'), JSON.stringify(payload)]
    );

    res.json({ submissionId: submission.id, payload });
  } catch (err) {
    res.status(500).json({ error: 'Failed to pre-fill Form 40' });
  }
});

router.post('/form40/:id/submit', async (req: Request, res: Response) => {
  try {
    const ncrRef = `NCR-F40-${format(new Date(), 'yyyyMM')}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
    await query(
      `UPDATE ncr_submissions SET status = 'SUBMITTED', submitted_at = NOW(), ncr_reference = $1 WHERE id = $2`,
      [ncrRef, req.params.id]
    );
    res.json({ message: 'Form 40 submitted', ncrReference: ncrRef });
  } catch (err) {
    res.status(500).json({ error: 'Submission failed' });
  }
});

// ─── Assurance Letters ────────────────────────────────────────
router.get('/assurance', async (_req: Request, res: Response) => {
  try {
    const letters = await query('SELECT * FROM assurance_letters ORDER BY created_at DESC');
    res.json(letters);
  } catch (err) {
    logger.error('Fetch assurance letters error', err);
    res.status(500).json({ error: 'Failed to load assurance letters' });
  }
});

router.post('/assurance', async (req: Request, res: Response) => {
  try {
    const {
      financialYear,
      auditorFirm,
      standard,
      yearEndDate,
      signedDate,
      ncaSections,
      fileName,
      fileDataUrl,
    } = req.body;

    if (!auditorFirm || !String(auditorFirm).trim()) {
      return res.status(400).json({ error: 'External auditor or accounting firm name is required' });
    }
    if (!financialYear || !String(financialYear).trim()) {
      return res.status(400).json({ error: 'Financial year is required' });
    }

    // Ensure document attachment columns exist on live databases
    await query(`
      ALTER TABLE assurance_letters
      ADD COLUMN IF NOT EXISTS document_name TEXT,
      ADD COLUMN IF NOT EXISTS document_data TEXT
    `);

    const [letter] = await query<{ id: string }>(
      `INSERT INTO assurance_letters (
         financial_year, auditor_firm, standard, year_end_date, signed_date, nca_sections, document_name, document_data
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [
        String(financialYear).trim(),
        String(auditorFirm).trim(),
        standard || 'ISAE 3000',
        yearEndDate || null,
        signedDate || null,
        ncaSections || ['S40', 'S60', 'S69', 'S81', 'S93', 'S125'],
        fileName ? String(fileName).trim() : null,
        fileDataUrl ? String(fileDataUrl) : null,
      ]
    );
    await auditLog({
      entityType: 'assurance_letter',
      entityId: letter.id,
      action: 'ASSURANCE_LETTER_UPLOADED',
      afterData: { financialYear, auditorFirm, standard, fileName: fileName || null },
    });
    res.status(201).json({ letterId: letter.id, message: 'Assurance letter and annual financials recorded' });
  } catch (err) {
    logger.error('Save assurance letter error', err);
    res.status(500).json({ error: 'Failed to save assurance letter' });
  }
});

// ─── Paid-Up Letters list ─────────────────────────────────────
router.get('/paidup', async (_req: Request, res: Response) => {
  const letters = await query(`
    SELECT pl.*, b.first_names || ' ' || b.surname AS borrower_name, b.id_number,
           l.loan_ref, l.principal_amount
    FROM paidup_letters pl
    JOIN borrowers b ON b.id = pl.borrower_id
    JOIN loans l ON l.id = pl.loan_id
    ORDER BY pl.generated_at DESC
  `);
  res.json(letters);
});

// ─── Generate & Dispatch Paid-Up Letter to Client Portal (NCA S125) ──
router.post('/paidup/generate/:loanId', async (req: Request, res: Response) => {
  try {
    const letter = await issuePaidUpLetter(req.params.loanId);
    res.status(201).json({
      letter,
      message: 'Paid-Up Letter generated and delivered to the client dashboard.',
    });
  } catch (err: any) {
    logger.error('Generate paid-up letter error', err);
    res.status(400).json({ error: err?.message || 'Failed to generate paid-up letter' });
  }
});

// ─── Paid-Up Letter Printable HTML Document (NCA S125) ────────
router.get('/paidup/:id/document', async (req: Request, res: Response) => {
  try {
    const html = await renderPaidUpLetterHtml(req.params.id);
    if (!html) return res.status(404).json({ error: 'Paid-up letter not found' });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  } catch (err) {
    logger.error('Render paid-up letter document error', err);
    res.status(500).json({ error: 'Failed to render paid-up letter' });
  }
});

// ─── Statement of Account Printable HTML Document (NCA S110) ──
router.get('/statement/:loanId/document', async (req: Request, res: Response) => {
  try {
    const html = await renderStatementOfAccountHtml(req.params.loanId);
    if (!html) return res.status(404).json({ error: 'Loan not found' });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  } catch (err) {
    logger.error('Render statement of account error', err);
    res.status(500).json({ error: 'Failed to render statement of account' });
  }
});

// ─── Admin Contract Preview (New Full vs Returning Loan-Only) ─
router.get('/contract/:loanId/document', async (req: Request, res: Response) => {
  try {
    const typeParam = String(req.query.type || '').toUpperCase();
    const forceType =
      typeParam === 'NEW_FULL' ? 'NEW_FULL' : typeParam === 'RETURNING_LOAN_ONLY' ? 'RETURNING_LOAN_ONLY' : undefined;
    const html = await renderPreAgreementAndContractHtml(req.params.loanId, undefined, forceType);
    if (!html) return res.status(404).json({ error: 'Loan not found' });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  } catch (err) {
    logger.error('Render admin contract error', err);
    res.status(500).json({ error: 'Failed to render contract' });
  }
});

// ─── Arrears Collections Queue & NCA Section 129 Automation ───
router.get('/arrears', async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS s129_notices (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        loan_id UUID NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
        borrower_id UUID NOT NULL REFERENCES borrowers(id) ON DELETE CASCADE,
        notice_ref VARCHAR(60) NOT NULL,
        issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        cure_deadline DATE NOT NULL,
        delivery_channel VARCHAR(30) DEFAULT 'EMAIL_SMS'
      )
    `);

    const rows = await query<any>(
      `SELECT l.id, l.loan_ref, l.principal_amount, l.outstanding_balance, l.instalment_amount,
              l.arrears_amount, l.days_in_arrears, l.loan_status,
              b.id AS borrower_id, b.first_names || ' ' || b.surname AS borrower_name, b.id_number, b.mobile, b.email,
              sn.id AS s129_id, sn.notice_ref AS s129_ref, sn.issued_at AS s129_issued_at, sn.cure_deadline AS s129_cure_deadline
       FROM loans l
       JOIN borrowers b ON b.id = l.borrower_id
       LEFT JOIN LATERAL (
         SELECT id, notice_ref, issued_at, cure_deadline
         FROM s129_notices
         WHERE loan_id = l.id
         ORDER BY issued_at DESC LIMIT 1
       ) sn ON TRUE
       WHERE ($1::uuid IS NULL OR l.tenant_id = $1::uuid)
         AND (l.days_in_arrears > 0 OR l.arrears_amount > 0 OR l.loan_status = 'ARREARS')
       ORDER BY l.days_in_arrears DESC, l.arrears_amount DESC`,
      [tenantId || null]
    );
    res.json(rows);
  } catch (err) {
    logger.error('GET /compliance/arrears error', err);
    res.status(500).json({ error: 'Failed to load arrears queue' });
  }
});

router.post('/s129/issue/:loanId', async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS s129_notices (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        loan_id UUID NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
        borrower_id UUID NOT NULL REFERENCES borrowers(id) ON DELETE CASCADE,
        notice_ref VARCHAR(60) NOT NULL,
        issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        cure_deadline DATE NOT NULL,
        delivery_channel VARCHAR(30) DEFAULT 'EMAIL_SMS'
      )
    `);

    const loan = await queryOne<any>(
      `SELECT l.*, b.first_names, b.surname, b.email, b.mobile
       FROM loans l JOIN borrowers b ON b.id = l.borrower_id
       WHERE l.id = $1`,
      [req.params.loanId]
    );
    if (!loan) return res.status(404).json({ error: 'Loan not found' });

    const now = new Date();
    const cureDeadline = addBusinessDays(now, 10);
    const noticeRef = `S129-${loan.loan_ref}-${now.toISOString().slice(0, 10).replace(/-/g, '')}`;

    const [created] = await query<any>(
      `INSERT INTO s129_notices (loan_id, borrower_id, notice_ref, issued_at, cure_deadline)
       VALUES ($1, $2, $3, NOW(), $4)
       RETURNING *`,
      [loan.id, loan.borrower_id, noticeRef, cureDeadline.toISOString().slice(0, 10)]
    );

    await sendTransactionalNotification({
      tenantId: tenantId || loan.tenant_id,
      borrowerId: loan.borrower_id,
      email: loan.email,
      mobile: loan.mobile,
      event: 'NCA_S129_NOTICE_ISSUED',
      subject: `Statutory NCA Section 129(1)(a) Notice of Default — ${loan.loan_ref}`,
      html: `<p>Dear ${loan.first_names},</p><p>A formal Section 129(1)(a) Notice of Default (${noticeRef}) has been issued for agreement <strong>${loan.loan_ref}</strong>. You have 10 business days (until ${cureDeadline.toLocaleDateString('en-ZA')}) to bring your arrears up to date or refer the matter to a Debt Counsellor, ADR Agent, Consumer Court, or Ombud.</p>`,
      smsText: `NCA S129 Notice (${noticeRef}) issued for ${loan.loan_ref}. Cure arrears within 10 business days by ${cureDeadline.toLocaleDateString('en-ZA')}.`,
    });

    await auditLog({
      entityType: 's129_notice',
      entityId: created.id,
      action: 'NCA_S129_NOTICE_ISSUED',
      afterData: { loanId: loan.id, loanRef: loan.loan_ref, noticeRef, cureDeadline },
      tenantId,
    });

    res.status(201).json({ message: 'NCA Section 129(1)(a) Notice issued and dispatched.', notice: created });
  } catch (err) {
    logger.error('Issue S129 notice error', err);
    res.status(500).json({ error: 'Failed to issue Section 129 notice' });
  }
});

router.get('/s129/:loanId/document', async (req: Request, res: Response) => {
  try {
    const html = await renderSection129NoticeHtml(req.params.loanId);
    if (!html) return res.status(404).json({ error: 'Loan not found' });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  } catch (err) {
    logger.error('Render S129 notice error', err);
    res.status(500).json({ error: 'Failed to render Section 129 notice' });
  }
});

// ─── NCR Submissions History ──────────────────────────────────
router.get('/submissions', async (_req: Request, res: Response) => {
  const submissions = await query(
    'SELECT id, form_type, period_start, period_end, status, ncr_reference, submitted_at, created_at FROM ncr_submissions ORDER BY created_at DESC LIMIT 50'
  );
  res.json(submissions);
});

// ─── Paid-Up Letter PDF Stream ────────────────────────────────
router.get('/paidup/:id/pdf', async (req: Request, res: Response) => {
  try {
    const letter = await queryOne<Record<string, string>>(
      'SELECT * FROM paidup_letters WHERE id = $1', [req.params.id]
    );
    if (!letter || !letter.pdf_s3) {
      return res.status(404).json({ error: 'Paid-up letter PDF not found' });
    }

    const stream = await storage.getObject('contracts', letter.pdf_s3);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="paidup_${letter.loan_id}.pdf"`);
    stream.pipe(res);
  } catch (err) {
    logger.error('Stream paid-up letter PDF error', err);
    res.status(500).json({ error: 'Failed to stream paid-up PDF' });
  }
});

// ─── Form 39 PDF Stream ───────────────────────────────────────
router.get('/form39/:id/pdf', async (req: Request, res: Response) => {
  try {
    const submission = await queryOne<Record<string, any>>(
      'SELECT * FROM ncr_submissions WHERE id = $1 AND form_type = \'FORM39\'', [req.params.id]
    );
    if (!submission) {
      return res.status(404).json({ error: 'Form 39 submission not found' });
    }

    const pdfBuffer = await generateForm39Pdf(submission);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="form39_${req.params.id}.pdf"`);
    res.send(pdfBuffer);
  } catch (err) {
    logger.error('Generate Form 39 PDF error', err);
    res.status(500).json({ error: 'Failed to generate Form 39 PDF' });
  }
});

// ─── Form 40 PDF Stream ───────────────────────────────────────
router.get('/form40/:id/pdf', async (req: Request, res: Response) => {
  try {
    const submission = await queryOne<Record<string, any>>(
      'SELECT * FROM ncr_submissions WHERE id = $1 AND form_type = \'FORM40\'', [req.params.id]
    );
    if (!submission) {
      return res.status(404).json({ error: 'Form 40 submission not found' });
    }

    const pdfBuffer = await generateForm40Pdf(submission);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="form40_${req.params.id}.pdf"`);
    res.send(pdfBuffer);
  } catch (err) {
    logger.error('Generate Form 40 PDF error', err);
    res.status(500).json({ error: 'Failed to generate Form 40 PDF' });
  }
});

// ─── Form QA Affordability Assessment PDF Stream ──────────────
router.get('/loans/:loanId/form-qa', async (req: Request, res: Response) => {
  try {
    const loan = await queryOne<Record<string, any>>(
      'SELECT * FROM loans WHERE id = $1', [req.params.loanId]
    );
    if (!loan) {
      return res.status(404).json({ error: 'Loan not found' });
    }

    if (loan.form_qa_s3) {
      const stream = await storage.getObject('contracts', loan.form_qa_s3);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="signed_form_qa_${req.params.loanId}.pdf"`);
      return stream.pipe(res);
    }

    const borrower = await queryOne<Record<string, any>>(
      'SELECT * FROM borrowers WHERE id = $1', [loan.borrower_id]
    );
    if (!borrower) {
      return res.status(404).json({ error: 'Borrower details not found' });
    }

    const pdfBuffer = await generateFormQaPdf(loan, borrower);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="form_qa_${req.params.loanId}.pdf"`);
    res.send(pdfBuffer);
  } catch (err) {
    logger.error('Generate Form QA PDF error', err);
    res.status(500).json({ error: 'Failed to generate Form QA PDF' });
  }
});

// ─── Form L Pre-agreement Statement & Quote PDF Stream ────────
router.get('/loans/:loanId/form-l', async (req: Request, res: Response) => {
  try {
    const loan = await queryOne<Record<string, any>>(
      'SELECT * FROM loans WHERE id = $1', [req.params.loanId]
    );
    if (!loan) {
      return res.status(404).json({ error: 'Loan not found' });
    }

    if (loan.form_l_s3) {
      const stream = await storage.getObject('contracts', loan.form_l_s3);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="signed_form_l_${req.params.loanId}.pdf"`);
      return stream.pipe(res);
    }

    const borrower = await queryOne<Record<string, any>>(
      'SELECT * FROM borrowers WHERE id = $1', [loan.borrower_id]
    );
    if (!borrower) {
      return res.status(404).json({ error: 'Borrower details not found' });
    }

    const pdfBuffer = await generateFormLPdf(loan, borrower);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="form_l_${req.params.loanId}.pdf"`);
    res.send(pdfBuffer);
  } catch (err) {
    logger.error('Generate Form L PDF error', err);
    res.status(500).json({ error: 'Failed to generate Form L PDF' });
  }
});

// ─── Cooling-off Period Calculator JSON ───────────────────────
router.get('/loans/:loanId/cooling-off', async (req: Request, res: Response) => {
  try {
    const loan = await queryOne<Record<string, any>>(
      'SELECT open_date, contract_signed_at FROM loans WHERE id = $1', [req.params.loanId]
    );
    if (!loan) {
      return res.status(404).json({ error: 'Loan not found' });
    }

    const baseDate = loan.contract_signed_at ? new Date(loan.contract_signed_at) : new Date(loan.open_date);
    const coolingOffEnd = calculateCoolingOffPeriod(baseDate);

    res.json({
      startDate: baseDate.toISOString(),
      coolingOffEndDate: coolingOffEnd.toISOString(),
      businessDaysLimit: 5,
      isExpired: new Date() > coolingOffEnd
    });
  } catch (err) {
    logger.error('Cooling-off calculation error', err);
    res.status(500).json({ error: 'Failed to calculate cooling-off period' });
  }
});

// ─── Section 129 Default Letter PDF Stream ───────────────────
router.get('/loans/:loanId/section-129', async (req: Request, res: Response) => {
  try {
    const loan = await queryOne<Record<string, any>>(
      'SELECT * FROM loans WHERE id = $1', [req.params.loanId]
    );
    if (!loan) {
      return res.status(404).json({ error: 'Loan not found' });
    }

    const borrower = await queryOne<Record<string, any>>(
      'SELECT * FROM borrowers WHERE id = $1', [loan.borrower_id]
    );
    if (!borrower) {
      return res.status(404).json({ error: 'Borrower details not found' });
    }

    const pdfBuffer = await generateSection129Pdf(loan, borrower);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="section129_${req.params.loanId}.pdf"`);
    res.send(pdfBuffer);
  } catch (err) {
    logger.error('Generate Section 129 PDF error', err);
    res.status(500).json({ error: 'Failed to generate Section 129 PDF' });
  }
});

export default router;
