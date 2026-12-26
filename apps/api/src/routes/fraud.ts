import { Router, Request, Response } from 'express';
import { query } from '../db/client';
import { analyseStatement } from '../services/fraud';

const router = Router();

router.get('/checks', async (_req: Request, res: Response) => {
  const checks = await query(`
    SELECT fc.*, b.first_names || ' ' || b.surname AS borrower_name
    FROM fraud_checks fc LEFT JOIN borrowers b ON b.id = fc.borrower_id
    ORDER BY fc.checked_at DESC LIMIT 50
  `);
  res.json(checks);
});

router.post('/analyse-statement', async (req: Request, res: Response) => {
  try {
    const { rawData, source } = req.body;
    const analysis = await analyseStatement(rawData || {}, source || 'PDF_UPLOAD');
    res.json(analysis);
  } catch (err) {
    res.status(500).json({ error: 'Analysis failed' });
  }
});

export default router;
