import { Router, Request, Response } from 'express';
import { body, param, validationResult } from 'express-validator';
import { query, queryOne, withTransaction } from '../db/client';
import { generateContract, calculateNcaFees, calculateInstalment } from '../services/contracts';
import { createTt1Mandate } from '../services/integrations';
import { auditLog } from '../services/audit';
import { logger } from '../lib/logger';
import { storage } from '../services/storage';
import { requireRole } from '../middleware/auth';

const router = Router();

// ─── GET /api/loans — List all loans ─────────────────────────
router.get('/', async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  try {
    const { status, page = '1', limit = '25' } = req.query;
    const offset = (Number(page) - 1) * Number(limit);
    const params: unknown[] = [Number(limit), offset, tenantId];
    let where = 'WHERE l.tenant_id = $3';

    if (status) { 
      where = 'WHERE l.tenant_id = $3 AND l.loan_status::text = $4'; 
      params.push(String(status).toUpperCase()); 
    }

    const loans = await query(`
      SELECT
        l.id, l.loan_ref, l.principal_amount, l.outstanding_balance,
        l.instalment_amount, l.interest_rate_pa, l.term_months,
        l.loan_status, l.days_in_arrears, l.payment_status_code,
        l.open_date, l.close_date, l.debicheck_mandate,
        l.contract_hash, l.contract_signed_at,
        b.first_names || ' ' || b.surname AS borrower_name,
        b.id_number, b.mobile,
        c.name AS creditor_name
      FROM loans l
      JOIN borrowers b ON b.id = l.borrower_id
      LEFT JOIN creditors c ON c.id = l.creditor_id
      ${where}
      ORDER BY l.created_at DESC
      LIMIT $1 OFFSET $2
    `, params);

    const countParams = status ? [tenantId, status] : [tenantId];
    const countWhere = status ? 'WHERE l.tenant_id = $1 AND l.loan_status = $2' : 'WHERE l.tenant_id = $1';

    const [{ total }] = await query<{ total: string }>(
      `SELECT COUNT(*) as total FROM loans l ${countWhere}`,
      countParams
    );

    res.json({ loans, total: Number(total), page: Number(page), limit: Number(limit) });
  } catch (err) {
    logger.error('GET /loans error', err);
    res.status(500).json({ error: 'Failed to fetch loans' });
  }
});

// ─── GET /api/loans/products — List all loan products ─────────
router.get('/products', async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  try {
    const products = await query(
      'SELECT * FROM loan_products WHERE tenant_id = $1 AND active = TRUE ORDER BY created_at ASC',
      [tenantId]
    );
    res.json(products);
  } catch (err) {
    logger.error('GET /loans/products error', err);
    res.status(500).json({ error: 'Failed to fetch loan products' });
  }
});

// ─── POST /api/loans/products — Create new product ─────────────
router.post('/products', async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  const { name, minPrincipal, maxPrincipal, minTermDays, maxTermDays, dailyInterestRate, initiationFeeBase, serviceFeeMonthly } = req.body;
  
  if (Number(dailyInterestRate) > 0.00166) {
    return res.status(400).json({ error: 'Daily interest rate violates South African NCR statutory limit of 5% per month (0.00166 daily).' });
  }
  if (Number(serviceFeeMonthly) > 60) {
    return res.status(400).json({ error: 'Monthly service fee violates South African NCR statutory limit of R60 per month.' });
  }
  if (Number(initiationFeeBase) > 1050) {
    return res.status(400).json({ error: 'Initiation fee violates South African NCR statutory limit of R1050.' });
  }

  try {
    const newProduct = await queryOne(
      `INSERT INTO loan_products 
        (tenant_id, name, min_principal, max_principal, min_term_days, max_term_days, daily_interest_rate, initiation_fee_base, service_fee_monthly)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [tenantId, name, minPrincipal, maxPrincipal, minTermDays, maxTermDays, dailyInterestRate, initiationFeeBase, serviceFeeMonthly]
    );
    res.status(201).json(newProduct);
  } catch (err) {
    logger.error('POST /loans/products error', err);
    res.status(500).json({ error: 'Failed to create loan product' });
  }
});

// ─── PUT /api/loans/products/:id — Update product ──────────────
router.put('/products/:id', async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  const { id } = req.params;
  const { name, minPrincipal, maxPrincipal, minTermDays, maxTermDays, dailyInterestRate, initiationFeeBase, serviceFeeMonthly, active } = req.body;

  if (Number(dailyInterestRate) > 0.00166) {
    return res.status(400).json({ error: 'Daily interest rate violates South African NCR statutory limit of 5% per month (0.00166 daily).' });
  }
  if (Number(serviceFeeMonthly) > 60) {
    return res.status(400).json({ error: 'Monthly service fee violates South African NCR statutory limit of R60 per month.' });
  }
  if (Number(initiationFeeBase) > 1050) {
    return res.status(400).json({ error: 'Initiation fee violates South African NCR statutory limit of R1050.' });
  }

  try {
    const updated = await queryOne(
      `UPDATE loan_products 
       SET name = $1, min_principal = $2, max_principal = $3, min_term_days = $4, max_term_days = $5, daily_interest_rate = $6, initiation_fee_base = $7, service_fee_monthly = $8, active = $9, updated_at = NOW()
       WHERE id = $10 AND tenant_id = $11
       RETURNING *`,
      [name, minPrincipal, maxPrincipal, minTermDays, maxTermDays, dailyInterestRate, initiationFeeBase, serviceFeeMonthly, active, id, tenantId]
    );
    if (!updated) return res.status(404).json({ error: 'Product not found' });
    res.json(updated);
  } catch (err) {
    logger.error('PUT /loans/products error', err);
    res.status(500).json({ error: 'Failed to update loan product' });
  }
});

// ─── DELETE /api/loans/products/:id — Deactivate product ───────
router.delete('/products/:id', async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  const { id } = req.params;
  try {
    const deactivated = await queryOne(
      'UPDATE loan_products SET active = FALSE, updated_at = NOW() WHERE id = $1 AND tenant_id = $2 RETURNING *',
      [id, tenantId]
    );
    if (!deactivated) return res.status(404).json({ error: 'Product not found' });
    res.json({ message: 'Product successfully deactivated', product: deactivated });
  } catch (err) {
    logger.error('DELETE /loans/products error', err);
    res.status(500).json({ error: 'Failed to delete loan product' });
  }
});

// ─── GET /api/loans/:id ───────────────────────────────────────
router.get('/:id', param('id').isUUID(), async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  try {
    const loan = await queryOne(`
      SELECT l.*, b.first_names, b.surname, b.id_number, b.mobile, b.email,
             b.dha_verified, b.transunion_score, b.dc_status,
             c.name AS creditor_name
      FROM loans l
      JOIN borrowers b ON b.id = l.borrower_id
      LEFT JOIN creditors c ON c.id = l.creditor_id
      WHERE l.id = $1 AND l.tenant_id = $2
    `, [req.params.id, tenantId]);

    if (!loan) return res.status(404).json({ error: 'Loan not found' });

    const payments = await query(
      'SELECT * FROM payments WHERE loan_id = $1 AND tenant_id = $2 ORDER BY payment_date DESC LIMIT 12',
      [req.params.id, tenantId]
    );

    res.json({ ...loan, payments });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch loan' });
  }
});

// ─── GET /api/loans/:id/document/:docType ─────────────────────
router.get('/:id/document/:docType', param('id').isUUID(), async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  const { id, docType } = req.params;

  if (!['id_document', 'payslip', 'bank_statement'].includes(docType)) {
    return res.status(400).json({ error: 'Invalid document type' });
  }

  try {
    let selectCol = '';
    if (docType === 'id_document') selectCol = 'id_document_s3';
    else if (docType === 'payslip') selectCol = 'payslip_s3';
    else if (docType === 'bank_statement') selectCol = 'bank_statement_s3';

    const loan = await queryOne<any>(
      `SELECT ${selectCol} as s3_key FROM loans WHERE id = $1 AND tenant_id = $2`,
      [id, tenantId]
    );

    if (!loan || !loan.s3_key) {
      return res.status(404).json({ error: 'Document not found or not uploaded' });
    }

    const stream = await storage.getObject('contracts', loan.s3_key);
    
    const fileExt = loan.s3_key.split('.').pop() || 'pdf';
    let contentType = 'application/pdf';
    if (['jpg', 'jpeg', 'png'].includes(fileExt.toLowerCase())) {
      contentType = `image/${fileExt === 'jpg' ? 'jpeg' : fileExt}`;
    }

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `inline; filename="${docType}.${fileExt}"`);
    stream.pipe(res);
  } catch (err) {
    logger.error('Failed to retrieve document', err);
    res.status(500).json({ error: 'Failed to retrieve document' });
  }
});


// ─── POST /api/loans — Create new loan application ────────────
router.post('/',
  body('borrowerId').isUUID(),
  body('principal').isFloat({ min: 500, max: 300000 }),
  body('termMonths').isInt({ min: 1, max: 72 }),
  body('loanPurpose').isString().notEmpty(),
  body('creditorId').optional().isUUID(),
  body('debitDay').isInt({ min: 1, max: 28 }),
  async (req: Request, res: Response) => {
    const tenantId = (req as any).tenantId;
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { borrowerId, principal, termMonths, loanPurpose, creditorId, debitDay } = req.body;

    try {
      const borrower = await queryOne<Record<string, unknown>>(
        'SELECT * FROM borrowers WHERE id = $1 AND tenant_id = $2',
        [borrowerId, tenantId]
      );
      if (!borrower) return res.status(404).json({ error: 'Borrower not found' });

      // NCA S80: Reckless lending check
      if (!borrower.dha_verified) {
        return res.status(400).json({ error: 'DHA identity verification required before loan creation' });
      }

      let initiationFee: number;
      let serviceFeepm: number;
      let maxRatePa: number;

      if (req.body.productId) {
        const product = await queryOne<{
          initiation_fee_base: string | number;
          service_fee_monthly: string | number;
          daily_interest_rate: string | number;
        }>(
          'SELECT initiation_fee_base, service_fee_monthly, daily_interest_rate FROM loan_products WHERE id = $1 AND tenant_id = $2',
          [req.body.productId, tenantId]
        );
        if (!product) return res.status(404).json({ error: 'Loan product not found' });
        initiationFee = Number(product.initiation_fee_base);
        serviceFeepm = Number(product.service_fee_monthly);
        maxRatePa = Number(product.daily_interest_rate) * 365; // annualize
      } else {
        const fees = calculateNcaFees(principal, termMonths);
        initiationFee = fees.initiationFee;
        serviceFeepm = fees.serviceFeepm;
        maxRatePa = fees.maxRatePa;
      }

      const instalment = calculateInstalment(principal, maxRatePa, termMonths, serviceFeepm);

      // NCA S81: Affordability check
      const monthlyNet = Number(borrower.monthly_net) || 0;
      const existingDebt = Number(borrower.existing_debt_pm) || 0;
      const disposable = monthlyNet - existingDebt;
      if (instalment > disposable * 0.9) {
        return res.status(400).json({
          error: 'NCA S80 — Reckless lending: instalment exceeds 90% of disposable income',
          instalment, disposable,
        });
      }

      // Generate loan reference
      const loanRef = `LMP-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 90000) + 10000)}`;

      const totalRepayable = Math.round(instalment * termMonths * 100) / 100;
      const [loan] = await query<{ id: string; loan_ref: string }>(
        `INSERT INTO loans (
          borrower_id, creditor_id, loan_ref, principal_amount, interest_rate_pa,
          term_months, loan_purpose, debit_day, instalment_amount, outstanding_balance,
          initiation_fee, service_fee_pm, loan_status, open_date, tenant_id, product_id
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'PENDING', CURRENT_DATE, $13, $14)
        RETURNING id, loan_ref`,
        [
          borrowerId, creditorId || null, loanRef, principal, maxRatePa,
          termMonths, loanPurpose, debitDay, instalment, totalRepayable,
          initiationFee, serviceFeepm, tenantId, req.body.productId || null
        ]
      );

      await auditLog({
        entityType: 'loan', entityId: loan.id,
        action: 'LOAN_CREATED',
        actorId: String((req as Request & { user?: { id: string } }).user?.id),
        afterData: { loanRef, principal, instalment },
        tenantId
      });

      res.status(201).json({
        loanId: loan.id,
        loanRef: loan.loan_ref,
        instalment,
        initiationFee,
        serviceFeepm,
        interestRatePa: maxRatePa,
        totalCost: instalment * termMonths,
        message: 'Loan application created. Next: generate contract.',
      });
    } catch (err) {
      logger.error('POST /loans error', err);
      res.status(500).json({ error: 'Failed to create loan' });
    }
  }
);

// ─── POST /api/loans/:id/approve — Gate 1: Approve after Due Diligence & Auto-Dispatch Contract to Client Portal ──
router.post('/:id/approve', param('id').isUUID(), async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  try {
    const loan = await queryOne<any>('SELECT * FROM loans WHERE id = $1 AND tenant_id = $2', [req.params.id, tenantId]);
    if (!loan) return res.status(404).json({ error: 'Loan not found' });
    if (String(loan.loan_status) !== 'PENDING') {
      return res.status(400).json({ error: `Only PENDING applications can be approved (current status: ${loan.loan_status}).` });
    }

    await query(
      `UPDATE loans SET loan_status = 'APPROVED', approved_by = $1, updated_at = NOW() WHERE id = $2 AND tenant_id = $3`,
      [(req as Request & { user?: { id: string } }).user?.id, req.params.id, tenantId]
    );

    // Automatically generate NCA S92/S93 contract and dispatch to client portal for ECTA signature
    let contractHash = loan.contract_hash || null;
    try {
      const generated = await generateContract({
        borrowerId: String(loan.borrower_id),
        loanId: req.params.id,
        principal: Number(loan.principal_amount),
        termMonths: Number(loan.term_months),
        interestRatePa: Number(loan.interest_rate_pa || 29.5),
        loanPurpose: loan.loan_purpose || 'Personal Loan',
        debitDay: Number(loan.debit_day || 25),
        officerName: 'Authorised Credit Officer',
      });
      contractHash = generated.contractHash;
    } catch (cErr) {
      logger.warn('Auto contract generation during approval skipped', cErr);
    }

    await auditLog({
      entityType: 'loan',
      entityId: req.params.id,
      action: 'LOAN_APPROVED_AND_CONTRACT_DISPATCHED',
      afterData: { loanRef: loan.loan_ref, contractHash },
      tenantId,
    });
    res.json({
      message: 'Loan approved & NCA Credit Agreement dispatched to client portal for ECTA signature.',
      contractHash,
    });
  } catch (err) {
    logger.error('POST /loans/:id/approve error', err);
    res.status(500).json({ error: 'Approval failed' });
  }
});

// ─── POST /api/loans/:id/reject — Reject / Cancel Pending or Approved Loan ───
router.post('/:id/reject', param('id').isUUID(), async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  try {
    const loan = await queryOne<any>('SELECT * FROM loans WHERE id = $1 AND tenant_id = $2', [req.params.id, tenantId]);
    if (!loan) return res.status(404).json({ error: 'Loan not found' });

    if (['ACTIVE', 'DISBURSED'].includes(String(loan.loan_status))) {
      return res.status(409).json({
        error: `Loan ${loan.loan_ref} is already ACTIVE/DISBURSED and cannot be rejected. Use settlement or write-off controls instead.`,
      });
    }

    const reason = req.body?.reason ? String(req.body.reason).trim() : 'Declined by credit administrator';
    await query(
      `UPDATE loans
       SET loan_status = 'DECLINED',
           close_reason = 'RJ',
           close_date = CURRENT_DATE,
           updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2`,
      [req.params.id, tenantId]
    );

    await auditLog({
      entityType: 'loan',
      entityId: req.params.id,
      action: 'LOAN_REJECTED',
      afterData: { loanRef: loan.loan_ref, reason },
      tenantId,
    });

    res.json({ message: `Loan ${loan.loan_ref} rejected and closed.`, loanRef: loan.loan_ref });
  } catch (err) {
    logger.error('POST /loans/:id/reject error', err);
    res.status(500).json({ error: 'Failed to reject loan application' });
  }
});

// ─── DELETE /api/loans/:id — Owner-only removal of duplicate/pending/cancelled loan ───
router.delete('/:id', requireRole('OWNER', 'ADMIN', 'SUPER_ADMIN'), param('id').isUUID(), async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  const forceDelete = String(req.query.force || '').toLowerCase() === 'true';
  try {
    const loan = await queryOne<any>('SELECT * FROM loans WHERE id = $1 AND tenant_id = $2', [req.params.id, tenantId]);
    if (!loan) return res.status(404).json({ error: 'Loan not found' });

    if (!forceDelete && ['ACTIVE', 'DISBURSED'].includes(String(loan.loan_status))) {
      return res.status(409).json({
        error: `Loan ${loan.loan_ref} is ACTIVE/DISBURSED. Pass force=true as System Owner to override statutory ledger lock.`,
      });
    }

    await query('DELETE FROM payments WHERE loan_id = $1', [loan.id]).catch(() => {});
    await query('DELETE FROM mandates WHERE loan_id = $1', [loan.id]).catch(() => {});
    await query('DELETE FROM paidup_letters WHERE loan_id = $1', [loan.id]).catch(() => {});
    await query('DELETE FROM s129_notices WHERE loan_id = $1', [loan.id]).catch(() => {});
    await query('DELETE FROM contract_signatures WHERE loan_id = $1', [loan.id]).catch(() => {});
    await query('DELETE FROM fraud_checks WHERE loan_id = $1', [loan.id]).catch(() => {});
    await query('DELETE FROM loans WHERE id = $1 AND tenant_id = $2', [loan.id, tenantId]);

    await auditLog({
      entityType: 'loan',
      entityId: loan.id,
      action: 'LOAN_DELETED_BY_OWNER',
      beforeData: { loanRef: loan.loan_ref, status: loan.loan_status, principal: loan.principal_amount },
      tenantId,
    });

    res.json({ message: `Loan ${loan.loan_ref} permanently deleted.` });
  } catch (err) {
    logger.error('DELETE /loans/:id error', err);
    res.status(500).json({ error: 'Failed to delete loan record' });
  }
});

// ─── POST /api/loans/:id/contract ────────────────────────────
router.post('/:id/contract', param('id').isUUID(), async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  try {
    const loan = await queryOne<Record<string, string>>(
      'SELECT * FROM loans WHERE id = $1 AND tenant_id = $2', [req.params.id, tenantId]
    );
    if (!loan) return res.status(404).json({ error: 'Loan not found' });

    const result = await generateContract({
      borrowerId: loan.borrower_id,
      loanId: req.params.id,
      principal: Number(loan.principal_amount),
      termMonths: Number(loan.term_months),
      interestRatePa: Number(loan.interest_rate_pa),
      loanPurpose: loan.loan_purpose,
      debitDay: Number(loan.debit_day),
      officerName: req.body.officerName || 'Authorised Officer',
    });

    res.json({ contractHash: result.contractHash, pdfS3Key: result.pdfS3Key, message: 'Contract generated. Awaiting borrower signature.' });
  } catch (err) {
    logger.error('Contract generation error', err);
    res.status(500).json({ error: 'Contract generation failed' });
  }
});

// ─── POST /api/loans/:id/mandate ─────────────────────────────
router.post('/:id/mandate',
  param('id').isUUID(),
  body('bankAccountNo').notEmpty(),
  body('bankBranchCode').notEmpty(),
  body('bankName').notEmpty(),
  async (req: Request, res: Response) => {
    const tenantId = (req as any).tenantId;
    try {
      const loan = await queryOne<Record<string, unknown>>(`
        SELECT l.*, b.mobile, b.id_number FROM loans l
        JOIN borrowers b ON b.id = l.borrower_id 
        WHERE l.id = $1 AND l.tenant_id = $2
      `, [req.params.id, tenantId]);
      if (!loan) return res.status(404).json({ error: 'Loan not found' });
      if (!loan.contract_signed_at) {
        return res.status(400).json({
          error: 'Mandate blocked: Client must sign the NCA S93 Credit Agreement on their portal before a DebiCheck mandate can be issued.',
        });
      }

      const result = await createTt1Mandate({
        loanId: req.params.id,
        borrowerId: String(loan.borrower_id),
        amount: Number(loan.instalment_amount),
        debitDay: Number(loan.debit_day),
        bankAccountNo: req.body.bankAccountNo,
        bankBranchCode: req.body.bankBranchCode,
        bankName: req.body.bankName,
        consumerPhone: String(loan.mobile),
      });

      res.json(result);
    } catch (err) {
      res.status(500).json({ error: 'Mandate creation failed' });
    }
  }
);

// ─── POST /api/loans/:id/disburse — Gate 4: Strict Institutional Disbursement Guard ──
router.post('/:id/disburse', param('id').isUUID(), async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  try {
    const loan = await queryOne<Record<string, unknown>>('SELECT * FROM loans WHERE id = $1 AND tenant_id = $2', [req.params.id, tenantId]);
    if (!loan) return res.status(404).json({ error: 'Loan not found' });
    if (loan.loan_status !== 'APPROVED') {
      return res.status(400).json({ error: `Disbursement blocked: Loan must be APPROVED first (current status: ${loan.loan_status}).` });
    }
    if (!loan.contract_signed_at) {
      return res.status(400).json({
        error: 'Disbursement blocked: Client has not electronically signed the NCA S93 Credit Agreement yet. Funds cannot be released without a legally binding signed contract.',
      });
    }

    // Gate 3: Require an authenticated/active DebiCheck or Stitch mandate before releasing funds
    const activeMandate = await queryOne<{ id: string; status: string; netcash_ref: string }>(
      `SELECT id, status, netcash_ref FROM mandates
       WHERE loan_id = $1 AND status::text IN ('AUTHENTICATED', 'ACTIVE')
       ORDER BY created_at DESC LIMIT 1`,
      [req.params.id]
    );
    if (!activeMandate) {
      return res.status(400).json({
        error: 'Disbursement blocked: No authenticated DebiCheck / bank mandate on file for this loan. Client must authenticate their mandate before funds can be released.',
      });
    }

    const disbRef = `DISB-${Date.now()}`;
    await query(
      `UPDATE loans SET loan_status = 'ACTIVE', disbursed_at = NOW(), disbursement_ref = $1, updated_at = NOW() WHERE id = $2 AND tenant_id = $3`,
      [disbRef, req.params.id, tenantId]
    );

    await auditLog({
      entityType: 'loan',
      entityId: req.params.id,
      action: 'LOAN_DISBURSED',
      afterData: { disbRef, mandateId: activeMandate.id, mandateRef: activeMandate.netcash_ref },
      tenantId,
    });
    res.json({ message: `Funds disbursed via EFT (${disbRef}). Loan is now ACTIVE.`, disbursementRef: disbRef });
  } catch (err) {
    logger.error('POST /loans/:id/disburse error', err);
    res.status(500).json({ error: 'Disbursement failed' });
  }
});



// ─── POST /api/loans/:id/not-taken-up — Client did not take approved loan (30-day cooling-off + fraud flag) ──
router.post('/:id/not-taken-up', async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  try {
    await query(`
      ALTER TABLE borrowers
      ADD COLUMN IF NOT EXISTS cooling_off_until TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS cooling_off_reason TEXT
    `);

    const loan = await queryOne<any>(
      'SELECT id, loan_ref, borrower_id, principal_amount, loan_status FROM loans WHERE id = $1 AND tenant_id = $2',
      [req.params.id, tenantId]
    );
    if (!loan) return res.status(404).json({ error: 'Loan not found' });

    await query(
      `UPDATE loans SET loan_status = 'DECLINED', close_reason = 'NT', close_date = CURRENT_DATE, updated_at = NOW() WHERE id = $1`,
      [loan.id]
    );

    const coolingOffUntil = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const reason = `Approved credit offer (${loan.loan_ref}) was not taken up by client — 30-day anti-fraud cooling-off period applied.`;

    await query(
      `UPDATE borrowers SET cooling_off_until = $1, cooling_off_reason = $2, updated_at = NOW() WHERE id = $3`,
      [coolingOffUntil, reason, loan.borrower_id]
    );

    await query(
      `INSERT INTO fraud_checks (borrower_id, loan_id, check_type, result, score, details)
       VALUES ($1, $2, 'ABANDONED_APPROVED_OFFER', 'FAIL', 85, $3)`,
      [
        loan.borrower_id,
        loan.id,
        JSON.stringify({ loanRef: loan.loan_ref, principalAmount: Number(loan.principal_amount), reason, coolingOffUntil }),
      ]
    ).catch((e) => logger.warn('fraud_checks insert skipped', e));

    await auditLog({
      entityType: 'loan',
      entityId: loan.id,
      action: 'APPROVED_OFFER_NOT_TAKEN_UP',
      afterData: { loanRef: loan.loan_ref, coolingOffUntil },
      tenantId,
    });

    res.json({
      message: 'Marked as Not Taken Up. 30-day anti-fraud cooling-off and fraud flag applied.',
      coolingOffUntil,
    });
  } catch (err) {
    logger.error('POST /loans/:id/not-taken-up error', err);
    res.status(500).json({ error: 'Failed to mark loan as not taken up' });
  }
});

// ─── GET /api/loans/:id/settlement-quote — Get settlement quote ──
router.get('/:id/settlement-quote', async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  const { id } = req.params;
  try {
    const loan = await queryOne<{ id: string; loan_ref: string; outstanding_balance: string; principal_amount: string; instalment_amount: string }>(
      'SELECT id, loan_ref, outstanding_balance, principal_amount, instalment_amount FROM loans WHERE id = $1 AND tenant_id = $2',
      [id, tenantId]
    );
    if (!loan) return res.status(404).json({ error: 'Loan not found' });

    // Fetch tenant details for banking instructions
    const tenant = await queryOne<{ name: string; landing_page_config: string }>(
      'SELECT name, landing_page_config FROM tenants WHERE id = $1',
      [tenantId]
    );

    const config = typeof tenant?.landing_page_config === 'string' 
      ? JSON.parse(tenant.landing_page_config) 
      : tenant?.landing_page_config;

    const bankName = config?.contact?.bankName || 'FNB (First National Bank)';
    const accountNumber = config?.contact?.accountNumber || '62849105829';
    const branchCode = config?.contact?.branchCode || '250655';

    const outstanding = Number(loan.outstanding_balance) || 0;
    const interestAccrued = Math.round(outstanding * 0.02); // 2% dynamic interest estimation accrued up to today
    const adminFees = 50; // R50 administration fee
    const totalSettlement = outstanding + interestAccrued + adminFees;

    res.json({
      loanId: loan.id,
      loanRef: loan.loan_ref,
      validUntil: new Date().toLocaleDateString('en-ZA'),
      outstandingPrincipal: outstanding,
      interestAccrued,
      adminFees,
      totalSettlement,
      bankingDetails: {
        bankName,
        accountNumber,
        branchCode,
        recipientName: tenant?.name || 'Londolani Financial Services',
        paymentReference: loan.loan_ref
      }
    });
  } catch (err) {
    logger.error('GET /loans/settlement-quote error', err);
    res.status(500).json({ error: 'Failed to calculate settlement quote' });
  }
});

export default router;
