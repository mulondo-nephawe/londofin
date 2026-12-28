// payments.ts
import { Router, Request, Response } from 'express';
import { query, queryOne } from '../db/client';
import { issuePaidUpLetter } from '../services/paidup-and-statements';

const router = Router();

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
    res.status(500).json({ error: 'Failed to load payments' });
  }
});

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
    res.status(500).json({ error: 'Failed to record payment' });
  }
});

export default router;
