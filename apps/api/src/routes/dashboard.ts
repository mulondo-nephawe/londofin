// dashboard.ts
import { Router, Request, Response } from 'express';
import { query } from '../db/client';

const router = Router();

router.get('/', async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  try {
    const [loanStats] = await query<Record<string, string>>(`
      SELECT
        COUNT(*) FILTER (WHERE loan_status = 'ACTIVE') AS active_loans,
        COUNT(*) FILTER (WHERE loan_status = 'PENDING') AS pending_loans,
        COUNT(*) FILTER (WHERE loan_status = 'APPROVED') AS approved_loans,
        COUNT(*) FILTER (WHERE days_in_arrears BETWEEN 1 AND 30) AS arrears_30,
        COUNT(*) FILTER (WHERE days_in_arrears > 30) AS arrears_60_plus,
        SUM(outstanding_balance) FILTER (WHERE loan_status = 'ACTIVE') AS total_book,
        SUM(arrears_amount) AS total_arrears
      FROM loans
      WHERE tenant_id = $1
    `, [tenantId]);

    const [collectionStats] = await query<Record<string, string>>(`
      SELECT
        COUNT(*) FILTER (WHERE status = 'COLLECTED' AND payment_date >= CURRENT_DATE - 30) AS collected_30d,
        COUNT(*) FILTER (WHERE status = 'FAILED' AND payment_date >= CURRENT_DATE - 30) AS failed_30d,
        SUM(amount) FILTER (WHERE status = 'COLLECTED' AND payment_date >= CURRENT_DATE - 30) AS collected_amount_30d
      FROM payments
      WHERE tenant_id = $1
    `, [tenantId]);

    const recentLoans = await query(`
      SELECT l.id, l.loan_ref, l.principal_amount, l.loan_status, l.created_at,
             b.first_names || ' ' || b.surname AS borrower_name
      FROM loans l JOIN borrowers b ON b.id = l.borrower_id
      WHERE l.tenant_id = $1
      ORDER BY l.created_at DESC LIMIT 5
    `, [tenantId]);

    const pipeline = await query<Record<string, string>>(`
      SELECT loan_status, COUNT(*) AS count, SUM(principal_amount) AS total
      FROM loans 
      WHERE tenant_id = $1
      GROUP BY loan_status
    `, [tenantId]);

    res.json({
      loanStats: {
        activeLoans: Number(loanStats?.active_loans || 0),
        pendingLoans: Number(loanStats?.pending_loans || 0),
        approvedLoans: Number(loanStats?.approved_loans || 0),
        arrears30: Number(loanStats?.arrears_30 || 0),
        arrears60Plus: Number(loanStats?.arrears_60_plus || 0),
        totalBook: Number(loanStats?.total_book || 0),
        totalArrears: Number(loanStats?.total_arrears || 0),
      },
      collectionStats: {
        collected30d: Number(collectionStats?.collected_30d || 0),
        failed30d: Number(collectionStats?.failed_30d || 0),
        collectedAmount30d: Number(collectionStats?.collected_amount_30d || 0),
        collectionRate: collectionStats?.collected_30d && collectionStats?.failed_30d
          ? ((Number(collectionStats.collected_30d) / (Number(collectionStats.collected_30d) + Number(collectionStats.failed_30d))) * 100).toFixed(1)
          : '100.0',
      },
      recentLoans,
      pipeline,
    });
  } catch (err) {
    res.status(500).json({ error: 'Dashboard data error' });
  }
});

export default router;
