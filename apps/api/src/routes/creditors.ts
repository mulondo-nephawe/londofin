// creditors.ts
import { Router, Request, Response } from 'express';
import { query, queryOne } from '../db/client';

const router = Router();

router.get('/', async (_req: Request, res: Response) => {
  const creditors = await query(`
    SELECT c.*,
      COUNT(l.id) AS loan_count,
      SUM(l.outstanding_balance) AS deployed_balance,
      SUM(l.principal_amount) AS total_lent,
      SUM(l.total_paid) AS total_repaid
    FROM creditors c
    LEFT JOIN loans l ON l.creditor_id = c.id AND l.loan_status NOT IN ('DECLINED')
    GROUP BY c.id ORDER BY c.created_at
  `);
  res.json(creditors);
});

router.get('/:id', async (req: Request, res: Response) => {
  const c = await queryOne('SELECT * FROM creditors WHERE id = $1', [req.params.id]);
  if (!c) return res.status(404).json({ error: 'Creditor not found' });
  const loans = await query('SELECT id, loan_ref, principal_amount, outstanding_balance, loan_status, interest_rate_pa FROM loans WHERE creditor_id = $1 ORDER BY created_at DESC', [req.params.id]);
  res.json({ ...c, loans });
});

router.post('/', async (req: Request, res: Response) => {
  try {
    const { name, entityType, totalCapital, agreedReturnPct, bankAccountNo, bankName, bankBranchCode, contactEmail } = req.body;
    const [c] = await query<{ id: string }>(
      `INSERT INTO creditors (name, entity_type, total_capital, agreed_return_pct, bank_account_no, bank_name, bank_branch_code, contact_email)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [name, entityType || 'INDIVIDUAL', totalCapital, agreedReturnPct, bankAccountNo, bankName, bankBranchCode, contactEmail]
    );
    res.status(201).json({ creditorId: c.id });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create creditor' });
  }
});

export default router;
