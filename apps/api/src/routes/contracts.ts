// contracts.ts
import { Router, Request, Response } from 'express';
import { param } from 'express-validator';
import { queryOne } from '../db/client';
import { recordSignature } from '../services/contracts';
import { generatePaidUpLetter } from '../services/integrations';
import { storage } from '../services/storage';

const router = Router();

// GET /api/contracts/:loanId/pdf — Stream the generated contract PDF from MinIO
router.get('/:loanId/pdf', param('loanId').isUUID(), async (req: Request, res: Response) => {
  try {
    const loan = await queryOne<{ contract_s3: string }>('SELECT contract_s3 FROM loans WHERE id = $1', [req.params.loanId]);
    if (!loan || !loan.contract_s3) {
      return res.status(404).json({ error: 'Contract PDF not found or not generated yet' });
    }

    const stream = await storage.getObject('contracts', loan.contract_s3);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="contract.pdf"');
    stream.pipe(res);
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve contract PDF' });
  }
});

// POST /api/contracts/:loanId/sign — Record borrower signature + selfie
router.post('/:loanId/sign', param('loanId').isUUID(), async (req: Request, res: Response) => {
  try {
    const { signatureSvg, selfieBase64, gpsLat, gpsLng, deviceFingerprint } = req.body;
    if (!signatureSvg || !selfieBase64) {
      return res.status(400).json({ error: 'Signature SVG and selfie required' });
    }

    const loan = await queryOne<{ borrower_id: string }>('SELECT borrower_id FROM loans WHERE id = $1', [req.params.loanId]);
    if (!loan) return res.status(404).json({ error: 'Loan not found' });

    const result = await recordSignature({
      loanId: req.params.loanId,
      borrowerId: loan.borrower_id,
      signatureSvg,
      selfieBase64,
      gpsLat,
      gpsLng,
      deviceFingerprint,
    });

    res.json({ ...result, message: 'Contract signed. Ready for disbursement.' });
  } catch (err) {
    res.status(500).json({ error: 'Signature capture failed' });
  }
});

// POST /api/contracts/:loanId/paidup — Generate paid-up letter
router.post('/:loanId/paidup', async (req: Request, res: Response) => {
  try {
    const result = await generatePaidUpLetter(req.params.loanId);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'Paid-up letter generation failed' });
  }
});

export default router;
