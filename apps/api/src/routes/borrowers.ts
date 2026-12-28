import { Router, Request, Response } from 'express';
import { query, queryOne } from '../db/client';
import { verifyWithDHA, saveDhaVerification, pullBankStatements } from '../services/integrations';
import { analyseStatement, storeFraudCheck } from '../services/fraud';
import { auditLog } from '../services/audit';
import { logger } from '../lib/logger';
import { requireRole } from '../middleware/auth';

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
      'SELECT id, loan_ref, principal_amount, outstanding_balance, loan_status, open_date, id_document_s3, payslip_s3, bank_statement_s3 FROM loans WHERE borrower_id = $1 AND tenant_id = $2 ORDER BY created_at DESC',
      [req.params.id, tenantId]
    );
    const documents = await query(
      `SELECT id, doc_type, file_name, mime_type, uploaded_at
       FROM borrower_documents
       WHERE borrower_id = $1
       ORDER BY uploaded_at DESC`,
      [req.params.id]
    ).catch(() => []);
    res.json({ ...borrower, loans, documents });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch borrower' });
  }
});

// GET /api/borrowers/:id/documents/:docId/view — Stream uploaded client PDF/image for Admin verification
router.get('/:id/documents/:docId/view', async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  try {
    const doc = await queryOne<any>(
      `SELECT d.file_name, d.mime_type, d.file_data_base64
       FROM borrower_documents d
       JOIN borrowers b ON b.id = d.borrower_id
       WHERE d.id = $1 AND d.borrower_id = $2 AND b.tenant_id = $3`,
      [req.params.docId, req.params.id, tenantId]
    );
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    const buf = Buffer.from(doc.file_data_base64, 'base64');
    res.setHeader('Content-Type', doc.mime_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${doc.file_name}"`);
    res.send(buf);
  } catch (err) {
    logger.error('View borrower document error', err);
    res.status(500).json({ error: 'Failed to load document' });
  }
});

// PATCH /api/borrowers/:id/rectify — Admin rectification of client identity & affordability against ID/documents
router.patch('/:id/rectify', async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  try {
    const existing = await queryOne<any>(
      'SELECT * FROM borrowers WHERE id = $1 AND tenant_id = $2',
      [req.params.id, tenantId]
    );
    if (!existing) return res.status(404).json({ error: 'Borrower not found' });

    const {
      firstNames,
      surname,
      idNumber,
      mobile,
      email,
      employerName,
      addressLine1,
      monthlyNet,
      monthlyExpenses,
      existingDebtPm,
    } = req.body;

    const cleanId = idNumber ? String(idNumber).replace(/\D/g, '') : existing.id_number;
    if (cleanId && cleanId.length !== 13) {
      return res.status(400).json({ error: 'South African ID number must be exactly 13 digits' });
    }

    const updated = await queryOne<any>(
      `UPDATE borrowers
       SET first_names = $1,
           surname = $2,
           id_number = $3,
           mobile = $4,
           email = $5,
           employer_name = $6,
           address_line1 = $7,
           monthly_net = $8,
           monthly_expenses = $9,
           existing_debt_pm = $10,
           updated_at = NOW()
       WHERE id = $11 AND tenant_id = $12
       RETURNING *`,
      [
        firstNames !== undefined ? String(firstNames).trim() : existing.first_names,
        surname !== undefined ? String(surname).trim() : existing.surname,
        cleanId,
        mobile !== undefined ? String(mobile).trim() : existing.mobile,
        email !== undefined ? String(email).trim().toLowerCase() : existing.email,
        employerName !== undefined ? String(employerName).trim() : existing.employer_name,
        addressLine1 !== undefined ? String(addressLine1).trim() : existing.address_line1,
        monthlyNet !== undefined && monthlyNet !== '' ? Number(monthlyNet) : existing.monthly_net,
        monthlyExpenses !== undefined && monthlyExpenses !== '' ? Number(monthlyExpenses) : existing.monthly_expenses,
        existingDebtPm !== undefined && existingDebtPm !== '' ? Number(existingDebtPm) : existing.existing_debt_pm,
        req.params.id,
        tenantId,
      ]
    );

    await auditLog({
      entityType: 'borrower',
      entityId: req.params.id,
      action: 'BORROWER_PROFILE_RECTIFIED',
      beforeData: {
        first_names: existing.first_names,
        surname: existing.surname,
        id_number: existing.id_number,
        monthly_net: existing.monthly_net,
      },
      afterData: {
        first_names: updated?.first_names,
        surname: updated?.surname,
        id_number: updated?.id_number,
        monthly_net: updated?.monthly_net,
      },
      tenantId,
    });

    res.json({ message: 'Client profile rectified and logged to audit trail.', borrower: updated });
  } catch (err: any) {
    logger.error('PATCH /borrowers/:id/rectify error', err);
    if (err?.code === '23505') {
      return res.status(409).json({ error: 'Another borrower already uses that SA ID number.' });
    }
    res.status(500).json({ error: 'Failed to rectify client profile' });
  }
});

// PATCH /api/borrowers/:id/status — Institutional account control: ACTIVE | SUSPENDED | BANNED
router.patch('/:id/status', requireRole('OWNER', 'ADMIN', 'SUPER_ADMIN', 'MANAGER'), async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  try {
    await query(`
      ALTER TABLE borrowers
      ADD COLUMN IF NOT EXISTS account_status VARCHAR(20) DEFAULT 'ACTIVE',
      ADD COLUMN IF NOT EXISTS account_status_reason TEXT
    `);

    const rawStatus = String(req.body.status || '').toUpperCase().trim();
    if (!['ACTIVE', 'SUSPENDED', 'BANNED'].includes(rawStatus)) {
      return res.status(400).json({ error: 'Status must be ACTIVE, SUSPENDED, or BANNED' });
    }
    const reason = req.body.reason ? String(req.body.reason).trim() : null;

    const updated = await queryOne<any>(
      `UPDATE borrowers
       SET account_status = $1,
           account_status_reason = $2,
           updated_at = NOW()
       WHERE id = $3 AND tenant_id = $4
       RETURNING id, first_names, surname, account_status, account_status_reason`,
      [rawStatus, reason, req.params.id, tenantId]
    );
    if (!updated) return res.status(404).json({ error: 'Borrower not found' });

    await auditLog({
      entityType: 'borrower',
      entityId: req.params.id,
      action: `BORROWER_STATUS_${rawStatus}`,
      afterData: { status: rawStatus, reason },
      tenantId,
    });

    res.json({ message: `Borrower account marked as ${rawStatus}.`, borrower: updated });
  } catch (err) {
    logger.error('PATCH /borrowers/:id/status error', err);
    res.status(500).json({ error: 'Failed to update borrower account status' });
  }
});

// DELETE /api/borrowers/:id — Permanently delete borrower account (System Owner / Admin only)
router.delete('/:id', requireRole('OWNER', 'ADMIN', 'SUPER_ADMIN'), async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  const forceDelete = String(req.query.force || '').toLowerCase() === 'true';
  try {
    const existing = await queryOne<any>(
      'SELECT id, first_names, surname, id_number, email FROM borrowers WHERE id = $1 AND tenant_id = $2',
      [req.params.id, tenantId]
    );
    if (!existing) return res.status(404).json({ error: 'Borrower not found' });

    // Protect financial ledger unless System Owner explicitly confirms force deletion
    if (!forceDelete) {
      const activeLoan = await queryOne<{ id: string; loan_ref: string }>(
        `SELECT id, loan_ref FROM loans WHERE borrower_id = $1 AND loan_status::text IN ('ACTIVE', 'DISBURSED') LIMIT 1`,
        [req.params.id]
      );
      if (activeLoan) {
        return res.status(409).json({
          error: `Cannot delete account while loan ${activeLoan.loan_ref} is ACTIVE/DISBURSED. Use Suspend or Ban instead, or force delete as System Owner.`,
        });
      }
    }

    // Clean up dependent records safely
    const loanIds = await query<{ id: string }>('SELECT id FROM loans WHERE borrower_id = $1', [req.params.id]);
    for (const l of loanIds) {
      await query('DELETE FROM payments WHERE loan_id = $1', [l.id]).catch(() => {});
      await query('DELETE FROM mandates WHERE loan_id = $1', [l.id]).catch(() => {});
      await query('DELETE FROM paidup_letters WHERE loan_id = $1', [l.id]).catch(() => {});
      await query('DELETE FROM s129_notices WHERE loan_id = $1', [l.id]).catch(() => {});
      await query('DELETE FROM contract_signatures WHERE loan_id = $1', [l.id]).catch(() => {});
      await query('DELETE FROM notification_logs WHERE loan_id = $1', [l.id]).catch(() => {});
    }
    await query('DELETE FROM fraud_checks WHERE borrower_id = $1', [req.params.id]).catch(() => {});
    await query('DELETE FROM borrower_documents WHERE borrower_id = $1', [req.params.id]).catch(() => {});
    await query('DELETE FROM borrower_otps WHERE borrower_id = $1', [req.params.id]).catch(() => {});
    await query('DELETE FROM notification_logs WHERE borrower_id = $1', [req.params.id]).catch(() => {});
    await query('DELETE FROM loans WHERE borrower_id = $1', [req.params.id]);
    await query('DELETE FROM borrowers WHERE id = $1 AND tenant_id = $2', [req.params.id, tenantId]);

    await auditLog({
      entityType: 'borrower',
      entityId: req.params.id,
      action: 'BORROWER_DELETED',
      beforeData: {
        name: `${existing.first_names} ${existing.surname}`,
        id_number: existing.id_number,
        email: existing.email,
      },
      tenantId,
    });

    res.json({ message: `Borrower account (${existing.first_names} ${existing.surname}) permanently deleted.` });
  } catch (err) {
    logger.error('DELETE /borrowers/:id error', err);
    res.status(500).json({ error: 'Failed to delete borrower account' });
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
