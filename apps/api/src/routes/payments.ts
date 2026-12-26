// payments.ts
import { Router, Request, Response } from 'express';
import { query } from '../db/client';

const router = Router();

router.get('/', async (req: Request, res: Response) => {
  const { loanId, status, page = '1' } = req.query;
  const offset = (Number(page) - 1) * 25;
  let where = 'WHERE 1=1';
  const params: unknown[] = [25, offset];
  if (loanId) { params.push(loanId); where += ` AND p.loan_id = $${params.length}`; }
  if (status) { params.push(status); where += ` AND p.status = $${params.length}`; }

  const payments = await query(`
    SELECT p.*, l.loan_ref, b.first_names || ' ' || b.surname AS borrower_name
    FROM payments p
    JOIN loans l ON l.id = p.loan_id
    JOIN borrowers b ON b.id = l.borrower_id
    ${where} ORDER BY p.payment_date DESC LIMIT $1 OFFSET $2
  `, params);

  res.json(payments);
});

router.post('/record', async (req: Request, res: Response) => {
  try {
    const { loanId, amount, paymentDate, status, netcashRef, mandateRef } = req.body;
    const [payment] = await query<{ id: string }>(
      `INSERT INTO payments (loan_id, amount, payment_date, status, netcash_ref, mandate_ref)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [loanId, amount, paymentDate || new Date(), status || 'COLLECTED', netcashRef, mandateRef]
    );

    if (status === 'COLLECTED') {
      await query(
        `UPDATE loans SET total_paid = total_paid + $1, outstanding_balance = outstanding_balance - $1,
         payment_status_code = '000', days_in_arrears = 0, arrears_amount = 0, updated_at = NOW()
         WHERE id = $2`,
        [amount, loanId]
      );
    }

    res.status(201).json({ paymentId: payment.id });
  } catch (err) {
    res.status(500).json({ error: 'Failed to record payment' });
  }
});

export default router;
