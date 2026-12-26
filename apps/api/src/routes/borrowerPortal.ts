import { Router, Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { queryOne, query } from '../db/client';
import { logger } from '../lib/logger';

const router = Router();

/**
 * GET /api/borrower/portal/dashboard
 * Protected route for borrowers to get their dashboard data
 */
router.get('/dashboard', async (req: AuthRequest, res: Response) => {
  try {
    const user = req.user;
    if (!user || user.role !== 'BORROWER') {
      return res.status(403).json({ error: 'Access denied. Client access only.' });
    }

    const borrowerId = user.id;
    const tenantId = user.tenantId;

    // 1. Fetch borrower profile and bank details
    const borrower = await queryOne<Record<string, any>>(
      `SELECT id, first_names, surname, mobile, email, id_number, date_of_birth,
              bank_name, bank_account_no, bank_branch_code,
              employer_name, monthly_net
       FROM borrowers
       WHERE id = $1 AND tenant_id = $2`,
      [borrowerId, tenantId]
    );

    if (!borrower) {
      return res.status(404).json({ error: 'Borrower profile not found.' });
    }

    // 2. Fetch past applications and loans
    const loans = await query<any>(
      `SELECT id, loan_ref, principal_amount, outstanding_balance, instalment_amount,
              loan_status, open_date, close_date, close_reason, created_at, debicheck_mandate,
              id_document_s3, payslip_s3, bank_statement_s3
       FROM loans
       WHERE borrower_id = $1 AND tenant_id = $2
       ORDER BY created_at DESC`,
      [borrowerId, tenantId]
    );

    // 3. Resolve active status
    let activeLoan = null;
    let coolingOffExpiresAt = null;

    if (loans.length > 0) {
      const latest = loans[0];
      
      if (latest.loan_status === 'DECLINED') {
        // Cooling-off is 30 days from creation of declined loan/application
        const declineDate = new Date(latest.created_at);
        const expiryDate = new Date(declineDate.getTime() + 30 * 24 * 60 * 60 * 1000);
        
        if (expiryDate.getTime() > Date.now()) {
          coolingOffExpiresAt = expiryDate.toISOString();
        }
      } else if (['ACTIVE', 'DISBURSED', 'PENDING', 'APPROVED'].includes(latest.loan_status)) {
        activeLoan = {
          id: latest.id,
          loanRef: latest.loan_ref,
          principalAmount: Number(latest.principal_amount),
          outstandingBalance: Number(latest.outstanding_balance || 0),
          instalmentAmount: Number(latest.instalment_amount || 0),
          status: latest.loan_status,
          openDate: latest.open_date,
          debicheckMandate: latest.debicheck_mandate,
          created_at: latest.created_at,
          payments: [] as any[],
          mandateStatus: 'PENDING',
          paymentMethod: 'DEBICHECK',
          idDocumentS3: latest.id_document_s3,
          payslipS3: latest.payslip_s3,
          bankStatementS3: latest.bank_statement_s3
        };

        // Fetch payments for active loan
        if (['ACTIVE', 'DISBURSED'].includes(latest.loan_status)) {
          const payments = await query<any>(
            `SELECT id, payment_date, amount, status, netcash_ref
             FROM payments
             WHERE loan_id = $1
             ORDER BY payment_date DESC
             LIMIT 10`,
            [latest.id]
          );
          activeLoan.payments = payments.map(p => ({
            id: p.id,
            date: p.payment_date,
            amount: Number(p.amount),
            status: p.status,
            reference: p.netcash_ref
          }));
        }

        // Fetch mandate status
        const mandate = await queryOne<{ status: string; payment_method: string; netcash_ref: string }>(
          `SELECT status, payment_method, netcash_ref FROM mandates WHERE loan_id = $1 ORDER BY created_at DESC LIMIT 1`,
          [latest.id]
        );
        if (mandate) {
          activeLoan.mandateStatus = mandate.status;
          activeLoan.paymentMethod = mandate.payment_method;
          activeLoan.debicheckMandate = mandate.netcash_ref || latest.debicheck_mandate;
        }
      }
    }

    res.json({
      borrower: {
        id: borrower.id,
        firstName: borrower.first_names,
        surname: borrower.surname,
        mobile: borrower.mobile,
        email: borrower.email,
        idNumber: borrower.id_number,
        dateOfBirth: borrower.date_of_birth ? new Date(borrower.date_of_birth).toISOString().split('T')[0] : null,
        employer: borrower.employer_name,
        netIncome: Number(borrower.monthly_net || 0),
        bankDetails: {
          bankName: borrower.bank_name,
          accountNumber: borrower.bank_account_no,
          branchCode: borrower.bank_branch_code
        }
      },
      activeLoan,
      coolingOffExpiresAt,
      history: loans.map(l => ({
        id: l.id,
        reference: l.loan_ref,
        amount: Number(l.principal_amount),
        balance: Number(l.outstanding_balance || 0),
        status: l.loan_status,
        date: l.open_date || l.created_at
      }))
    });
  } catch (err) {
    logger.error('Failed to load borrower portal dashboard data', err);
    res.status(500).json({ error: 'Internal server error loading dashboard' });
  }
});

import multer from 'multer';
import { storage } from '../services/storage';

const docUpload = multer({
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB limit
  },
});

/**
 * POST /api/borrower/portal/upload-doc
 * Upload necessary loan application document (ID, Payslip, Bank Statement)
 */
router.post('/upload-doc', docUpload.single('file'), async (req: AuthRequest, res: Response) => {
  try {
    const user = req.user;
    if (!user || user.role !== 'BORROWER') {
      return res.status(403).json({ error: 'Access denied. Client access only.' });
    }

    const file = req.file;
    const { docType, loanId } = req.body;

    if (!file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    if (!docType || !['id_document', 'payslip', 'bank_statement'].includes(docType)) {
      return res.status(400).json({ error: 'Valid docType (id_document, payslip, or bank_statement) is required' });
    }

    if (!loanId) {
      return res.status(400).json({ error: 'loanId is required' });
    }

    // Verify the loan belongs to the borrower
    const loan = await queryOne<{ id: string }>(
      'SELECT id FROM loans WHERE id = $1 AND borrower_id = $2',
      [loanId, user.id]
    );
    if (!loan) {
      return res.status(404).json({ error: 'Loan application not found.' });
    }

    const fileExt = file.originalname.split('.').pop() || 'pdf';
    const s3Key = `loans/${loanId}/${docType}_${Date.now()}.${fileExt}`;

    // Upload to MinIO/S3 'contracts' bucket
    await storage.putObject('contracts', s3Key, file.buffer, file.size, {
      'Content-Type': file.mimetype,
      'x-tenant-id': user.tenantId || '',
    });

    // Update the loan record with the S3 key
    let updateCol = '';
    if (docType === 'id_document') updateCol = 'id_document_s3';
    else if (docType === 'payslip') updateCol = 'payslip_s3';
    else if (docType === 'bank_statement') updateCol = 'bank_statement_s3';

    await query(
      `UPDATE loans SET ${updateCol} = $1, updated_at = NOW() WHERE id = $2`,
      [s3Key, loanId]
    );

    logger.info(`Successfully uploaded ${docType} for loan ${loanId}`);
    res.json({ message: `${docType} uploaded successfully`, s3Key });
  } catch (err) {
    logger.error('Failed to upload document', err);
    res.status(500).json({ error: 'Internal server error uploading document' });
  }
});

/**
 * POST /api/borrower/portal/update-profile
 * Update borrower's own banking and employment details
 */
router.post('/update-profile', async (req: AuthRequest, res: Response) => {
  try {
    const user = req.user;
    if (!user || user.role !== 'BORROWER') {
      return res.status(403).json({ error: 'Access denied. Client access only.' });
    }

    const { bankName, bankAccountNo, bankBranchCode, employerName, monthlyNet } = req.body;

    await query(
      `UPDATE borrowers
       SET bank_name = $1, bank_account_no = $2, bank_branch_code = $3,
           employer_name = $4, monthly_net = $5, updated_at = NOW()
       WHERE id = $6 AND tenant_id = $7`,
      [bankName, bankAccountNo, bankBranchCode, employerName, monthlyNet ? Number(monthlyNet) : null, user.id, user.tenantId]
    );

    res.json({ message: 'Profile updated successfully' });
  } catch (err) {
    logger.error('Failed to update borrower profile', err);
    res.status(500).json({ error: 'Internal server error updating profile' });
  }
});

export default router;
