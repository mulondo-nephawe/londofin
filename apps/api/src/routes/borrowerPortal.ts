import { Router, Response } from 'express';
import crypto from 'crypto';
import multer from 'multer';
import { AuthRequest } from '../middleware/auth';
import { queryOne, query } from '../db/client';
import { logger } from '../lib/logger';
import { storage } from '../services/storage';
import { auditLog } from '../services/audit';
import {
  issuePaidUpLetter,
  renderPaidUpLetterHtml,
  renderStatementOfAccountHtml,
} from '../services/paidup-and-statements';
import { analyzeBankStatementBuffer } from '../services/statement-analyzer';
import {
  renderPreAgreementAndContractHtml,
  computeEctaContractHash,
} from '../services/contract-signing';
import { sendTransactionalNotification } from '../services/notifications';

const router = Router();

// ─── South African Statutory Constants (NCA S80 / S81 / S101 / Reg 42) ───
const SA_REPO_RATE_PA = 8.5;
const NCA_MAX_UNSECURED_RATE_PA = SA_REPO_RATE_PA + 21.0; // 29.5% p.a.
const NCA_MAX_INITIATION_FEE_INCL_VAT = 1207.5; // R1,050 + 15% VAT
const NCA_MAX_SERVICE_FEE_PM = 69.0; // R60 + 15% VAT
const SA_DOC_VALIDITY_DAYS = 90; // 3-month FICA / NCA document validity
const COOLING_OFF_DAYS = 30; // 1-month anti-fraud cooling-off when approved offer is not taken up

let portalSchemaReady = false;
async function ensurePortalComplianceSchema() {
  if (portalSchemaReady) return;
  await query(`
    ALTER TABLE borrowers
    ADD COLUMN IF NOT EXISTS bank_name VARCHAR(100),
    ADD COLUMN IF NOT EXISTS bank_account_no VARCHAR(50),
    ADD COLUMN IF NOT EXISTS bank_branch_code VARCHAR(20),
    ADD COLUMN IF NOT EXISTS cooling_off_until TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS cooling_off_reason TEXT,
    ADD COLUMN IF NOT EXISTS docs_verified_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS id_doc_s3 TEXT,
    ADD COLUMN IF NOT EXISTS proof_of_residence_s3 TEXT,
    ADD COLUMN IF NOT EXISTS payslip_doc_s3 TEXT,
    ADD COLUMN IF NOT EXISTS bank_stmt_doc_s3 TEXT
  `);
  await query(`
    ALTER TABLE loans
    ADD COLUMN IF NOT EXISTS id_document_s3 TEXT,
    ADD COLUMN IF NOT EXISTS payslip_s3 TEXT,
    ADD COLUMN IF NOT EXISTS bank_statement_s3 TEXT,
    ADD COLUMN IF NOT EXISTS close_reason TEXT,
    ADD COLUMN IF NOT EXISTS debit_day SMALLINT DEFAULT 25
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS borrower_documents (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      borrower_id UUID NOT NULL REFERENCES borrowers(id) ON DELETE CASCADE,
      loan_id UUID,
      doc_type VARCHAR(40) NOT NULL,
      file_name VARCHAR(255) NOT NULL,
      mime_type VARCHAR(120) NOT NULL,
      file_data_base64 TEXT NOT NULL,
      uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await query(`
    ALTER TABLE mandates
    ADD COLUMN IF NOT EXISTS payment_method VARCHAR(40) DEFAULT 'DEBICHECK'
  `).catch(() => {});
  portalSchemaReady = true;
}

/** NCA Reg 23A minimum monthly living expense buffer */
function getMinLivingExpenseBuffer(monthlyNet: number): number {
  if (monthlyNet <= 800) return 0;
  if (monthlyNet <= 6250) return 800 + (monthlyNet - 800) * 0.0675;
  if (monthlyNet <= 25000) return 1541.67 + (monthlyNet - 6250) * 0.09;
  if (monthlyNet <= 50000) return 3375 + (monthlyNet - 25000) * 0.082;
  return 5425 + (monthlyNet - 50000) * 0.0675;
}

/** Compute NCA S101 compliant initiation fee (capped at R1,207.50 incl. VAT and 15% of principal) */
function computeNcaInitiationFee(principal: number): number {
  const base = principal <= 1000 ? 165 : 165 + (principal - 1000) * 0.1;
  const inclVat = Math.round(base * 1.15 * 100) / 100;
  const pctCap = Math.round(principal * 0.15 * 100) / 100;
  return Math.min(NCA_MAX_INITIATION_FEE_INCL_VAT, pctCap, inclVat);
}

/** Compute reducing-balance monthly instalment + full NCA S101 breakdown for a given term */
function buildTermOffer(principal: number, termMonths: number, disposableIncome: number, recklessLendingFlag: boolean) {
  const initiationFee = computeNcaInitiationFee(principal);
  const financedPrincipal = principal + initiationFee;
  const monthlyRate = NCA_MAX_UNSECURED_RATE_PA / 100 / 12;
  const factor = Math.pow(1 + monthlyRate, termMonths);
  const principalAndInterestPm =
    monthlyRate === 0
      ? financedPrincipal / termMonths
      : (financedPrincipal * (monthlyRate * factor)) / (factor - 1);

  const monthlyInstalment = Math.round((principalAndInterestPm + NCA_MAX_SERVICE_FEE_PM) * 100) / 100;
  const totalRepayable = Math.round(monthlyInstalment * termMonths * 100) / 100;
  const totalServiceFees = Math.round(NCA_MAX_SERVICE_FEE_PM * termMonths * 100) / 100;
  const totalInterest = Math.max(0, Math.round((totalRepayable - principal - initiationFee - totalServiceFees) * 100) / 100);
  const passesS81 = !recklessLendingFlag && disposableIncome > 0 && monthlyInstalment <= disposableIncome;
  const affordabilityRatioPct =
    disposableIncome > 0 ? Math.round((monthlyInstalment / disposableIncome) * 1000) / 10 : 999;

  return {
    termMonths,
    principal,
    interestRatePa: NCA_MAX_UNSECURED_RATE_PA,
    rateLabel: `Repo + 21% = ${NCA_MAX_UNSECURED_RATE_PA}% p.a.`,
    initiationFee,
    serviceFeePm: NCA_MAX_SERVICE_FEE_PM,
    totalServiceFees,
    totalInterest,
    monthlyInstalment,
    totalRepayable,
    passesS81,
    affordabilityRatioPct,
  };
}

/** Determine 90-day SA document freshness from borrower record & prior loans */
function evaluateDocumentStatus(borrower: Record<string, any>, loans: any[]) {
  let latestDocLoan = loans.find((l) => l.id_document_s3 || l.payslip_s3 || l.bank_statement_s3) || null;
  const candidates: Date[] = [];
  if (borrower.docs_verified_at) candidates.push(new Date(borrower.docs_verified_at));
  if (borrower.bank_stmt_at) candidates.push(new Date(borrower.bank_stmt_at));
  if (borrower.dha_verified_at) candidates.push(new Date(borrower.dha_verified_at));
  if (latestDocLoan?.updated_at) candidates.push(new Date(latestDocLoan.updated_at));
  else if (latestDocLoan?.created_at) candidates.push(new Date(latestDocLoan.created_at));

  const latestDate = candidates.length > 0 ? new Date(Math.max(...candidates.map((d) => d.getTime()))) : null;
  const hasDocsOnFile = Boolean(
    borrower.docs_verified_at ||
      borrower.dha_verified ||
      (latestDocLoan && (latestDocLoan.id_document_s3 || latestDocLoan.payslip_s3 || latestDocLoan.bank_statement_s3))
  );

  if (!hasDocsOnFile || !latestDate) {
    return {
      documentsValid: false,
      requiresFreshDocs: true,
      lastVerifiedAt: null,
      daysSinceUpload: null,
      daysRemaining: 0,
      reusableDocs: {
        idDocumentS3: latestDocLoan?.id_document_s3 || null,
        payslipS3: latestDocLoan?.payslip_s3 || null,
        bankStatementS3: latestDocLoan?.bank_statement_s3 || null,
      },
    };
  }

  const daysSinceUpload = Math.floor((Date.now() - latestDate.getTime()) / (1000 * 60 * 60 * 24));
  const documentsValid = daysSinceUpload <= SA_DOC_VALIDITY_DAYS;
  const daysRemaining = Math.max(0, SA_DOC_VALIDITY_DAYS - daysSinceUpload);

  return {
    documentsValid,
    requiresFreshDocs: !documentsValid,
    lastVerifiedAt: latestDate.toISOString(),
    daysSinceUpload,
    daysRemaining,
    reusableDocs: {
      idDocumentS3: latestDocLoan?.id_document_s3 || null,
      payslipS3: latestDocLoan?.payslip_s3 || null,
      bankStatementS3: latestDocLoan?.bank_statement_s3 || null,
    },
  };
}

/** Determine active 30-day anti-fraud cooling-off status */
function evaluateCoolingOff(borrower: Record<string, any>, loans: any[]) {
  const now = Date.now();
  if (borrower.cooling_off_until) {
    const until = new Date(borrower.cooling_off_until);
    if (until.getTime() > now) {
      return {
        isLocked: true,
        expiresAt: until.toISOString(),
        reason:
          borrower.cooling_off_reason ||
          'Approved credit offer was not taken up. A 30-day anti-fraud cooling-off period applies.',
      };
    }
  }

  if (loans.length > 0) {
    const latest = loans[0];
    if (latest.loan_status === 'DECLINED' || latest.close_reason === 'NT' || latest.close_reason === 'NOT_TAKEN_UP_BY_CLIENT') {
      const refDate = new Date(latest.updated_at || latest.created_at);
      const expiry = new Date(refDate.getTime() + COOLING_OFF_DAYS * 24 * 60 * 60 * 1000);
      if (expiry.getTime() > now) {
        return {
          isLocked: true,
          expiresAt: expiry.toISOString(),
          reason:
            latest.close_reason === 'NT' || latest.close_reason === 'NOT_TAKEN_UP_BY_CLIENT'
              ? 'An approved credit offer was not taken up, triggering a 30-day anti-fraud cooling-off period.'
              : 'A recent application was declined. A 30-day statutory cooling-off period applies.',
        };
      }
    }
  }

  return { isLocked: false, expiresAt: null, reason: null };
}

/**
 * GET /api/borrower/portal/dashboard (and /api/borrower/dashboard)
 * Protected route for borrowers to get their dashboard, 90-day doc freshness, and cooling-off status
 */
router.get('/dashboard', async (req: AuthRequest, res: Response) => {
  try {
    await ensurePortalComplianceSchema();
    const user = req.user;
    if (!user || user.role !== 'BORROWER') {
      return res.status(403).json({ error: 'Access denied. Client access only.' });
    }

    const borrowerId = user.id;
    const tenantId = user.tenantId;

    const borrower = await queryOne<Record<string, any>>(
      `SELECT id, first_names, surname, mobile, email, id_number, date_of_birth,
              bank_name, bank_account_no, bank_branch_code,
              employer_name, employment_type, monthly_net, monthly_gross, monthly_expenses, existing_debt_pm,
              dc_status, dha_verified, dha_verified_at, bank_stmt_at, docs_verified_at,
              id_doc_s3, proof_of_residence_s3, payslip_doc_s3, bank_stmt_doc_s3,
              cooling_off_until, cooling_off_reason
       FROM borrowers
       WHERE id = $1 AND tenant_id = $2`,
      [borrowerId, tenantId]
    );

    if (!borrower) {
      return res.status(404).json({ error: 'Borrower profile not found.' });
    }

    const loans = await query<any>(
      `SELECT id, loan_ref, principal_amount, outstanding_balance, instalment_amount, term_months,
              loan_status, open_date, close_date, close_reason, created_at, updated_at, debicheck_mandate,
              contract_hash, contract_signed_at,
              id_document_s3, payslip_s3, bank_statement_s3
       FROM loans
       WHERE borrower_id = $1
       ORDER BY created_at DESC`,
      [borrowerId]
    );

    const docStatus = evaluateDocumentStatus(borrower, loans);
    const coolingOff = evaluateCoolingOff(borrower, loans);

    let activeLoan = null;
    if (loans.length > 0) {
      const latest = loans[0];
      if (['ACTIVE', 'DISBURSED', 'PENDING', 'APPROVED'].includes(latest.loan_status)) {
        activeLoan = {
          id: latest.id,
          loanRef: latest.loan_ref,
          principalAmount: Number(latest.principal_amount),
          outstandingBalance: Number(latest.outstanding_balance || 0),
          instalmentAmount: Number(latest.instalment_amount || 0),
          termMonths: Number(latest.term_months || 3),
          status: latest.loan_status,
          openDate: latest.open_date,
          debicheckMandate: latest.debicheck_mandate,
          contractHash: latest.contract_hash || null,
          contractSignedAt: latest.contract_signed_at || null,
          created_at: latest.created_at,
          payments: [] as any[],
          mandateStatus: null as string | null,
          mandateType: null as string | null,
          mandateBankName: null as string | null,
          debitDay: Number(latest.debit_day || 25),
          paymentMethod: 'DEBICHECK',
          idDocumentS3: latest.id_document_s3,
          payslipS3: latest.payslip_s3,
          bankStatementS3: latest.bank_statement_s3,
        };

        if (['ACTIVE', 'DISBURSED'].includes(latest.loan_status)) {
          const payments = await query<any>(
            `SELECT id, payment_date, amount, status, netcash_ref
             FROM payments
             WHERE loan_id = $1
             ORDER BY payment_date DESC
             LIMIT 10`,
            [latest.id]
          );
          activeLoan.payments = payments.map((p) => ({
            id: p.id,
            date: p.payment_date,
            amount: Number(p.amount),
            status: p.status,
            reference: p.netcash_ref,
          }));
        }

        const mandate = await queryOne<{
          status: string;
          payment_method?: string;
          netcash_ref?: string;
          mandate_type?: string;
          bank_name?: string;
          debit_day?: number;
        }>(
          `SELECT status, payment_method, netcash_ref, mandate_type, bank_name, debit_day
           FROM mandates WHERE loan_id = $1 ORDER BY created_at DESC LIMIT 1`,
          [latest.id]
        ).catch(() => null);
        if (mandate) {
          activeLoan.mandateStatus = mandate.status;
          activeLoan.paymentMethod = mandate.payment_method || 'DEBICHECK';
          activeLoan.debicheckMandate = mandate.netcash_ref || latest.debicheck_mandate;
          activeLoan.mandateType = mandate.mandate_type || 'TT1_INSTANT';
          activeLoan.mandateBankName = mandate.bank_name || null;
          activeLoan.debitDay = mandate.debit_day || latest.debit_day || 25;
        }
      }
    }

    const paidCountsRows = await query<{ loan_id: string; cnt: string }>(
      `SELECT loan_id, COUNT(*) AS cnt FROM payments
       WHERE loan_id = ANY($1::uuid[]) AND status = 'COLLECTED'
       GROUP BY loan_id`,
      [loans.map((l) => l.id)]
    ).catch(() => []);
    const paidCountByLoan = new Map<string, number>();
    for (const row of paidCountsRows) {
      paidCountByLoan.set(row.loan_id, Number(row.cnt || 0));
    }

    // Only return Paid-Up Letters for genuinely settled/paid-up loans (NEVER withdrawn/unserviced loans)
    const paidUpLetters = await query<any>(
      `SELECT pl.id, pl.loan_id, pl.final_receipt, pl.generated_at, l.loan_ref, l.principal_amount
       FROM paidup_letters pl
       JOIN loans l ON l.id = pl.loan_id
       WHERE pl.borrower_id = $1
         AND l.loan_status = 'CLOSED'
         AND l.close_reason = 'PU'
         AND COALESCE(l.outstanding_balance, 0) <= 0
       ORDER BY pl.generated_at DESC`,
      [borrowerId]
    ).catch(() => []);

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
        employmentType: borrower.employment_type || 'Employed',
        netIncome: Number(borrower.monthly_net || 0),
        monthlyExpenses: Number(borrower.monthly_expenses || 0),
        existingDebtPm: Number(borrower.existing_debt_pm || 0),
        debtReview: borrower.dc_status && borrower.dc_status !== 'NONE',
        bankDetails: {
          bankName: borrower.bank_name,
          accountNumber: borrower.bank_account_no,
          branchCode: borrower.bank_branch_code,
        },
        documents: {
          idDocument: borrower.id_doc_s3 || docStatus.reusableDocs.idDocumentS3 || null,
          proofOfResidence: borrower.proof_of_residence_s3 || null,
          payslip: borrower.payslip_doc_s3 || docStatus.reusableDocs.payslipS3 || null,
          bankStatement: borrower.bank_stmt_doc_s3 || docStatus.reusableDocs.bankStatementS3 || null,
        },
      },
      documentStatus: docStatus,
      coolingOff,
      coolingOffExpiresAt: coolingOff.expiresAt,
      activeLoan,
      paidUpLetters: paidUpLetters.map((p) => ({
        id: p.id,
        loanId: p.loan_id,
        loanRef: p.loan_ref,
        finalReceipt: p.final_receipt,
        principalAmount: Number(p.principal_amount || 0),
        generatedAt: p.generated_at,
      })),
      history: loans.map((l) => {
        const st = String(l.loan_status || '').toUpperCase();
        const closeReason = String(l.close_reason || '').toUpperCase();
        const isWithdrawnOrDeclined = st === 'DECLINED' || (st === 'CLOSED' && closeReason === 'WD');
        const isDisbursedFacility = ['ACTIVE', 'ARREARS'].includes(st) || (st === 'CLOSED' && closeReason === 'PU');
        const disbursedRefDate = l.disbursed_at || l.open_date || l.created_at;
        const daysSinceDisbursed = disbursedRefDate
          ? Math.floor((Date.now() - new Date(disbursedRefDate).getTime()) / (1000 * 60 * 60 * 24))
          : 0;
        const collectedPayments = paidCountByLoan.get(l.id) || 0;
        const canDownloadStatement =
          isDisbursedFacility && !isWithdrawnOrDeclined && (collectedPayments > 0 || daysSinceDisbursed >= 30);
        const canDownloadPaidUp =
          st === 'CLOSED' && closeReason === 'PU' && Number(l.outstanding_balance || 0) <= 0;

        return {
          id: l.id,
          reference: l.loan_ref,
          amount: Number(l.principal_amount),
          balance: Number(l.outstanding_balance || 0),
          status: l.loan_status,
          closeReason: l.close_reason || null,
          date: l.open_date || l.created_at,
          collectedPayments,
          canDownloadStatement,
          canDownloadPaidUp,
          statementRuleReason: isWithdrawnOrDeclined
            ? st === 'DECLINED'
              ? 'Declined'
              : 'Withdrawn'
            : !isDisbursedFacility
            ? 'Pending disbursement'
            : !canDownloadStatement
            ? 'Available after 1st payment or 30 days'
            : null,
        };
      }),
    });
  } catch (err) {
    logger.error('Failed to load borrower portal dashboard data', err);
    res.status(500).json({ error: 'Internal server error loading dashboard' });
  }
});

/**
 * POST /api/borrower/portal/quote
 * Runs automatic NCA S81 affordability + NCA S80 reckless lending check and returns
 * Capfin-style 3, 6, and 12-month credit offers under NCA S101 caps (Repo + 21% = 29.5% p.a., R1,207.50 max initiation).
 */
router.post('/quote', async (req: AuthRequest, res: Response) => {
  try {
    await ensurePortalComplianceSchema();
    const user = req.user;
    if (!user || user.role !== 'BORROWER') {
      return res.status(403).json({ error: 'Access denied. Client access only.' });
    }

    const borrower = await queryOne<Record<string, any>>(
      `SELECT * FROM borrowers WHERE id = $1 AND tenant_id = $2`,
      [user.id, user.tenantId]
    );
    if (!borrower) return res.status(404).json({ error: 'Borrower profile not found.' });

    const loans = await query<any>(
      `SELECT id, loan_status, close_reason, created_at, updated_at, id_document_s3, payslip_s3, bank_statement_s3
       FROM loans WHERE borrower_id = $1 AND tenant_id = $2 ORDER BY created_at DESC`,
      [user.id, user.tenantId]
    );

    const coolingOff = evaluateCoolingOff(borrower, loans);
    const docStatus = evaluateDocumentStatus(borrower, loans);

    const principal = Math.max(500, Math.min(50000, Number(req.body.principal) || 3000));
    const monthlyNet = Number(req.body.monthlyNet ?? borrower.monthly_net ?? 0);
    const declaredExpenses = Number(req.body.monthlyExpenses ?? borrower.monthly_expenses ?? 0);
    const existingDebtPm = Number(req.body.existingDebtPm ?? borrower.existing_debt_pm ?? 0);
    const debtReview = Boolean(req.body.debtReview) || (borrower.dc_status && borrower.dc_status !== 'NONE');

    const minBuffer = Math.round(getMinLivingExpenseBuffer(monthlyNet) * 100) / 100;
    const effectiveExpenses = Math.max(declaredExpenses, minBuffer);
    const disposableIncome = Math.max(0, Math.round((monthlyNet - effectiveExpenses - existingDebtPm) * 100) / 100);
    const recklessLendingFlag = debtReview || disposableIncome <= 0;

    const offers = [3, 6, 12].map((term) => buildTermOffer(principal, term, disposableIncome, recklessLendingFlag));

    res.json({
      principal,
      affordability: {
        monthlyNet,
        declaredExpenses,
        ncaMinExpenseBuffer: minBuffer,
        effectiveExpenses,
        existingDebtPm,
        disposableIncome,
        recklessLendingFlag,
        recklessReason: debtReview
          ? 'NCA S80: Applicant is under active Debt Review and cannot be granted new credit.'
          : disposableIncome <= 0
          ? 'NCA S81: Insufficient disposable income after living expenses and existing debt obligations.'
          : null,
      },
      statutoryCaps: {
        maxRatePa: NCA_MAX_UNSECURED_RATE_PA,
        rateFormula: 'Repo (8.5%) + 21% = 29.5% p.a.',
        maxInitiationFeeInclVat: NCA_MAX_INITIATION_FEE_INCL_VAT,
        maxServiceFeePm: NCA_MAX_SERVICE_FEE_PM,
      },
      offers,
      documentStatus: docStatus,
      coolingOff,
    });
  } catch (err) {
    logger.error('Failed to generate NCA S81 quote', err);
    res.status(500).json({ error: 'Failed to run NCA affordability quote' });
  }
});

/**
 * POST /api/borrower/portal/apply
 * Seamless logged-in loan application: enforces 30-day anti-fraud cooling-off,
 * runs automatic NCA S81/S80 checks, and automatically reuses verified documents if < 90 days old.
 */
router.post('/apply', async (req: AuthRequest, res: Response) => {
  try {
    await ensurePortalComplianceSchema();
    const user = req.user;
    if (!user || user.role !== 'BORROWER') {
      return res.status(403).json({ error: 'Access denied. Client access only.' });
    }

    const borrower = await queryOne<Record<string, any>>(
      `SELECT * FROM borrowers WHERE id = $1 AND tenant_id = $2`,
      [user.id, user.tenantId]
    );
    if (!borrower) return res.status(404).json({ error: 'Borrower profile not found.' });

    const loans = await query<any>(
      `SELECT id, loan_status, close_reason, created_at, updated_at, id_document_s3, payslip_s3, bank_statement_s3
       FROM loans WHERE borrower_id = $1 AND tenant_id = $2 ORDER BY created_at DESC`,
      [user.id, user.tenantId]
    );

    // 1. Enforce 30-day anti-fraud cooling-off lock
    const coolingOff = evaluateCoolingOff(borrower, loans);
    if (coolingOff.isLocked) {
      return res.status(403).json({
        error: coolingOff.reason,
        coolingOffExpiresAt: coolingOff.expiresAt,
      });
    }

    // 1b. Block duplicate in-progress applications (PENDING or APPROVED)
    const inProgressLoan = loans.find((l) => ['PENDING', 'APPROVED'].includes(String(l.loan_status)));
    if (inProgressLoan) {
      return res.status(409).json({
        error: `You already have an application in progress. Please view or withdraw it in My Account before applying again.`,
        existingLoanId: inProgressLoan.id,
      });
    }

    // 1c. 30-minute duplicate submission guard (prevents rapid repeat submissions)
    const recentLoan = loans.find((l) => {
      if (['CLOSED', 'DECLINED'].includes(String(l.loan_status))) return false;
      const ageMs = Date.now() - new Date(l.created_at).getTime();
      return ageMs >= 0 && ageMs < 30 * 60 * 1000;
    });
    if (recentLoan) {
      const minsLeft = Math.max(
        1,
        Math.ceil((30 * 60 * 1000 - (Date.now() - new Date(recentLoan.created_at).getTime())) / 60000)
      );
      return res.status(409).json({
        error: `Duplicate submission blocked: an application was already submitted within the last 30 minutes. Please wait ${minsLeft} minute(s) or manage your application in My Account.`,
        existingLoanId: recentLoan.id,
      });
    }

    const {
      principal: rawPrincipal,
      termMonths: rawTerm,
      monthlyNet: rawNet,
      monthlyExpenses: rawExp,
      existingDebtPm: rawDebt,
      employerName,
      employmentType,
      debtReview,
      debitDay = 25,
    } = req.body;

    const principal = Number(rawPrincipal);
    const termMonths = Number(rawTerm);
    if (!principal || principal < 500 || ![3, 6, 12].includes(termMonths)) {
      return res.status(400).json({ error: 'Select a valid loan amount (min R500) and term (3, 6, or 12 months).' });
    }

    // Existing customers with verified income on file use their DB-verified budget (only admin or fresh bank statement can change it)
    const hasVerifiedIncome = Number(borrower.monthly_net || 0) > 0;
    const monthlyNet = hasVerifiedIncome ? Number(borrower.monthly_net) : Number(rawNet || 0);
    const monthlyExpenses = hasVerifiedIncome ? Number(borrower.monthly_expenses || 0) : Number(rawExp || 0);
    const existingDebtPm = hasVerifiedIncome ? Number(borrower.existing_debt_pm || 0) : Number(rawDebt || 0);
    const isDebtReview = Boolean(debtReview) || (borrower.dc_status && borrower.dc_status !== 'NONE');

    // 2. Run NCA S81 affordability & NCA S80 reckless lending check
    const minBuffer = getMinLivingExpenseBuffer(monthlyNet);
    const disposableIncome = Math.max(0, monthlyNet - Math.max(monthlyExpenses, minBuffer) - existingDebtPm);
    const offer = buildTermOffer(principal, termMonths, disposableIncome, isDebtReview);

    if (isDebtReview) {
      return res.status(400).json({ error: 'NCA S80 Reckless Lending Block: Consumers under Debt Review cannot be granted new credit.' });
    }
    if (!offer.passesS81) {
      return res.status(400).json({
        error: `NCA S81 Affordability Block: The ${termMonths}-month instalment (R${offer.monthlyInstalment.toFixed(2)}) exceeds your verified disposable income (R${disposableIncome.toFixed(2)}). Please choose a longer term or lower amount.`,
      });
    }

    // 3. Persist updated income / employment profile on borrower
    await query(
      `UPDATE borrowers
       SET monthly_net = $1,
           monthly_gross = $2,
           monthly_expenses = $3,
           existing_debt_pm = $4,
           employer_name = COALESCE($5, employer_name),
           employment_type = COALESCE($6, employment_type),
           updated_at = NOW()
       WHERE id = $7 AND tenant_id = $8`,
      [
        monthlyNet,
        Math.round(monthlyNet * 1.25 * 100) / 100,
        monthlyExpenses,
        existingDebtPm,
        employerName || null,
        employmentType || null,
        user.id,
        user.tenantId,
      ]
    );

    // 4. Carry forward verified documents automatically if within 90 days (SA 3-month rule)
    const docStatus = evaluateDocumentStatus(borrower, loans);
    const loanRef = `LN-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;

    const [createdLoan] = await query<{ id: string; loan_ref: string }>(
      `INSERT INTO loans (
         loan_ref, borrower_id, tenant_id, principal_amount, interest_rate_pa,
         initiation_fee, service_fee_pm, term_months, open_date, instalment_amount,
         outstanding_balance, loan_status, debit_day, affordability_ok, reckless_check,
         id_document_s3, payslip_s3, bank_statement_s3
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,CURRENT_DATE,$9,$10,'PENDING',$11,TRUE,TRUE,$12,$13,$14)
       RETURNING id, loan_ref`,
      [
        loanRef,
        user.id,
        user.tenantId,
        principal,
        offer.interestRatePa,
        offer.initiationFee,
        offer.serviceFeePm,
        termMonths,
        offer.monthlyInstalment,
        offer.totalRepayable,
        Number(debitDay) || 25,
        docStatus.documentsValid ? docStatus.reusableDocs.idDocumentS3 : null,
        docStatus.documentsValid ? docStatus.reusableDocs.payslipS3 : null,
        docStatus.documentsValid ? docStatus.reusableDocs.bankStatementS3 : null,
      ]
    );

    await auditLog({
      entityType: 'loan',
      entityId: createdLoan.id,
      action: 'SEAMLESS_BORROWER_APPLICATION',
      afterData: {
        loanRef: createdLoan.loan_ref,
        principal,
        termMonths,
        monthlyInstalment: offer.monthlyInstalment,
        documentsReused: docStatus.documentsValid,
      },
    });

    res.status(201).json({
      loanId: createdLoan.id,
      loanRef: createdLoan.loan_ref,
      status: 'PENDING',
      documentsReused: docStatus.documentsValid,
      requiresFreshDocs: docStatus.requiresFreshDocs,
      offer,
      message: `Loan application ${createdLoan.loan_ref} submitted successfully and queued for verification.`,
    });
  } catch (err) {
    logger.error('Failed seamless borrower application', err);
    res.status(500).json({ error: 'Internal server error submitting loan application' });
  }
});

/**
 * POST /api/borrower/portal/loans/:id/withdraw
 * Allows a client to opt out / withdraw / remove their own PENDING loan application
 * before admin approval (no 30-day cooling-off penalty since it was not yet approved).
 */
router.post('/loans/:id/withdraw', async (req: AuthRequest, res: Response) => {
  try {
    await ensurePortalComplianceSchema();
    const user = req.user;
    if (!user || user.role !== 'BORROWER') {
      return res.status(403).json({ error: 'Access denied. Client access only.' });
    }

    const loan = await queryOne<any>(
      'SELECT id, loan_ref, loan_status, principal_amount FROM loans WHERE id = $1 AND borrower_id = $2 AND tenant_id = $3',
      [req.params.id, user.id, user.tenantId]
    );
    if (!loan) return res.status(404).json({ error: 'Loan application not found.' });

    if (loan.loan_status !== 'PENDING') {
      return res.status(400).json({
        error:
          loan.loan_status === 'APPROVED'
            ? 'This application is already approved. Use Decline Approved Offer if you no longer wish to proceed.'
            : `Applications with status ${loan.loan_status} cannot be withdrawn.`,
      });
    }

    await query(
      `UPDATE loans
       SET loan_status = 'CLOSED',
           close_reason = 'WD',
           close_date = CURRENT_DATE,
           updated_at = NOW()
       WHERE id = $1`,
      [loan.id]
    );

    await auditLog({
      entityType: 'loan',
      entityId: loan.id,
      action: 'BORROWER_WITHDREW_APPLICATION',
      afterData: { loanRef: loan.loan_ref, principalAmount: Number(loan.principal_amount) },
    });

    res.json({
      message: `Loan ${loan.loan_ref} has been cancelled and withdrawn.`,
      loanRef: loan.loan_ref,
      status: 'CLOSED',
    });
  } catch (err) {
    logger.error('Failed to withdraw borrower application', err);
    res.status(500).json({ error: 'Could not withdraw application. Please try again.' });
  }
});

/**
 * POST /api/borrower/portal/loans/:id/decline-offer
 * If a borrower declines/abandons an APPROVED credit offer without taking disbursement,
 * apply a mandatory 30-day anti-fraud cooling-off period and log a HIGH-risk fraud alert.
 */
router.post('/loans/:id/decline-offer', async (req: AuthRequest, res: Response) => {
  try {
    await ensurePortalComplianceSchema();
    const user = req.user;
    if (!user || user.role !== 'BORROWER') {
      return res.status(403).json({ error: 'Access denied. Client access only.' });
    }

    const loan = await queryOne<any>(
      'SELECT id, loan_ref, loan_status, principal_amount FROM loans WHERE id = $1 AND borrower_id = $2 AND tenant_id = $3',
      [req.params.id, user.id, user.tenantId]
    );
    if (!loan) return res.status(404).json({ error: 'Loan offer not found.' });

    const wasApproved = loan.loan_status === 'APPROVED';
    await query(
      `UPDATE loans SET loan_status = 'DECLINED', close_reason = 'NT', close_date = CURRENT_DATE, updated_at = NOW() WHERE id = $1`,
      [loan.id]
    );

    let coolingOffUntil: string | null = null;
    if (wasApproved) {
      const unlockDate = new Date(Date.now() + COOLING_OFF_DAYS * 24 * 60 * 60 * 1000);
      coolingOffUntil = unlockDate.toISOString();
      const reason = `Approved credit offer (${loan.loan_ref}) was not taken up after affordability approval — 30-day anti-fraud cooling-off period applied.`;

      await query(
        `UPDATE borrowers SET cooling_off_until = $1, cooling_off_reason = $2, updated_at = NOW() WHERE id = $3`,
        [coolingOffUntil, reason, user.id]
      );

      // Log HIGH-risk fraud flag for Tenant Admin review
      await query(
        `INSERT INTO fraud_checks (borrower_id, loan_id, check_type, result, score, details)
         VALUES ($1, $2, 'ABANDONED_APPROVED_OFFER', 'FAIL', 85, $3)`,
        [
          user.id,
          loan.id,
          JSON.stringify({
            loanRef: loan.loan_ref,
            principalAmount: Number(loan.principal_amount),
            reason,
            coolingOffUntil,
          }),
        ]
      ).catch((e) => logger.warn('Could not insert fraud_checks row', e));

      await auditLog({
        entityType: 'borrower',
        entityId: user.id,
        action: 'ANTI_FRAUD_COOLING_OFF_APPLIED',
        afterData: { loanId: loan.id, loanRef: loan.loan_ref, coolingOffUntil },
      });
    }

    res.json({
      message: wasApproved
        ? 'Approved offer cancelled. A 30-day anti-fraud cooling-off period has been applied.'
        : 'Application cancelled.',
      coolingOffUntil,
    });
  } catch (err) {
    logger.error('Failed to decline borrower offer', err);
    res.status(500).json({ error: 'Internal server error cancelling offer' });
  }
});

const docUpload = multer({
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB limit
  },
});

/**
 * POST /api/borrower/portal/upload-doc
 * Upload necessary loan application document (ID, Payslip, Bank Statement) and refresh 90-day validity stamp
 */
router.post('/upload-doc', docUpload.single('file'), async (req: AuthRequest, res: Response) => {
  try {
    await ensurePortalComplianceSchema();
    const user = req.user;
    if (!user || user.role !== 'BORROWER') {
      return res.status(403).json({ error: 'Access denied. Client access only.' });
    }

    const file = req.file;
    const { docType, loanId } = req.body;

    if (!file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    if (!docType || !['id_document', 'proof_of_residence', 'payslip', 'bank_statement'].includes(docType)) {
      return res.status(400).json({
        error: 'Valid docType (id_document, proof_of_residence, payslip, or bank_statement) is required',
      });
    }

    let validLoanId: string | null = null;
    if (loanId) {
      const loan = await queryOne<{ id: string }>(
        'SELECT id FROM loans WHERE id = $1 AND borrower_id = $2',
        [loanId, user.id]
      );
      if (loan) validLoanId = loan.id;
    }

    const fileExt = file.originalname.split('.').pop() || 'pdf';
    const s3Key = validLoanId
      ? `loans/${validLoanId}/${docType}_${Date.now()}.${fileExt}`
      : `borrowers/${user.id}/${docType}_${Date.now()}.${fileExt}`;

    // Store in S3/MinIO only when a non-localhost S3 endpoint is configured (avoids 3s ECONNREFUSED delay on Vercel)
    const s3Endpoint = process.env.S3_ENDPOINT || process.env.MINIO_ENDPOINT || '';
    const hasRemoteS3 = Boolean(s3Endpoint && !s3Endpoint.includes('127.0.0.1') && !s3Endpoint.includes('localhost'));
    if (hasRemoteS3) {
      try {
        await storage.putObject('contracts', s3Key, file.buffer, file.size, {
          'Content-Type': file.mimetype,
          'x-tenant-id': user.tenantId || '',
        });
      } catch (storageErr) {
        logger.warn('Storage bucket unavailable; recording document reference metadata', storageErr);
      }
    }

    // Always persist the actual file bytes in Postgres so Admin can view/download on serverless Vercel
    await query(
      `INSERT INTO borrower_documents (borrower_id, loan_id, doc_type, file_name, mime_type, file_data_base64)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        user.id,
        validLoanId,
        docType,
        file.originalname || `${docType}.${fileExt}`,
        file.mimetype || 'application/octet-stream',
        file.buffer.toString('base64'),
      ]
    );

    // Always save on the borrower profile (so documents persist across loans for 90 days)
    const borrowerDocCol =
      docType === 'id_document'
        ? 'id_doc_s3'
        : docType === 'proof_of_residence'
        ? 'proof_of_residence_s3'
        : docType === 'payslip'
        ? 'payslip_doc_s3'
        : 'bank_stmt_doc_s3';

    await query(
      `UPDATE borrowers SET ${borrowerDocCol} = $1, docs_verified_at = NOW(), updated_at = NOW() WHERE id = $2`,
      [s3Key, user.id]
    );

    // Also link onto the loan record if loanId was provided
    if (validLoanId && ['id_document', 'payslip', 'bank_statement'].includes(docType)) {
      const loanCol =
        docType === 'id_document'
          ? 'id_document_s3'
          : docType === 'payslip'
          ? 'payslip_s3'
          : 'bank_statement_s3';
      await query(`UPDATE loans SET ${loanCol} = $1, updated_at = NOW() WHERE id = $2`, [s3Key, validLoanId]);
    }

    // Automatically run Bank Statement / Payslip Gambling & Affordability Merit Scoring
    let statementAnalysis = null;
    if (docType === 'bank_statement' || docType === 'payslip') {
      const bRow = await queryOne<{ monthly_net: string }>(
        'SELECT monthly_net FROM borrowers WHERE id = $1',
        [user.id]
      );
      statementAnalysis = analyzeBankStatementBuffer(file.buffer, {
        mimeType: file.mimetype,
        fileName: file.originalname,
        declaredMonthlyNet: Number(bRow?.monthly_net || 0),
      });

      await query(
        `UPDATE borrowers
         SET bank_stmt_at = NOW(),
             bank_stmt_raw = $1::jsonb,
             bank_stmt_source = 'PDF_UPLOAD',
             updated_at = NOW()
         WHERE id = $2`,
        [JSON.stringify(statementAnalysis), user.id]
      );

      if (statementAnalysis.flags.length > 0 && validLoanId) {
        await query(
          `INSERT INTO fraud_checks (borrower_id, loan_id, check_type, result, score, details)
           VALUES ($1, $2, 'STATEMENT_BEHAVIOURAL_RISK', $3, $4, $5)`,
          [
            user.id,
            validLoanId,
            statementAnalysis.meritScore < 60 ? 'FAIL' : 'WARN',
            100 - statementAnalysis.meritScore,
            JSON.stringify(statementAnalysis),
          ]
        ).catch((e) => logger.warn('fraud_checks statement insert skipped', e));
      }
    }

    logger.info(`Successfully uploaded ${docType} for borrower ${user.id}`);
    res.json({ message: `${docType} uploaded successfully`, s3Key, statementAnalysis });
  } catch (err) {
    logger.error('Failed to upload document', err);
    res.status(500).json({ error: 'Internal server error uploading document' });
  }
});

/**
 * POST /api/borrower/portal/upload-doc-chunk
 * Chunked upload endpoint for large bank statements / PDFs (> 3 MB) to bypass
 * Vercel's 4.5 MB serverless request body limit cleanly up to 15 MB.
 */
router.post('/upload-doc-chunk', async (req: AuthRequest, res: Response) => {
  try {
    await ensurePortalComplianceSchema();
    const user = req.user;
    if (!user || user.role !== 'BORROWER') {
      return res.status(403).json({ error: 'Access denied. Client access only.' });
    }

    const { uploadId, chunkIndex, totalChunks, chunkBase64, docType, loanId, fileName, mimeType } = req.body || {};
    if (!uploadId || typeof chunkIndex !== 'number' || typeof totalChunks !== 'number' || !chunkBase64) {
      return res.status(400).json({ error: 'Invalid chunk upload payload.' });
    }
    if (!docType || !['id_document', 'proof_of_residence', 'payslip', 'bank_statement'].includes(docType)) {
      return res.status(400).json({ error: 'Valid document type is required.' });
    }
    if (totalChunks < 1 || totalChunks > 12) {
      return res.status(400).json({ error: 'File exceeds maximum 15 MB limit. Please compress or split the PDF.' });
    }

    await query(`
      CREATE TABLE IF NOT EXISTS borrower_document_chunks (
        upload_id VARCHAR(120) NOT NULL,
        borrower_id UUID NOT NULL,
        chunk_index INT NOT NULL,
        chunk_data TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (upload_id, chunk_index)
      )
    `);

    await query(
      `INSERT INTO borrower_document_chunks (upload_id, borrower_id, chunk_index, chunk_data)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (upload_id, chunk_index) DO UPDATE SET chunk_data = EXCLUDED.chunk_data`,
      [String(uploadId), user.id, chunkIndex, String(chunkBase64)]
    );

    if (chunkIndex < totalChunks - 1) {
      return res.json({ status: 'PARTIAL', receivedChunk: chunkIndex, totalChunks });
    }

    // Reassemble all chunks in order
    const rows = await query<{ chunk_data: string }>(
      `SELECT chunk_data FROM borrower_document_chunks
       WHERE upload_id = $1 AND borrower_id = $2
       ORDER BY chunk_index ASC`,
      [String(uploadId), user.id]
    );
    if (rows.length !== totalChunks) {
      return res.status(400).json({ error: `Incomplete upload: received ${rows.length} of ${totalChunks} parts. Please retry.` });
    }

    const buffers = rows.map((r) => Buffer.from(r.chunk_data, 'base64'));
    const fullBuffer = Buffer.concat(buffers);
    const fullBase64 = fullBuffer.toString('base64');

    // Clean up temporary chunks immediately
    await query('DELETE FROM borrower_document_chunks WHERE upload_id = $1 AND borrower_id = $2', [
      String(uploadId),
      user.id,
    ]).catch(() => {});

    let validLoanId: string | null = null;
    if (loanId) {
      const loan = await queryOne<{ id: string }>(
        'SELECT id FROM loans WHERE id = $1 AND borrower_id = $2',
        [loanId, user.id]
      );
      if (loan) validLoanId = loan.id;
    }

    const cleanName = String(fileName || `${docType}.pdf`);
    const fileExt = cleanName.split('.').pop() || 'pdf';
    const s3Key = validLoanId
      ? `loans/${validLoanId}/${docType}_${Date.now()}.${fileExt}`
      : `borrowers/${user.id}/${docType}_${Date.now()}.${fileExt}`;

    await query(
      `INSERT INTO borrower_documents (borrower_id, loan_id, doc_type, file_name, mime_type, file_data_base64)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [user.id, validLoanId, docType, cleanName, mimeType || 'application/pdf', fullBase64]
    );

    const borrowerDocCol =
      docType === 'id_document'
        ? 'id_doc_s3'
        : docType === 'proof_of_residence'
        ? 'proof_of_residence_s3'
        : docType === 'payslip'
        ? 'payslip_doc_s3'
        : 'bank_stmt_doc_s3';

    await query(
      `UPDATE borrowers SET ${borrowerDocCol} = $1, docs_verified_at = NOW(), updated_at = NOW() WHERE id = $2`,
      [s3Key, user.id]
    );

    if (validLoanId && ['id_document', 'payslip', 'bank_statement'].includes(docType)) {
      const loanCol =
        docType === 'id_document'
          ? 'id_document_s3'
          : docType === 'payslip'
          ? 'payslip_s3'
          : 'bank_statement_s3';
      await query(`UPDATE loans SET ${loanCol} = $1, updated_at = NOW() WHERE id = $2`, [s3Key, validLoanId]);
    }

    let statementAnalysis = null;
    if (docType === 'bank_statement' || docType === 'payslip') {
      const bRow = await queryOne<{ monthly_net: string }>(
        'SELECT monthly_net FROM borrowers WHERE id = $1',
        [user.id]
      );
      statementAnalysis = analyzeBankStatementBuffer(fullBuffer, {
        mimeType: mimeType || 'application/pdf',
        fileName: cleanName,
        declaredMonthlyNet: Number(bRow?.monthly_net || 0),
      });

      await query(
        `UPDATE borrowers
         SET bank_stmt_at = NOW(),
             bank_stmt_raw = $1::jsonb,
             bank_stmt_source = 'PDF_UPLOAD',
             updated_at = NOW()
         WHERE id = $2`,
        [JSON.stringify(statementAnalysis), user.id]
      );
    }

    logger.info(`Successfully uploaded chunked ${docType} (${(fullBuffer.length / (1024 * 1024)).toFixed(2)} MB) for borrower ${user.id}`);
    res.json({ message: `${docType} uploaded successfully`, s3Key, statementAnalysis });
  } catch (err) {
    logger.error('Failed chunked document upload', err);
    res.status(500).json({ error: 'Failed to save uploaded document. Please try again.' });
  }
});

/**
 * GET /api/borrower/portal/loans/:id/settlement-quote
 * Borrower self-service settlement quote with tenant EFT banking details
 */
router.get('/loans/:id/settlement-quote', async (req: AuthRequest, res: Response) => {
  try {
    const user = req.user;
    if (!user || user.role !== 'BORROWER') {
      return res.status(403).json({ error: 'Access denied. Client access only.' });
    }
    const loan = await queryOne<any>(
      'SELECT id, loan_ref, loan_status, outstanding_balance, principal_amount, instalment_amount FROM loans WHERE id = $1 AND borrower_id = $2 AND tenant_id = $3',
      [req.params.id, user.id, user.tenantId]
    );
    if (!loan) return res.status(404).json({ error: 'Loan not found.' });
    if (!['ACTIVE', 'ARREARS'].includes(String(loan.loan_status)) || Number(loan.outstanding_balance || 0) <= 0) {
      return res.status(400).json({
        error: 'Settlement quotes are only available for active disbursed loans with an outstanding balance.',
      });
    }

    const tenant = await queryOne<{ name: string; landing_page_config: any }>(
      'SELECT name, landing_page_config FROM tenants WHERE id = $1',
      [user.tenantId]
    );
    const config =
      typeof tenant?.landing_page_config === 'string'
        ? JSON.parse(tenant.landing_page_config)
        : tenant?.landing_page_config || {};
    const banking = config?.operations?.banking || {};

    res.json({
      loanRef: loan.loan_ref,
      settlementAmount: Number(loan.outstanding_balance || 0),
      validUntil: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      bankDetails: {
        accountHolder: banking.accountHolder || tenant?.name || 'LondoFin',
        bankName: banking.bankName || 'First National Bank (FNB)',
        accountNumber: banking.accountNumber || 'Contact support for EFT details',
        branchCode: banking.branchCode || '250655',
        reference: loan.loan_ref,
      },
    });
  } catch (err) {
    logger.error('Failed to generate borrower settlement quote', err);
    res.status(500).json({ error: 'Could not generate settlement quote.' });
  }
});

/**
 * POST /api/borrower/portal/update-profile
 * Update borrower's own banking and employment details
 */
router.post('/update-profile', async (req: AuthRequest, res: Response) => {
  try {
    await ensurePortalComplianceSchema();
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

/**
 * GET /api/borrower/portal/loans/:loanId/statement
 * On-demand NCA Section 108–110 Statement of Account for a borrower's selected loan.
 * Institutional banking rule: only issued for disbursed loans after 1st collected payment or 1st monthly cycle (30 days).
 */
router.get('/loans/:loanId/statement', async (req: AuthRequest, res: Response) => {
  try {
    const user = req.user;
    if (!user || user.role !== 'BORROWER') {
      return res.status(403).json({ error: 'Access denied. Client access only.' });
    }
    const loan = await queryOne<any>(
      `SELECT id, loan_ref, loan_status, close_reason, disbursed_at, open_date, created_at
       FROM loans WHERE id = $1 AND borrower_id = $2`,
      [req.params.loanId, user.id]
    );
    if (!loan) return res.status(404).json({ error: 'Loan not found for this account.' });

    const st = String(loan.loan_status || '').toUpperCase();
    const closeReason = String(loan.close_reason || '').toUpperCase();
    const isDisbursed = ['ACTIVE', 'ARREARS'].includes(st) || (st === 'CLOSED' && closeReason === 'PU');
    if (!isDisbursed) {
      return res.status(400).json({
        error: `Statements are only available for active or settled loans. Loan ${loan.loan_ref} is currently ${st}.`,
      });
    }

    const pmtCount = await queryOne<{ cnt: string }>(
      `SELECT COUNT(*) AS cnt FROM payments WHERE loan_id = $1 AND status = 'COLLECTED'`,
      [loan.id]
    );
    const refDate = loan.disbursed_at || loan.open_date || loan.created_at;
    const daysElapsed = refDate
      ? Math.floor((Date.now() - new Date(refDate).getTime()) / (1000 * 60 * 60 * 24))
      : 0;

    if (Number(pmtCount?.cnt || 0) === 0 && daysElapsed < 30) {
      return res.status(400).json({
        error: `Statement of Account for ${loan.loan_ref} will be available after your first monthly billing cycle (30 days) or once your first payment is collected.`,
      });
    }

    const html = await renderStatementOfAccountHtml(req.params.loanId, user.id);
    if (!html) return res.status(404).json({ error: 'Loan not found for this account.' });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  } catch (err) {
    logger.error('Borrower statement of account error', err);
    res.status(500).json({ error: 'Failed to generate Statement of Account' });
  }
});

/**
 * POST /api/borrower/portal/loans/:loanId/paidup
 * Request / generate an NCA Section 125 Paid-Up Letter for a selected settled loan.
 * Institutional rule: strictly gated to loans paid up in full and marked CLOSED (PU) by Admin / Settlement Engine.
 */
router.post('/loans/:loanId/paidup', async (req: AuthRequest, res: Response) => {
  try {
    const user = req.user;
    if (!user || user.role !== 'BORROWER') {
      return res.status(403).json({ error: 'Access denied. Client access only.' });
    }
    const loan = await queryOne<any>(
      'SELECT id, loan_ref, loan_status, close_reason, outstanding_balance FROM loans WHERE id = $1 AND borrower_id = $2',
      [req.params.loanId, user.id]
    );
    if (!loan) return res.status(404).json({ error: 'Loan not found for this account.' });

    const existingLetter = await queryOne<any>(
      'SELECT id, loan_id, final_receipt, generated_at FROM paidup_letters WHERE loan_id = $1 ORDER BY generated_at DESC LIMIT 1',
      [loan.id]
    ).catch(() => null);

    const isActuallyPaidUp =
      Boolean(existingLetter) ||
      (String(loan.loan_status).toUpperCase() === 'CLOSED' &&
        String(loan.close_reason || '').toUpperCase() === 'PU' &&
        Number(loan.outstanding_balance || 0) <= 0);

    if (!isActuallyPaidUp) {
      return res.status(400).json({
        error: `Paid-Up Letter is only issued once ${loan.loan_ref} is paid in full and settled in Admin (current status: ${loan.loan_status}).`,
      });
    }

    const letter = existingLetter || (await issuePaidUpLetter(loan.id));
    res.json({
      id: letter.id,
      loanId: letter.loan_id,
      finalReceipt: letter.final_receipt,
      generatedAt: letter.generated_at,
    });
  } catch (err) {
    logger.error('Borrower paid-up letter request error', err);
    res.status(500).json({ error: 'Failed to issue Paid-Up Letter' });
  }
});

/**
 * GET /api/borrower/portal/paidup/:id/document
 * View / print official NCA Section 125 Paid-Up Letter for a borrower
 */
router.get('/paidup/:id/document', async (req: AuthRequest, res: Response) => {
  try {
    const user = req.user;
    if (!user || user.role !== 'BORROWER') {
      return res.status(403).json({ error: 'Access denied. Client access only.' });
    }
    const html = await renderPaidUpLetterHtml(req.params.id, user.id);
    if (!html) return res.status(404).json({ error: 'Paid-Up Letter not found.' });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  } catch (err) {
    logger.error('Borrower paid-up document error', err);
    res.status(500).json({ error: 'Failed to load Paid-Up Letter' });
  }
});

/**
 * GET /api/borrower/portal/loans/:loanId/contract
 * View / print NCA S92/S93 Pre-Agreement Statement, Quotation & Credit Agreement
 */
router.get('/loans/:loanId/contract', async (req: AuthRequest, res: Response) => {
  try {
    const user = req.user;
    if (!user || user.role !== 'BORROWER') {
      return res.status(403).json({ error: 'Access denied. Client access only.' });
    }
    const html = await renderPreAgreementAndContractHtml(req.params.loanId, user.id);
    if (!html) return res.status(404).json({ error: 'Credit agreement not found.' });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  } catch (err) {
    logger.error('Render borrower contract error', err);
    res.status(500).json({ error: 'Failed to load credit agreement' });
  }
});

/**
 * POST /api/borrower/portal/loans/:loanId/request-sign-otp
 * Send a cryptographically random 6-digit ECTA electronic signature OTP via the client's chosen channel (SMS or EMAIL)
 */
router.post('/loans/:loanId/request-sign-otp', async (req: AuthRequest, res: Response) => {
  try {
    await ensurePortalComplianceSchema();
    const user = req.user;
    if (!user || user.role !== 'BORROWER') {
      return res.status(403).json({ error: 'Access denied. Client access only.' });
    }
    const borrower = await queryOne<any>(
      'SELECT id, first_names, surname, email, mobile FROM borrowers WHERE id = $1',
      [user.id]
    );
    const loan = await queryOne<any>(
      'SELECT id, loan_ref, principal_amount FROM loans WHERE id = $1 AND borrower_id = $2',
      [req.params.loanId, user.id]
    );
    if (!borrower || !loan) return res.status(404).json({ error: 'Approved loan not found.' });

    const requestedChannel = String(req.body?.channel || 'SMS').toUpperCase() === 'EMAIL' ? 'EMAIL' : 'SMS';
    if (requestedChannel === 'EMAIL' && !borrower.email) {
      return res.status(400).json({ error: 'No email address is registered on your profile. Please choose SMS.' });
    }
    if (requestedChannel === 'SMS' && !borrower.mobile) {
      return res.status(400).json({ error: 'No mobile number is registered on your profile. Please choose Email.' });
    }

    // Cryptographically secure randomized 6-digit OTP (never predictable 123456)
    const code = String(crypto.randomInt(100000, 999999));
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await query('DELETE FROM borrower_otps WHERE email = $1 OR mobile = $2', [
      borrower.email || `sign_${user.id}`,
      borrower.mobile || '',
    ]).catch(() => {});
    await query(
      'INSERT INTO borrower_otps (mobile, email, code, expires_at) VALUES ($1, $2, $3, $4)',
      [borrower.mobile || null, borrower.email || `sign_${user.id}`, code, expiresAt]
    );

    const delivery = await sendTransactionalNotification({
      tenantId: user.tenantId,
      borrowerId: user.id,
      email: requestedChannel === 'EMAIL' ? borrower.email : null,
      mobile: requestedChannel === 'SMS' ? borrower.mobile : null,
      event: 'ECTA_SIGN_OTP',
      subject: `Your Credit Agreement Signing Code (${loan.loan_ref})`,
      html: `<p>Hi ${borrower.first_names},</p><p>Your 6-digit electronic signing code for loan <strong>${loan.loan_ref}</strong> is <strong>${code}</strong>. It expires in 10 minutes.</p>`,
      smsText: `Your electronic signing code for loan ${loan.loan_ref} is ${code}. Valid for 10 mins.`,
    });

    const deliveredLive = delivery.email?.status === 'SENT' || delivery.sms?.status === 'SENT';
    const targetLabel = requestedChannel === 'EMAIL' ? 'your registered email address' : 'your registered mobile number (SMS)';

    res.json({
      channel: requestedChannel,
      deliveredLive,
      message: deliveredLive
        ? `A random 6-digit signing code has been sent to ${targetLabel}.`
        : `Random 6-digit signing code generated for ${targetLabel}: ${code} (configure live ${requestedChannel === 'EMAIL' ? 'RESEND_API_KEY' : 'SMS gateway'} key on Vercel for live dispatch).`,
      delivery,
    });
  } catch (err) {
    logger.error('Request ECTA sign OTP error', err);
    res.status(500).json({ error: 'Failed to send signing code' });
  }
});

/**
 * POST /api/borrower/portal/loans/:loanId/sign-contract
 * Execute ECTA electronic signature with 6-digit OTP + SHA-256 tamper-evident hash + vault archive
 */
router.post('/loans/:loanId/sign-contract', async (req: AuthRequest, res: Response) => {
  try {
    await ensurePortalComplianceSchema();
    const user = req.user;
    if (!user || user.role !== 'BORROWER') {
      return res.status(403).json({ error: 'Access denied. Client access only.' });
    }
    const { code, fullNameConfirm } = req.body;
    if (!code) return res.status(400).json({ error: '6-digit signing code is required.' });

    const borrower = await queryOne<any>(
      'SELECT id, first_names, surname, id_number, email, mobile FROM borrowers WHERE id = $1',
      [user.id]
    );
    const loan = await queryOne<any>(
      'SELECT * FROM loans WHERE id = $1 AND borrower_id = $2',
      [req.params.loanId, user.id]
    );
    if (!borrower || !loan) return res.status(404).json({ error: 'Loan not found.' });

    const activeOtp = await queryOne<{ code: string }>(
      'SELECT code FROM borrower_otps WHERE (email = $1 OR mobile = $2) AND expires_at > NOW() ORDER BY created_at DESC LIMIT 1',
      [borrower.email || `sign_${user.id}`, borrower.mobile || '']
    ).catch(() => null);

    if (!activeOtp || activeOtp.code !== String(code).trim()) {
      return res.status(400).json({ error: 'Invalid or expired signing code. Please request a fresh 6-digit code.' });
    }

    const signedAtIso = new Date().toISOString();
    const signedByName = String(fullNameConfirm || `${borrower.first_names} ${borrower.surname}`).trim();
    const clientIp = String(req.headers['x-forwarded-for'] || req.ip || 'unknown');

    const contractHash = computeEctaContractHash({
      loanId: loan.id,
      loanRef: loan.loan_ref,
      borrowerId: borrower.id,
      idNumber: borrower.id_number,
      principal: Number(loan.principal_amount),
      termMonths: Number(loan.term_months || 3),
      instalment: Number(loan.instalment_amount || 0),
      signedByName,
      signedAtIso,
      clientIp,
    });

    await query(
      `UPDATE loans
       SET contract_hash = $1,
           contract_signed_at = $2,
           borrower_sig_ts = $2,
           updated_at = NOW()
       WHERE id = $3`,
      [contractHash, signedAtIso, loan.id]
    );

    // Archive the signed HTML contract into borrower_documents for permanent inspection
    const signedHtml = await renderPreAgreementAndContractHtml(loan.id, user.id);
    if (signedHtml) {
      await query(
        `INSERT INTO borrower_documents (borrower_id, loan_id, doc_type, file_name, mime_type, file_data_base64)
         VALUES ($1, $2, 'signed_contract', $3, 'text/html', $4)`,
        [
          borrower.id,
          loan.id,
          `Signed_Contract_${loan.loan_ref}.html`,
          Buffer.from(signedHtml, 'utf8').toString('base64'),
        ]
      ).catch(() => {});
    }

    await auditLog({
      entityType: 'loan',
      entityId: loan.id,
      action: 'ECTA_CONTRACT_SIGNED',
      afterData: { loanRef: loan.loan_ref, contractHash, signedByName, clientIp, signedAtIso },
    });

    await sendTransactionalNotification({
      tenantId: user.tenantId,
      borrowerId: borrower.id,
      email: borrower.email,
      mobile: borrower.mobile,
      event: 'CONTRACT_SIGNED',
      subject: `Credit Agreement Signed (${loan.loan_ref})`,
      html: `<p>Hi ${borrower.first_names},</p><p>Your electronic signature for loan <strong>${loan.loan_ref}</strong> has been verified (SHA-256: <code>${contractHash.slice(0, 16)}...</code>). Your loan is now queued for DebiCheck and EFT payout.</p>`,
      smsText: `Contract signed for ${loan.loan_ref}. Your loan is now queued for payout.`,
    });

    res.json({
      message: 'Credit agreement signed and archived under ECTA. Next step: authorize your DebiCheck debit mandate.',
      contractHash,
      contractSignedAt: signedAtIso,
    });
  } catch (err) {
    logger.error('Sign borrower contract error', err);
    res.status(500).json({ error: 'Failed to execute electronic signature' });
  }
});

/**
 * POST /api/borrower/portal/loans/:loanId/authorize-mandate
 * Stage 3: Client authorizes DebiCheck / Bank Debit Mandate ONLY AFTER signing the NCA S93 Credit Agreement.
 * Once authenticated, signals Admin that all 3 legal/collection gates are satisfied and loan is ready for EFT payout.
 */
router.post('/loans/:loanId/authorize-mandate', async (req: AuthRequest, res: Response) => {
  try {
    await ensurePortalComplianceSchema();
    const user = req.user;
    if (!user || user.role !== 'BORROWER') {
      return res.status(403).json({ error: 'Access denied. Client access only.' });
    }

    const loan = await queryOne<any>(
      'SELECT * FROM loans WHERE id = $1 AND borrower_id = $2 AND tenant_id = $3',
      [req.params.loanId, user.id, user.tenantId]
    );
    if (!loan) return res.status(404).json({ error: 'Loan not found.' });
    if (String(loan.loan_status) !== 'APPROVED') {
      return res.status(400).json({ error: `Mandate authorization only applies to APPROVED loans (current: ${loan.loan_status}).` });
    }
    if (!loan.contract_signed_at) {
      return res.status(400).json({
        error: 'You must review and electronically sign your Credit Agreement before authorizing a DebiCheck mandate.',
      });
    }

    const borrower = await queryOne<any>(
      'SELECT first_names, surname, mobile, email, bank_name, bank_account_no, bank_branch_code FROM borrowers WHERE id = $1',
      [user.id]
    );

    const bankName = String(req.body.bankName || borrower?.bank_name || '').trim();
    const bankAccountNo = String(req.body.bankAccountNo || borrower?.bank_account_no || '').trim();
    const bankBranchCode = String(req.body.bankBranchCode || borrower?.bank_branch_code || '250655').trim();
    if (!bankName || !bankAccountNo) {
      return res.status(400).json({
        error: 'Bank name and bank account number are required to authorize your DebiCheck mandate.',
      });
    }

    // Persist confirmed banking details on borrower profile
    await query(
      `UPDATE borrowers SET bank_name = $1, bank_account_no = $2, bank_branch_code = $3, updated_at = NOW() WHERE id = $4`,
      [bankName, bankAccountNo, bankBranchCode, user.id]
    );

    const mandateRef = `TT1-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
    const [mandate] = await query<{ id: string; status: string }>(
      `INSERT INTO mandates (
         loan_id, borrower_id, netcash_ref, amount, debit_day,
         bank_name, bank_account_no, bank_branch_code, status, authenticated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'AUTHENTICATED', NOW())
       RETURNING id, status`,
      [
        loan.id,
        user.id,
        mandateRef,
        Number(loan.instalment_amount || 0),
        Number(loan.debit_day || 25),
        bankName,
        bankAccountNo,
        bankBranchCode,
      ]
    );

    await query(
      `UPDATE loans SET debicheck_mandate = $1, updated_at = NOW() WHERE id = $2`,
      [mandateRef, loan.id]
    );

    await auditLog({
      entityType: 'mandate',
      entityId: mandate.id,
      action: 'DEBICHECK_MANDATE_AUTHENTICATED',
      afterData: { loanId: loan.id, loanRef: loan.loan_ref, mandateRef, bankName },
    });

    res.json({
      message: `DebiCheck mandate (${mandateRef}) authenticated! Your loan is now cleared for EFT payout by Admin.`,
      mandateId: mandate.id,
      mandateRef,
      status: 'AUTHENTICATED',
    });
  } catch (err) {
    logger.error('Authorize borrower mandate error', err);
    res.status(500).json({ error: 'Could not authorize DebiCheck mandate. Please try again.' });
  }
});

export default router;
