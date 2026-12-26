// ============================================================
// l700.ts
// ============================================================
import { Router, Request, Response } from 'express';
import { query } from '../db/client';
import { generateL700Export, submitL700ToSacrra } from '../services/l700';

const router = Router();

router.get('/exports', async (_req: Request, res: Response) => {
  const exports = await query('SELECT * FROM l700_exports ORDER BY created_at DESC LIMIT 24');
  res.json(exports);
});

router.post('/generate', async (req: Request, res: Response) => {
  try {
    const month = req.body.month ? new Date(req.body.month) : new Date();
    const result = await generateL700Export(month);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'L700 generation failed' });
  }
});

router.post('/submit/:exportId', async (req: Request, res: Response) => {
  try {
    const result = await submitL700ToSacrra(req.params.exportId);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'L700 submission failed' });
  }
});

router.get('/preview', async (_req: Request, res: Response) => {
  const records = await query('SELECT * FROM v_l700_monthly LIMIT 5');
  res.json(records);
});

export default router;
