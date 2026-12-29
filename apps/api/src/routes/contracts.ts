// contracts.ts
import { Router, Request, Response } from 'express';
import { param } from 'express-validator';
import { queryOne } from '../db/client';
import { recordSignature } from '../services/contracts';
import { renderPreAgreementAndContractHtml } from '../services/contract-signing';
import { generatePaidUpLetter } from '../services/integrations';
import { storage } from '../services/storage';

const router = Router();

// GET /api/contracts/:loanId/pdf — Stream generated contract PDF from PostgreSQL (or render signed HTML)
router.get('/:loanId/pdf', param('loanId').isUUID(), async (req: Request, res: Response) => {
  try {
    const loan = await queryOne<{ id: string; borrower_id: string; contract_s3: string; contract_signed_at: string }>(
      'SELECT id, borrower_id, contract_s3, contract_signed_at FROM loans WHERE id = $1',
      [req.params.loanId]
    );
    if (!loan) {
      return res.status(404).json({ error: 'Loan not found' });
    }

    // If client has already signed via ECTA OTP, render the signed official HTML agreement with signature stamp & hash
    if (loan.contract_signed_at) {
      const signedHtml = await renderPreAgreementAndContractHtml(loan.id, loan.borrower_id);
      if (signedHtml) {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.send(signedHtml);
      }
    }

    // Otherwise check PostgreSQL persisted PDF first
    const pgDoc = await queryOne<{ file_data_base64: string; file_name: string }>(
      `SELECT file_data_base64, file_name FROM borrower_documents
       WHERE loan_id = $1 AND doc_type = 'contract_pdf'
       ORDER BY uploaded_at DESC LIMIT 1`,
      [loan.id]
    ).catch(() => null);

    if (pgDoc?.file_data_base64) {
      const buf = Buffer.from(pgDoc.file_data_base64, 'base64');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${pgDoc.file_name || 'contract.pdf'}"`);
      return res.send(buf);
    }

    // Fallback: render official NCA S92/S93 HTML directly (never crashes on missing MinIO)
    const fallbackHtml = await renderPreAgreementAndContractHtml(loan.id, loan.borrower_id);
    if (fallbackHtml) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.send(fallbackHtml);
    }

    return res.status(404).json({ error: 'Contract has not been generated yet' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve contract document' });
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
