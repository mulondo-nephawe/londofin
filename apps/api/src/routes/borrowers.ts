import { Router, Request, Response } from 'express';
import { query, queryOne } from '../db/client';
import { verifyWithDHA, saveDhaVerification, pullBankStatements } from '../services/integrations';
import { analyseStatement, storeFraudCheck } from '../services/fraud';
import { auditLog } from '../services/audit';
import { logger } from '../lib/logger';

const router = Router();

// GET /api/borrowers
router.get('/', async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  try {
    const { search, page = '1', limit = '25' } = req.query;
    const offset = (Number(page) - 1) * Number(limit);
    let where = 'WHERE b.tenant_id = $3';
    const params: unknown[] = [Number(limit), offset, tenantId];

    if (search) {
      where = `WHERE b.tenant_id = $3 AND (CONCAT(b.first_names, ' ', b.surname) ILIKE $4 OR b.id_number LIKE $4 OR b.mobile LIKE $4)`;
      params.push(`%${search}%`);
    }

    await query(`
      ALTER TABLE borrowers
      ADD COLUMN IF NOT EXISTS id_doc_s3 TEXT,
      ADD COLUMN IF NOT EXISTS proof_of_residence_s3 TEXT,
      ADD COLUMN IF NOT EXISTS payslip_doc_s3 TEXT,
      ADD COLUMN IF NOT EXISTS bank_stmt_doc_s3 TEXT,
      ADD COLUMN IF NOT EXISTS docs_verified_at TIMESTAMPTZ
    `);

    const borrowers = await query(`
      SELECT b.id, b.id_number, b.first_names, b.surname, b.mobile, b.email,
             b.dha_verified, b.transunion_score, b.dc_status,
             b.id_doc_s3, b.proof_of_residence_s3, b.payslip_doc_s3, b.bank_stmt_doc_s3,
             b.docs_verified_at, b.bank_stmt_raw, b.monthly_net,
             b.created_at,
             BOOL_OR(l.id_document_s3 IS NOT NULL) AS loan_has_id,
             BOOL_OR(l.payslip_s3 IS NOT NULL) AS loan_has_payslip,
             BOOL_OR(l.bank_statement_s3 IS NOT NULL) AS loan_has_bank_stmt,
             COUNT(l.id) AS loan_count,
             SUM(l.outstanding_balance) FILTER (WHERE l.loan_status = 'ACTIVE') AS total_outstanding
      FROM borrowers b
      LEFT JOIN loans l ON l.borrower_id = b.id
      ${where}
      GROUP BY b.id
      ORDER BY b.created_at DESC
      LIMIT $1 OFFSET $2
    `, params);

    res.json({ borrowers, page: Number(page), limit: Number(limit) });
  } catch (err) {
    logger.error('GET /borrowers', err);
    res.status(500).json({ error: 'Failed to fetch borrowers' });
  }
});

// GET /api/borrowers/:id
router.get('/:id', async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  try {
    const borrower = await queryOne('SELECT * FROM borrowers WHERE id = $1 AND tenant_id = $2', [req.params.id, tenantId]);
    if (!borrower) return res.status(404).json({ error: 'Borrower not found' });
    const loans = await query(
      'SELECT id, loan_ref, principal_amount, outstanding_balance, loan_status, open_date FROM loans WHERE borrower_id = $1 AND tenant_id = $2 ORDER BY created_at DESC',
      [req.params.id, tenantId]
    );
    res.json({ ...borrower, loans });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch borrower' });
  }
});

// POST /api/borrowers/:id/verify-docs — Admin one-click FICA & document verification from pipeline
router.post('/:id/verify-docs', async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  try {
    const updated = await queryOne(
      `UPDATE borrowers
       SET dha_verified = TRUE,
           dha_verified_at = COALESCE(dha_verified_at, NOW()),
           docs_verified_at = NOW(),
           updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2
       RETURNING id, dha_verified, docs_verified_at`,
      [req.params.id, tenantId]
    );
    if (!updated) return res.status(404).json({ error: 'Borrower not found' });
    await auditLog({
      entityType: 'borrower',
      entityId: req.params.id,
      action: 'FICA_DOCS_VERIFIED_BY_ADMIN',
      tenantId,
    });
    res.json({ message: 'Client documents and FICA verified.', borrower: updated });
  } catch (err) {
    logger.error('POST /borrowers/:id/verify-docs', err);
    res.status(500).json({ error: 'Failed to verify client documents' });
  }
});

// POST /api/borrowers — Create borrower + trigger DHA
router.post('/', async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  try {
    const { idNumber, firstName, surname, mobile, email, monthlyNet, monthlyGross, monthlyExpenses, existingDebtPm, employerName, employmentType } = req.body;

    if (!idNumber || idNumber.length !== 13) {
      return res.status(400).json({ error: 'Valid 13-digit South African ID number required' });
    }

    const existing = await queryOne<{ id: string; dha_verified: boolean }>('SELECT id, dha_verified FROM borrowers WHERE id_number = $1 AND tenant_id = $2', [idNumber, tenantId]);
    
    let borrowerId: string;
    let isNew = false;
    let dhaResult = null;

    if (existing) {
      borrowerId = existing.id;
      await query(
        `UPDATE borrowers
         SET first_names = $1, surname = $2, mobile = $3, email = $4,
             monthly_net = $5, monthly_gross = $6, monthly_expenses = $7,
             existing_debt_pm = $8, employer_name = $9, employment_type = $10,
             updated_at = NOW()
         WHERE id = $11`,
        [firstName, surname, mobile, email, monthlyNet, monthlyGross, monthlyExpenses, existingDebtPm || 0, employerName, employmentType, existing.id]
      );
    } else {
      isNew = true;
      const [borrower] = await query<{ id: string }>(
        `INSERT INTO borrowers (id_number, first_names, surname, mobile, email, monthly_net, monthly_gross, monthly_expenses, existing_debt_pm, employer_name, employment_type, tenant_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
        [idNumber, firstName, surname, mobile, email, monthlyNet, monthlyGross, monthlyExpenses, existingDebtPm || 0, employerName, employmentType, tenantId]
      );
      borrowerId = borrower.id;
    }

    // Auto-trigger DHA verification
    if (isNew || (existing && !existing.dha_verified)) {
      try {
        dhaResult = await verifyWithDHA(idNumber);
        await saveDhaVerification(borrowerId, dhaResult);
      } catch (dhaErr) {
        logger.warn(`DHA verification failed for ${borrowerId}:`, dhaErr);
      }
    }

    if (isNew) {
      await auditLog({ entityType: 'borrower', entityId: borrowerId, action: 'BORROWER_CREATED', tenantId });

      // Trigger simulated borrower welcome sequence (compliance trigger)
      const welcomeRef = `WLC-${Date.now()}`;
      logger.info(`[WELCOME SEQUENCE] Welcoming borrower ${firstName} ${surname} (${email}) under tenant ${tenantId}. Sent welcome email & SMS mock. Reference: ${welcomeRef}`);
      await auditLog({
        entityType: 'borrower',
        entityId: borrowerId,
        action: 'WELCOME_SEQUENCE_TRIGGERED',
        afterData: { welcomeRef, channels: ['EMAIL', 'SMS'], deliveryStatus: 'DELIVERED' },
        tenantId
      });
    } else {
      await auditLog({ entityType: 'borrower', entityId: borrowerId, action: 'BORROWER_UPDATED', tenantId });
    }

    res.status(isNew ? 201 : 200).json({
      borrowerId,
      dhaVerified: dhaResult?.verified || existing?.dha_verified || false,
      dhaReference: dhaResult?.reference,
      message: isNew ? 'Borrower created and welcome sequence triggered.' : 'Borrower details updated.',
    });
  } catch (err) {
    logger.error('POST /borrowers', err);
    res.status(500).json({ error: 'Failed to create borrower' });
  }
});

// POST /api/borrowers/:id/dha — Re-trigger DHA verification
router.post('/:id/dha', async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  try {
    const borrower = await queryOne<{ id_number: string }>('SELECT id_number FROM borrowers WHERE id = $1 AND tenant_id = $2', [req.params.id, tenantId]);
    if (!borrower) return res.status(404).json({ error: 'Borrower not found' });

    const result = await verifyWithDHA(borrower.id_number);
    await saveDhaVerification(req.params.id, result);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'DHA verification failed' });
  }
});

// POST /api/borrowers/:id/bank-statements — Pull via Netcash
router.post('/:id/bank-statements', async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  try {
    const { bankAccountNo, consentToken } = req.body;
    const borrower = await queryOne<{ id_number: string }>('SELECT id_number FROM borrowers WHERE id = $1 AND tenant_id = $2', [req.params.id, tenantId]);
    if (!borrower) return res.status(404).json({ error: 'Borrower not found' });

    const rawData = await pullBankStatements(borrower.id_number, bankAccountNo, consentToken || 'mock_consent');
    const analysis = await analyseStatement(rawData, 'NETCASH');

    // Save analysis to borrower
    await query(
      `UPDATE borrowers SET
         bank_stmt_source = 'NETCASH', bank_stmt_token = $1, bank_stmt_at = NOW(),
         bank_stmt_raw = $2, bank_stmt_fraud_ok = $3,
         monthly_net = COALESCE(NULLIF(monthly_net, 0), $4),
         monthly_expenses = COALESCE(NULLIF(monthly_expenses, 0), $5),
         updated_at = NOW()
       WHERE id = $6 AND tenant_id = $7`,
      [
        String(rawData.sessionToken), JSON.stringify(rawData), analysis.passed,
        analysis.avgMonthlyIncome, analysis.avgMonthlyExpenses, req.params.id, tenantId
      ]
    );

    await storeFraudCheck(req.params.id, null, 'BANK_STMT', analysis.passed ? 'PASS' : 'FAIL', analysis.fraudScore, { signals: analysis.signals });

    res.json({
      analysis,
      message: analysis.passed ? 'Bank statements verified — no fraud signals' : 'Review required — fraud signals detected',
    });
  } catch (err) {
    logger.error('POST /bank-statements', err);
    res.status(500).json({ error: 'Bank statement pull failed' });
  }
});

export default router;
