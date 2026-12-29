// dashboard.ts — Bank-Grade Institutional Portfolio Telemetry & Operational Queues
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
        COUNT(*) FILTER (WHERE loan_status = 'CLOSED' AND close_reason = 'PU') AS closed_paid_up,
        COUNT(*) FILTER (WHERE loan_status IN ('ACTIVE', 'ARREARS') AND COALESCE(days_in_arrears, 0) = 0) AS current_loans,
        COUNT(*) FILTER (WHERE days_in_arrears BETWEEN 1 AND 30) AS arrears_30,
        COUNT(*) FILTER (WHERE days_in_arrears BETWEEN 31 AND 60) AS arrears_31_60,
        COUNT(*) FILTER (WHERE days_in_arrears > 60) AS arrears_60_plus,
        COALESCE(SUM(outstanding_balance) FILTER (WHERE loan_status IN ('ACTIVE', 'ARREARS')), 0) AS total_book,
        COALESCE(SUM(outstanding_balance) FILTER (WHERE days_in_arrears > 30), 0) AS par_30_book,
        COALESCE(SUM(arrears_amount), 0) AS total_arrears,
        COALESCE(SUM(principal_amount) FILTER (WHERE loan_status IN ('ACTIVE', 'ARREARS', 'CLOSED')), 0) AS total_originated,
        COALESCE(AVG(interest_rate_pa) FILTER (WHERE loan_status IN ('ACTIVE', 'ARREARS')), 0) AS avg_rate_pa
      FROM loans
      WHERE tenant_id = $1
    `, [tenantId]);

    const [borrowerStats] = await query<Record<string, string>>(`
      SELECT
        COUNT(*) AS total_borrowers,
        COUNT(*) FILTER (WHERE dha_verified = TRUE) AS verified_fica,
        COUNT(*) FILTER (WHERE COALESCE(dha_verified, FALSE) = FALSE) AS unverified_fica
      FROM borrowers
      WHERE tenant_id = $1
    `, [tenantId]);

    const [collectionStats] = await query<Record<string, string>>(`
      SELECT
        COUNT(*) FILTER (WHERE p.status = 'COLLECTED' AND p.payment_date >= CURRENT_DATE - 30) AS collected_30d,
        COUNT(*) FILTER (WHERE p.status IN ('FAILED', 'NSF') AND p.payment_date >= CURRENT_DATE - 30) AS failed_30d,
        COALESCE(SUM(p.amount) FILTER (WHERE p.status = 'COLLECTED' AND p.payment_date >= CURRENT_DATE - 30), 0) AS collected_amount_30d,
        COALESCE(SUM(p.amount) FILTER (WHERE p.status = 'COLLECTED'), 0) AS total_collected_all_time
      FROM payments p
      JOIN loans l ON l.id = p.loan_id
      WHERE l.tenant_id = $1
    `, [tenantId]);

    const actionQueue = await query(`
      SELECT l.id, l.loan_ref, l.borrower_id, l.principal_amount, l.term_months,
             l.instalment_amount, l.loan_status, l.created_at,
             b.first_names || ' ' || b.surname AS borrower_name,
             b.dha_verified
      FROM loans l
      JOIN borrowers b ON b.id = l.borrower_id
      WHERE l.tenant_id = $1 AND l.loan_status IN ('PENDING', 'APPROVED')
      ORDER BY l.created_at DESC
      LIMIT 8
    `, [tenantId]);

    const recentLoans = await query(`
      SELECT l.id, l.loan_ref, l.principal_amount, l.loan_status, l.created_at,
             b.first_names || ' ' || b.surname AS borrower_name
      FROM loans l JOIN borrowers b ON b.id = l.borrower_id
      WHERE l.tenant_id = $1
      ORDER BY l.created_at DESC LIMIT 6
    `, [tenantId]);

    const pipeline = await query<Record<string, string>>(`
      SELECT loan_status, COUNT(*) AS count, COALESCE(SUM(principal_amount), 0) AS total
      FROM loans
      WHERE tenant_id = $1
      GROUP BY loan_status
    `, [tenantId]);

    const totalBook = Number(loanStats?.total_book || 0);
    const par30Book = Number(loanStats?.par_30_book || 0);
    const par30Ratio = totalBook > 0 ? ((par30Book / totalBook) * 100).toFixed(1) : '0.0';

    const col30 = Number(collectionStats?.collected_30d || 0);
    const fail30 = Number(collectionStats?.failed_30d || 0);
    const collectionRate = col30 + fail30 > 0 ? ((col30 / (col30 + fail30)) * 100).toFixed(1) : '100.0';

    const totalBorrowers = Number(borrowerStats?.total_borrowers || 0);
    const verifiedFica = Number(borrowerStats?.verified_fica || 0);
    const ficaVerifiedPct = totalBorrowers > 0 ? Math.round((verifiedFica / totalBorrowers) * 100) : 0;

    res.json({
      loanStats: {
        activeLoans: Number(loanStats?.active_loans || 0),
        pendingLoans: Number(loanStats?.pending_loans || 0),
        approvedLoans: Number(loanStats?.approved_loans || 0),
        closedPaidUp: Number(loanStats?.closed_paid_up || 0),
        currentLoans: Number(loanStats?.current_loans || 0),
        arrears30: Number(loanStats?.arrears_30 || 0),
        arrears31To60: Number(loanStats?.arrears_31_60 || 0),
        arrears60Plus: Number(loanStats?.arrears_60_plus || 0),
        totalBook,
        par30Book,
        par30Ratio,
        totalArrears: Number(loanStats?.total_arrears || 0),
        totalOriginated: Number(loanStats?.total_originated || 0),
        avgRatePa: Number(loanStats?.avg_rate_pa || 0).toFixed(1),
      },
      borrowerStats: {
        totalBorrowers,
        verifiedFica,
        unverifiedFica: Number(borrowerStats?.unverified_fica || 0),
        ficaVerifiedPct,
      },
      collectionStats: {
        collected30d: col30,
        failed30d: fail30,
        collectedAmount30d: Number(collectionStats?.collected_amount_30d || 0),
        totalCollectedAllTime: Number(collectionStats?.total_collected_all_time || 0),
        collectionRate,
      },
      actionQueue,
      recentLoans,
      pipeline,
    });
  } catch (err) {
    res.status(500).json({ error: 'Dashboard data error' });
  }
});

export default router;
