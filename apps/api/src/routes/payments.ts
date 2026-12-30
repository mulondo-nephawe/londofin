// payments.ts — Institutional Collections, DebiCheck 10-Day Tracking, PTP, Instant Pay-Links & Receipts
import { Router, Request, Response } from 'express';
import { query, queryOne } from '../db/client';
import { issuePaidUpLetter } from '../services/paidup-and-statements';
import { sendTransactionalNotification } from '../services/notifications';
import { auditLog } from '../services/audit';
import { logger } from '../lib/logger';

const router = Router();

async function ensureCollectionsSchema() {
  await query(`
    ALTER TABLE loans
    ADD COLUMN IF NOT EXISTS tracking_days INT DEFAULT 10
  `).catch(() => {});

  await query(`
    CREATE TABLE IF NOT EXISTS collection_actions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID,
      loan_id UUID NOT NULL,
      borrower_id UUID NOT NULL,
      action_type VARCHAR(40) NOT NULL,
      tracking_days INT,
      promised_amount NUMERIC(12,2),
      promised_date DATE,
      pay_link_url TEXT,
      notes TEXT,
      status VARCHAR(30) DEFAULT 'ACTIVE',
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `).catch(() => {});
}

// GET /api/payments — List payment receipts ledger
router.get('/', async (req: Request, res: Response) => {
  try {
    const tenantId = (req as any).tenantId;
    const { loanId, status, page = '1' } = req.query;
    const offset = (Number(page) - 1) * 25;
    let where = tenantId ? 'WHERE l.tenant_id = $3' : 'WHERE 1=1';
    const params: unknown[] = tenantId ? [25, offset, tenantId] : [25, offset];
    if (loanId) { params.push(loanId); where += ` AND p.loan_id = $${params.length}`; }
    if (status) { params.push(String(status).toUpperCase()); where += ` AND p.status::text = $${params.length}`; }

    const payments = await query(`
      SELECT p.*, l.loan_ref, b.first_names || ' ' || b.surname AS borrower_name
      FROM payments p
      JOIN loans l ON l.id = p.loan_id
      JOIN borrowers b ON b.id = l.borrower_id
      ${where} ORDER BY p.payment_date DESC LIMIT $1 OFFSET $2
    `, params);

    res.json(payments);
  } catch (err) {
    logger.error('GET /payments error', err);
    res.status(500).json({ error: 'Failed to load payments' });
  }
});

// GET /api/payments/collections-queue — 4-Stage Institutional Collections & Daily Tracking Queue
router.get('/collections-queue', async (req: Request, res: Response) => {
  try {
    await ensureCollectionsSchema();
    const tenantId = (req as any).tenantId;

    const facilities = await query<any>(
      `SELECT l.id, l.loan_ref, l.borrower_id, l.principal_amount, l.outstanding_balance,
              l.instalment_amount, l.debit_day, l.loan_status, l.days_in_arrears,
              l.arrears_amount, l.debicheck_mandate, COALESCE(l.tracking_days, 10) AS tracking_days,
              b.first_names || ' ' || b.surname AS borrower_name,
              b.mobile, b.email, b.bank_name,
              (SELECT action_type FROM collection_actions ca WHERE ca.loan_id = l.id ORDER BY ca.created_at DESC LIMIT 1) AS last_action_type,
              (SELECT promised_date FROM collection_actions ca WHERE ca.loan_id = l.id AND ca.action_type = 'PTP' ORDER BY ca.created_at DESC LIMIT 1) AS next_ptp_date,
              (SELECT promised_amount FROM collection_actions ca WHERE ca.loan_id = l.id AND ca.action_type = 'PTP' ORDER BY ca.created_at DESC LIMIT 1) AS next_ptp_amount,
              (SELECT notes FROM collection_actions ca WHERE ca.loan_id = l.id ORDER BY ca.created_at DESC LIMIT 1) AS last_action_notes
       FROM loans l
       JOIN borrowers b ON b.id = l.borrower_id
       WHERE l.tenant_id = $1 AND l.loan_status IN ('ACTIVE', 'ARREARS')
       ORDER BY COALESCE(l.days_in_arrears, 0) DESC, l.created_at DESC`,
      [tenantId]
    );

    const enriched = facilities.map((f) => {
      const days = Number(f.days_in_arrears || 0);
      const stage =
        days >= 90
          ? 'HANDOVER_90_PLUS'
          : days >= 20
          ? 'S129_SKIP_TRACE'
          : days >= 1
          ? 'SOFT_PTP'
          : 'DAILY_TRACKING';
      return {
        ...f,
        days_in_arrears: days,
        stage,
      };
    });

    res.json({
      facilities: enriched,
      summary: {
        totalActive: enriched.length,
        dailyTracking: enriched.filter((x) => x.stage === 'DAILY_TRACKING').length,
        softPtp: enriched.filter((x) => x.stage === 'SOFT_PTP').length,
        s129SkipTrace: enriched.filter((x) => x.stage === 'S129_SKIP_TRACE').length,
        handover90Plus: enriched.filter((x) => x.stage === 'HANDOVER_90_PLUS').length,
        totalArrearsExposure: enriched.reduce((s, x) => s + Number(x.arrears_amount || 0), 0),
      },
    });
  } catch (err) {
    logger.error('GET /payments/collections-queue error', err);
    res.status(500).json({ error: 'Failed to load collections queue' });
  }
});

// POST /api/payments/tracking — Set PASA DebiCheck Daily Tracking Window (1, 3, 5, or 10 days)
router.post('/tracking', async (req: Request, res: Response) => {
  try {
    await ensureCollectionsSchema();
    const tenantId = (req as any).tenantId;
    const { loanId, trackingDays = 10, notes } = req.body;
    const days = Number(trackingDays);
    if (!loanId || ![1, 3, 5, 10].includes(days)) {
      return res.status(400).json({ error: 'Valid loanId and PASA tracking window (1, 3, 5, or 10 days) required.' });
    }

    const loan = await queryOne<any>(
      'SELECT id, loan_ref, borrower_id FROM loans WHERE id = $1 AND tenant_id = $2',
      [loanId, tenantId]
    );
    if (!loan) return res.status(404).json({ error: 'Loan not found.' });

    await query('UPDATE loans SET tracking_days = $1, updated_at = NOW() WHERE id = $2', [days, loan.id]);
    await query(
      `INSERT INTO collection_actions (tenant_id, loan_id, borrower_id, action_type, tracking_days, notes)
       VALUES ($1, $2, $3, 'TRACKING_WINDOW', $4, $5)`,
      [tenantId, loan.id, loan.borrower_id, days, notes || `PASA DebiCheck ${days}-day daily funds tracking enabled`]
    );

    await auditLog({
      entityType: 'loan',
      entityId: loan.id,
      action: 'DEBICHECK_TRACKING_CONFIGURED',
      afterData: { loanRef: loan.loan_ref, trackingDays: days },
      tenantId,
    });

    res.json({ message: `PASA DebiCheck ${days}-day daily tracking enabled for ${loan.loan_ref}.`, trackingDays: days });
  } catch (err) {
    logger.error('POST /payments/tracking error', err);
    res.status(500).json({ error: 'Failed to update daily tracking window' });
  }
});

// POST /api/payments/ptp — Log a Promise-to-Pay (PTP) arrangement
router.post('/ptp', async (req: Request, res: Response) => {
  try {
    await ensureCollectionsSchema();
    const tenantId = (req as any).tenantId;
    const { loanId, promisedAmount, promisedDate, notes } = req.body;
    if (!loanId || !Number(promisedAmount) || !promisedDate) {
      return res.status(400).json({ error: 'Loan, promised amount, and promised date are required.' });
    }

    const loan = await queryOne<any>(
      'SELECT id, loan_ref, borrower_id FROM loans WHERE id = $1 AND tenant_id = $2',
      [loanId, tenantId]
    );
    if (!loan) return res.status(404).json({ error: 'Loan not found.' });

    await query(
      `INSERT INTO collection_actions (tenant_id, loan_id, borrower_id, action_type, promised_amount, promised_date, notes)
       VALUES ($1, $2, $3, 'PTP', $4, $5, $6)`,
      [tenantId, loan.id, loan.borrower_id, Number(promisedAmount), promisedDate, notes || 'Client Promise-to-Pay arrangement']
    );

    await auditLog({
      entityType: 'loan',
      entityId: loan.id,
      action: 'COLLECTION_PTP_LOGGED',
      afterData: { loanRef: loan.loan_ref, promisedAmount: Number(promisedAmount), promisedDate },
      tenantId,
    });

    res.status(201).json({
      message: `Promise-to-Pay of R ${Number(promisedAmount).toLocaleString('en-ZA')} logged for ${promisedDate} (${loan.loan_ref}).`,
    });
  } catch (err) {
    logger.error('POST /payments/ptp error', err);
    res.status(500).json({ error: 'Failed to log Promise-to-Pay' });
  }
});

// POST /api/payments/pay-link — Generate & dispatch Instant Pay-Link (Stitch / PayShap / Instant EFT) via SMS & Email
router.post('/pay-link', async (req: Request, res: Response) => {
  try {
    await ensureCollectionsSchema();
    const tenantId = (req as any).tenantId;
    const { loanId, amount } = req.body;
    if (!loanId) return res.status(400).json({ error: 'Loan ID is required.' });

    const loan = await queryOne<any>(
      `SELECT l.id, l.loan_ref, l.borrower_id, l.instalment_amount, l.outstanding_balance,
              b.first_names, b.email, b.mobile
       FROM loans l
       JOIN borrowers b ON b.id = l.borrower_id
       WHERE l.id = $1 AND l.tenant_id = $2`,
      [loanId, tenantId]
    );
    if (!loan) return res.status(404).json({ error: 'Loan not found.' });

    const dueAmount = Number(amount || loan.instalment_amount || loan.outstanding_balance || 0);
    const payLinkUrl = `https://www.londofin.co.za/account?pay=${encodeURIComponent(loan.loan_ref)}&amount=${dueAmount.toFixed(2)}`;

    await query(
      `INSERT INTO collection_actions (tenant_id, loan_id, borrower_id, action_type, promised_amount, pay_link_url, notes)
       VALUES ($1, $2, $3, 'PAY_LINK', $4, $5, $6)`,
      [tenantId, loan.id, loan.borrower_id, dueAmount, payLinkUrl, `Instant Pay-Link dispatched for R ${dueAmount.toFixed(2)}`]
    );

    await sendTransactionalNotification({
      tenantId,
      borrowerId: loan.borrower_id,
      email: loan.email,
      mobile: loan.mobile,
      event: 'INSTANT_PAY_LINK',
      subject: `Instant Payment Link for Loan ${loan.loan_ref}`,
      html: `<p>Hi ${loan.first_names},</p><p>You can make a fast Instant EFT / PayShap payment of <strong>R ${dueAmount.toFixed(2)}</strong> towards loan <strong>${loan.loan_ref}</strong> using your secure portal link: <a href="${payLinkUrl}">${payLinkUrl}</a>.</p>`,
      smsText: `Hi ${loan.first_names}, pay R${dueAmount.toFixed(2)} for loan ${loan.loan_ref} via Instant EFT/PayShap: ${payLinkUrl}`,
    });

    await auditLog({
      entityType: 'loan',
      entityId: loan.id,
      action: 'INSTANT_PAY_LINK_SENT',
      afterData: { loanRef: loan.loan_ref, dueAmount, payLinkUrl },
      tenantId,
    });

    res.json({
      message: `Instant Pay-Link (R ${dueAmount.toLocaleString('en-ZA', { minimumFractionDigits: 2 })}) dispatched to ${loan.first_names} via SMS/Email.`,
      payLinkUrl,
    });
  } catch (err) {
    logger.error('POST /payments/pay-link error', err);
    res.status(500).json({ error: 'Failed to dispatch Instant Pay-Link' });
  }
});

// POST /api/payments/escalate — Log Bureau Skip-Trace or External Debt-Collection Agency Handover
router.post('/escalate', async (req: Request, res: Response) => {
  try {
    await ensureCollectionsSchema();
    const tenantId = (req as any).tenantId;
    const { loanId, escalationType, notes } = req.body;
    const type = escalationType === 'AGENCY_HANDOVER' ? 'AGENCY_HANDOVER' : 'SKIP_TRACE';
    if (!loanId) return res.status(400).json({ error: 'Loan ID is required.' });

    const loan = await queryOne<any>(
      'SELECT id, loan_ref, borrower_id FROM loans WHERE id = $1 AND tenant_id = $2',
      [loanId, tenantId]
    );
    if (!loan) return res.status(404).json({ error: 'Loan not found.' });

    await query(
      `INSERT INTO collection_actions (tenant_id, loan_id, borrower_id, action_type, notes)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        tenantId,
        loan.id,
        loan.borrower_id,
        type,
        notes ||
          (type === 'AGENCY_HANDOVER'
            ? 'Handed over to registered external debt collection agency (90d+ default)'
            : 'Bureau skip-trace initiated via TransUnion / XDS for updated bank & employer'),
      ]
    );

    await auditLog({
      entityType: 'loan',
      entityId: loan.id,
      action: `COLLECTION_${type}`,
      afterData: { loanRef: loan.loan_ref, notes },
      tenantId,
    });

    res.json({
      message:
        type === 'AGENCY_HANDOVER'
          ? `${loan.loan_ref} logged for external debt collection agency handover.`
          : `Bureau skip-trace logged for ${loan.loan_ref}.`,
    });
  } catch (err) {
    logger.error('POST /payments/escalate error', err);
    res.status(500).json({ error: 'Failed to log collection escalation' });
  }
});

// POST /api/payments/record — Record EFT / DebiCheck receipt & auto-issue Paid-Up Letter on R0 settlement
router.post('/record', async (req: Request, res: Response) => {
  try {
    const tenantId = (req as any).tenantId;
    const { loanId, amount, paymentDate, status, netcashRef, mandateRef } = req.body;
    if (!loanId || !Number(amount) || Number(amount) <= 0) {
      return res.status(400).json({ error: 'Valid loanId and positive payment amount are required.' });
    }
    const targetLoan = await queryOne<{ id: string; loan_status: string; loan_ref: string }>(
      'SELECT id, loan_status, loan_ref FROM loans WHERE id = $1',
      [loanId]
    );
    if (!targetLoan) {
      return res.status(404).json({ error: 'Loan facility not found.' });
    }
    if (!['ACTIVE', 'ARREARS'].includes(String(targetLoan.loan_status))) {
      return res.status(400).json({
        error: `Payments can only be recorded against ACTIVE or ARREARS facilities (${targetLoan.loan_ref} is ${targetLoan.loan_status}).`,
      });
    }
    const [payment] = await query<{ id: string }>(
      `INSERT INTO payments (loan_id, tenant_id, amount, payment_date, status, netcash_ref, mandate_ref)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [loanId, tenantId || null, Number(amount), paymentDate || new Date(), status || 'COLLECTED', netcashRef || null, mandateRef || null]
    );

    let paidUpLetter = null;
    if (status === 'COLLECTED' || !status) {
      const updatedLoan = await queryOne<{ outstanding_balance: string }>(
        `UPDATE loans
         SET total_paid = COALESCE(total_paid, 0) + $1,
             outstanding_balance = GREATEST(0, COALESCE(outstanding_balance, 0) - $1),
             payment_status_code = '000',
             days_in_arrears = 0,
             arrears_amount = 0,
             updated_at = NOW()
         WHERE id = $2
         RETURNING outstanding_balance`,
        [amount, loanId]
      );

      // Automatically generate NCA S125 Paid-Up Letter & sync to client dashboard when balance reaches R0
      if (updatedLoan && Number(updatedLoan.outstanding_balance) <= 0) {
        paidUpLetter = await issuePaidUpLetter(loanId);
      }
    }

    res.status(201).json({
      paymentId: payment.id,
      settled: Boolean(paidUpLetter),
      paidUpLetterId: paidUpLetter?.id || null,
      finalReceipt: paidUpLetter?.final_receipt || null,
    });
  } catch (err) {
    logger.error('POST /payments/record error', err);
    res.status(500).json({ error: 'Failed to record payment' });
  }
});

export default router;
