// mandates.ts
import { Router, Request, Response } from 'express';
import { query } from '../db/client';
import { verifyMandateTamper } from '../services/fraud';
import { exchangeStitchCode, executeStitchCollection } from '../services/stitch';

const router = Router();

router.get('/', async (req: Request, res: Response) => {
  const mandates = await query(`
    SELECT m.*, l.loan_ref, b.first_names || ' ' || b.surname AS borrower_name
    FROM mandates m JOIN loans l ON l.id = m.loan_id JOIN borrowers b ON b.id = m.borrower_id
    ORDER BY m.created_at DESC
  `);
  res.json(mandates);
});

router.get('/:id/verify', async (req: Request, res: Response) => {
  const result = await verifyMandateTamper(req.params.id);
  res.json(result);
});

router.post('/:id/cancel', async (req: Request, res: Response) => {
  await query(`UPDATE mandates SET status = 'CANCELLED', cancelled_at = NOW() WHERE id = $1`, [req.params.id]);
  res.json({ message: 'Mandate cancelled' });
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
      redirectUri: redirectUri || 'http://localhost:3002/stitch-callback'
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
      reference: reference || `REPAY-${req.params.id.substring(0, 8)}`
    });
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Stitch collection failed' });
  }
});

export default router;
