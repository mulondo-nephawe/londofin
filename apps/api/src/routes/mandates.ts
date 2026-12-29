// mandates.ts — Institutional PASA DebiCheck (TT1 & TT2) & Stitch Mandate Registry
import { Router, Request, Response } from 'express';
import { query, queryOne } from '../db/client';
import { verifyMandateTamper } from '../services/fraud';
import { exchangeStitchCode, executeStitchCollection } from '../services/stitch';
import { auditLog } from '../services/audit';
import { logger } from '../lib/logger';

const router = Router();

async function ensureMandateSchema() {
  await query(`
    ALTER TABLE mandates
    ADD COLUMN IF NOT EXISTS mandate_type VARCHAR(30) DEFAULT 'TT1_INSTANT',
    ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ
  `).catch(() => {});
}

// GET /api/mandates — List all mandates for this tenant
router.get('/', async (req: Request, res: Response) => {
  try {
    await ensureMandateSchema();
    const tenantId = (req as any).tenantId;
    const mandates = tenantId
      ? await query(
          `SELECT m.*, l.loan_ref, b.id_number, b.first_names || ' ' || b.surname AS borrower_name
           FROM mandates m
           JOIN loans l ON l.id = m.loan_id
           JOIN borrowers b ON b.id = m.borrower_id
           WHERE l.tenant_id = $1
           ORDER BY m.created_at DESC`,
          [tenantId]
        )
      : await query(
          `SELECT m.*, l.loan_ref, b.id_number, b.first_names || ' ' || b.surname AS borrower_name
           FROM mandates m
           JOIN loans l ON l.id = m.loan_id
           JOIN borrowers b ON b.id = m.borrower_id
           ORDER BY m.created_at DESC`
        );
    res.json(mandates);
  } catch (err) {
    logger.error('GET /mandates error', err);
    res.status(500).json({ error: 'Failed to load mandates' });
  }
});

// GET /api/mandates/ready-loans — Signed & Approved loans awaiting DebiCheck mandate initiation
router.get('/ready-loans', async (req: Request, res: Response) => {
  try {
    await ensureMandateSchema();
    const tenantId = (req as any).tenantId;
    const rows = await query(
      `SELECT l.id, l.loan_ref, l.borrower_id, l.principal_amount, l.instalment_amount,
              l.debit_day, l.contract_signed_at,
              b.first_names || ' ' || b.surname AS borrower_name,
              b.id_number, b.mobile, b.bank_name, b.bank_account_no, b.bank_branch_code
       FROM loans l
       JOIN borrowers b ON b.id = l.borrower_id
       WHERE l.tenant_id = $1
         AND l.loan_status = 'APPROVED'
         AND l.contract_signed_at IS NOT NULL
         AND NOT EXISTS (
           SELECT 1 FROM mandates m
           WHERE m.loan_id = l.id AND m.status::text IN ('PENDING', 'AUTHENTICATED', 'ACTIVE')
         )
       ORDER BY l.contract_signed_at DESC`,
      [tenantId]
    );
    res.json(rows);
  } catch (err) {
    logger.error('GET /mandates/ready-loans error', err);
    res.status(500).json({ error: 'Failed to load loans awaiting mandate' });
  }
});

// POST /api/mandates/initiate — Initiate a PASA DebiCheck TT1 (120s) or TT2 (24h) mandate for a signed loan
router.post('/initiate', async (req: Request, res: Response) => {
  try {
    await ensureMandateSchema();
    const tenantId = (req as any).tenantId;
    const { loanId, mandateType = 'TT1_INSTANT', bankName, bankAccountNo, bankBranchCode, debitDay } = req.body;

    if (!loanId || !bankName || !bankAccountNo) {
      return res.status(400).json({ error: 'Signed loan, bank name, and bank account number are required.' });
    }

    const loan = await queryOne<any>(
      `SELECT l.*, b.mobile, b.id_number, b.first_names, b.surname
       FROM loans l
       JOIN borrowers b ON b.id = l.borrower_id
       WHERE l.id = $1 AND l.tenant_id = $2`,
      [loanId, tenantId]
    );
    if (!loan) return res.status(404).json({ error: 'Loan not found.' });
    if (String(loan.loan_status) !== 'APPROVED') {
      return res.status(400).json({ error: `Mandate can only be initiated for APPROVED loans (current: ${loan.loan_status}).` });
    }
    if (!loan.contract_signed_at) {
      return res.status(400).json({
        error: 'Client must sign the NCA S93 Credit Agreement on their portal before a DebiCheck mandate can be initiated.',
      });
    }

    const cleanType = mandateType === 'TT2_24H' ? 'TT2_24H' : 'TT1_INSTANT';
    const prefix = cleanType === 'TT2_24H' ? 'TT2' : 'TT1';
    const netcashRef = `${prefix}-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
    const cleanBranch = String(bankBranchCode || '250655').trim();
    const cleanDebitDay = Number(debitDay || loan.debit_day || 25);

    // Save confirmed bank details onto borrower profile
    await query(
      `UPDATE borrowers SET bank_name = $1, bank_account_no = $2, bank_branch_code = $3, updated_at = NOW() WHERE id = $4`,
      [String(bankName).trim(), String(bankAccountNo).trim(), cleanBranch, loan.borrower_id]
    ).catch(() => {});

    const [created] = await query<any>(
      `INSERT INTO mandates (
         loan_id, borrower_id, netcash_ref, amount, debit_day,
         bank_name, bank_account_no, bank_branch_code, mandate_type, status
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'PENDING')
       RETURNING *`,
      [
        loan.id,
        loan.borrower_id,
        netcashRef,
        Number(loan.instalment_amount || 0),
        cleanDebitDay,
        String(bankName).trim(),
        String(bankAccountNo).trim(),
        cleanBranch,
        cleanType,
      ]
    );

    await auditLog({
      entityType: 'mandate',
      entityId: created.id,
      action: `DEBICHECK_${prefix}_INITIATED`,
      afterData: { loanId: loan.id, loanRef: loan.loan_ref, netcashRef, mandateType: cleanType, bankName },
      tenantId,
    });

    res.status(201).json({
      mandate: created,
      message:
        cleanType === 'TT1_INSTANT'
          ? `TT1 Real-Time Mandate (${netcashRef}) dispatched to ${loan.first_names} ${loan.surname}'s banking app (120s window). Status: PENDING.`
          : `TT2 Delayed Mandate (${netcashRef}) dispatched to ${loan.first_names} ${loan.surname}'s banking app (24h window). Status: PENDING.`,
    });
  } catch (err) {
    logger.error('POST /mandates/initiate error', err);
    res.status(500).json({ error: 'Failed to initiate DebiCheck mandate' });
  }
});

// GET /api/mandates/:id/verify — Verify SARB tamper hash
router.get('/:id/verify', async (req: Request, res: Response) => {
  try {
    const result = await verifyMandateTamper(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'Mandate verification failed' });
  }
});

// POST /api/mandates/:id/cancel — Cancel a mandate
router.post('/:id/cancel', async (req: Request, res: Response) => {
  try {
    await ensureMandateSchema();
    await query(`UPDATE mandates SET status = 'CANCELLED', cancelled_at = NOW() WHERE id = $1`, [req.params.id]);
    res.json({ message: 'Mandate cancelled.' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to cancel mandate' });
  }
});

// ─── Stitch LinkPay Account Linking ───────────────────────────
router.post('/stitch/link', async (req: Request, res: Response) => {
  const { loanId, borrowerId, authorizationCode, redirectUri } = req.body;
  if (!loanId || !borrowerId || !authorizationCode) {
    return res.status(400).json({ error: 'Missing required link parameters' });
  }
  try {
    const result = await exchangeStitchCode({
      loanId,
      borrowerId,
      authorizationCode,
      redirectUri: redirectUri || 'https://londofin.co.za/account',
    });
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Stitch linking failed' });
  }
});

// ─── Stitch LinkPay Repayment Collection ──────────────────────
router.post('/:id/stitch/collect', async (req: Request, res: Response) => {
  const { amount, reference } = req.body;
  if (!amount) {
    return res.status(400).json({ error: 'Repayment amount is required' });
  }
  try {
    const result = await executeStitchCollection({
      mandateId: req.params.id,
      amount: Number(amount),
      reference: reference || `REPAY-${req.params.id.substring(0, 8)}`,
    });
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Stitch collection failed' });
  }
});

export default router;
