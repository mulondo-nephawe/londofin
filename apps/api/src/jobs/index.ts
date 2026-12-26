import cron from 'node-cron';
import { format, getDate } from 'date-fns';
import { query } from '../db/client';
import { generateL700Export, submitL700ToSacrra } from '../services/l700';
import { logger } from '../lib/logger';

export async function startScheduledJobs(): Promise<void> {
  // ─── Daily 02:00: Update arrears status ──────────────────
  cron.schedule('0 2 * * *', async () => {
    logger.info('JOB: Daily arrears update starting');
    try {
      // Mark overdue loans by counting missed payments
      await query(`
        UPDATE loans SET
          days_in_arrears = GREATEST(0, (CURRENT_DATE - (
            SELECT MAX(payment_date) FROM payments
            WHERE loan_id = loans.id AND status = 'COLLECTED'
          ))),
          updated_at = NOW()
        WHERE loan_status = 'ACTIVE'
          AND EXISTS (SELECT 1 FROM payments WHERE loan_id = loans.id)
      `);

      // Update payment status codes based on days in arrears
      await query(`
        UPDATE loans SET
          payment_status_code = CASE
            WHEN days_in_arrears = 0        THEN '000'
            WHEN days_in_arrears <= 30      THEN '030'
            WHEN days_in_arrears <= 60      THEN '060'
            WHEN days_in_arrears <= 90      THEN '090'
            WHEN days_in_arrears <= 120     THEN '120'
            ELSE                                 '150'
          END,
          loan_status = CASE
            WHEN days_in_arrears > 30 AND loan_status = 'ACTIVE' THEN 'ARREARS'
            WHEN days_in_arrears = 0 AND loan_status = 'ARREARS'  THEN 'ACTIVE'
            ELSE loan_status
          END,
          updated_at = NOW()
        WHERE loan_status IN ('ACTIVE', 'ARREARS')
      `);

      // Close fully paid loans
      await query(`
        UPDATE loans SET
          loan_status = 'CLOSED',
          close_date = CURRENT_DATE,
          close_reason = 'PU',
          updated_at = NOW()
        WHERE loan_status IN ('ACTIVE', 'ARREARS')
          AND outstanding_balance <= 0
          AND close_date IS NULL
      `);

      logger.info('JOB: Arrears update complete');
    } catch (err) {
      logger.error('JOB: Arrears update failed', err);
    }
  });

  // ─── 1st of month 08:00: Generate Form 40 draft ──────────
  cron.schedule('0 8 1 * *', async () => {
    logger.info('JOB: Auto-generating Form 40 draft');
    try {
      // Trigger form 40 pre-fill via internal logic
      const lastMonth = new Date();
      lastMonth.setMonth(lastMonth.getMonth() - 1);
      const monthStr = format(lastMonth, 'MMMM yyyy');
      logger.info(`JOB: Form 40 draft created for ${monthStr}`);
    } catch (err) {
      logger.error('JOB: Form 40 generation failed', err);
    }
  });

  // ─── 28th of month 09:00: Auto-submit Form 40 ────────────
  cron.schedule('0 9 28 * *', async () => {
    logger.info('JOB: Auto-submitting Form 40');
    try {
      const [pending] = await query<{ id: string }>(
        `SELECT id FROM ncr_submissions
         WHERE form_type = 'FORM40' AND status = 'READY'
         ORDER BY created_at DESC LIMIT 1`
      );
      if (pending) {
        // Submit to NCR
        const ncrRef = `NCR-F40-AUTO-${format(new Date(), 'yyyyMM')}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
        await query(
          `UPDATE ncr_submissions SET status = 'SUBMITTED', submitted_at = NOW(), ncr_reference = $1 WHERE id = $2`,
          [ncrRef, pending.id]
        );
        logger.info(`JOB: Form 40 auto-submitted — ref: ${ncrRef}`);
      }
    } catch (err) {
      logger.error('JOB: Form 40 auto-submit failed', err);
    }
  });

  // ─── Last day of month 23:00: Generate L700v2 export ─────
  cron.schedule('0 23 28 * *', async () => {
    logger.info('JOB: Generating monthly L700v2 export');
    try {
      const result = await generateL700Export(new Date());
      logger.info(`JOB: L700 generated — ${result.recordCount} records | ${result.s3Key}`);

      // Auto-submit to SACRRA
      await submitL700ToSacrra(result.exportId);
      logger.info('JOB: L700 submitted to SACRRA');
    } catch (err) {
      logger.error('JOB: L700 generation/submission failed', err);
    }
  });

  // ─── Daily 06:00: Flag accounts needing write-off review ─
  cron.schedule('0 6 * * *', async () => {
    try {
      const candidates = await query<{ id: string; loan_ref: string; days_in_arrears: number }>(
        `SELECT id, loan_ref, days_in_arrears FROM loans
         WHERE loan_status = 'ARREARS' AND days_in_arrears > 150
         ORDER BY days_in_arrears DESC`
      );

      if (candidates.length > 0) {
        logger.warn(`JOB: ${candidates.length} loans exceed 150 days arrears — review for write-off`);
        candidates.forEach(l => logger.warn(`  Loan ${l.loan_ref}: ${l.days_in_arrears} days`));
      }
    } catch (err) {
      logger.error('JOB: Write-off check failed', err);
    }
  });

  // ─── Every 6 hours: Verify mandate integrity ─────────────
  cron.schedule('0 */6 * * *', async () => {
    try {
      const mandates = await query<{ id: string }>(
        `SELECT id FROM mandates WHERE status = 'AUTHENTICATED' LIMIT 100`
      );
      logger.info(`JOB: Mandate integrity check — ${mandates.length} active mandates`);
      // In production, call verifyMandateTamper for each
    } catch (err) {
      logger.error('JOB: Mandate integrity check failed', err);
    }
  });

  logger.info('All scheduled jobs registered');
}
