import { Router, Request, Response } from 'express';
import { query } from '../db/client';
import { logger } from '../lib/logger';

const router = Router();

// Netcash payment result callback
router.post('/netcash/payment', async (req: Request, res: Response) => {
  try {
    const { Reference, Amount, Status, AccountRef } = req.body;
    logger.info(`Netcash payment webhook: ${Reference} ${Status} R${Amount}`);

    const status = Status === 'Paid' ? 'COLLECTED' : Status === 'Unpaid' ? 'NSF' : 'FAILED';

    const [loan] = await query<{ id: string }>(
      `SELECT id FROM loans WHERE loan_ref = $1 OR debicheck_mandate = $2 LIMIT 1`,
      [AccountRef, Reference]
    );

    if (loan) {
      await query(
        `INSERT INTO payments (loan_id, amount, payment_date, status, netcash_ref)
         VALUES ($1,$2,CURRENT_DATE,$3,$4)`,
        [loan.id, Amount, status, Reference]
      );

      if (status === 'COLLECTED') {
        await query(
          `UPDATE loans SET
             total_paid = total_paid + $1,
             outstanding_balance = GREATEST(0, outstanding_balance - $1),
             payment_status_code = '000', days_in_arrears = 0, arrears_amount = 0,
             updated_at = NOW()
           WHERE id = $2`,
          [Amount, loan.id]
        );
      } else {
        await query(
          `UPDATE loans SET
             days_in_arrears = days_in_arrears + 1,
             arrears_amount = arrears_amount + $1,
             payment_status_code = CASE
               WHEN days_in_arrears >= 120 THEN '150'
               WHEN days_in_arrears >= 90  THEN '120'
               WHEN days_in_arrears >= 60  THEN '090'
               WHEN days_in_arrears >= 30  THEN '060'
               ELSE '030' END,
             updated_at = NOW()
           WHERE id = $2`,
          [Amount, loan.id]
        );
      }
    }

    res.status(200).send('OK');
  } catch (err) {
    logger.error('Netcash payment webhook error', err);
    res.status(200).send('OK'); // Always 200 to Netcash
  }
});

// DebiCheck mandate authentication callback
router.post('/netcash/mandate', async (req: Request, res: Response) => {
  try {
    const { MandateReference, AuthStatus } = req.body;
    const authenticated = AuthStatus === 'Authenticated';
    const [updatedMandate] = await query<{ loan_id: string }>(
      `UPDATE mandates
       SET status = $1, authenticated_at = CASE WHEN $2 THEN NOW() ELSE NULL END
       WHERE netcash_ref = $3
       RETURNING loan_id`,
      [authenticated ? 'AUTHENTICATED' : 'CANCELLED', authenticated, MandateReference]
    );
    if (authenticated && updatedMandate?.loan_id) {
      await query(
        `UPDATE loans SET debicheck_mandate = $1, updated_at = NOW() WHERE id = $2`,
        [MandateReference, updatedMandate.loan_id]
      ).catch(() => {});
    }
    logger.info(`Mandate ${MandateReference}: ${AuthStatus}`);
    res.status(200).send('OK');
  } catch (err) {
    res.status(200).send('OK');
  }
});

export default router;
