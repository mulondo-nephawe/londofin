import axios from 'axios';
import crypto from 'crypto';
import { query, queryOne } from '../db/client';
import { auditLog } from './audit';
import { logger } from '../lib/logger';
import { storage } from './storage';
import { generatePaidUpLetterPdf } from './contracts';

// ─── DHA (Home Affairs) Identity Verification ─────────────────
export interface DhaVerifyResult {
  verified: boolean;
  reference: string;
  name: string;
  surname: string;
  dateOfBirth: string;
  gender: string;
  status: 'ALIVE' | 'DECEASED' | 'UNKNOWN';
  hasFraudFlag: boolean;
  photoUrl?: string;
}

export async function verifyWithDHA(idNumber: string): Promise<DhaVerifyResult> {
  if (!process.env.DHA_API_KEY) {
    // Development mock — replace with real DHA HANIS API
    logger.warn('DHA_API_KEY not set — using mock response');
    return {
      verified: true,
      reference: `DHA-MOCK-${Date.now()}`,
      name: 'MOCK FIRST',
      surname: 'MOCK SURNAME',
      dateOfBirth: extractDobFromId(idNumber),
      gender: extractGenderFromId(idNumber),
      status: 'ALIVE',
      hasFraudFlag: false,
    };
  }

  try {
    const response = await axios.post(
      `${process.env.DHA_API_URL}/verify`,
      { idNumber },
      {
        headers: {
          'X-API-Key': process.env.DHA_API_KEY,
          'X-API-Secret': process.env.DHA_API_SECRET,
          'Content-Type': 'application/json',
        },
        timeout: 10000,
      }
    );

    const data = response.data;
    return {
      verified: data.status === 'VERIFIED',
      reference: data.referenceNumber,
      name: data.firstNames,
      surname: data.surname,
      dateOfBirth: data.dateOfBirth,
      gender: data.gender,
      status: data.lifeStatus,
      hasFraudFlag: data.fraudFlag || false,
      photoUrl: data.photoUrl,
    };
  } catch (err) {
    logger.error('DHA verification failed', err);
    throw new Error('DHA verification service unavailable');
  }
}

// ─── Save DHA result to borrower record ──────────────────────
export async function saveDhaVerification(borrowerId: string, result: DhaVerifyResult): Promise<void> {
  await query(
    `UPDATE borrowers SET
       dha_verified = $1,
       dha_verified_at = NOW(),
       dha_reference = $2,
       first_names = COALESCE(NULLIF(first_names,''), $3),
       surname = COALESCE(NULLIF(surname,''), $4),
       gender = $5::gender,
       date_of_birth = $6::date,
       updated_at = NOW()
     WHERE id = $7`,
    [
      result.verified,
      result.reference,
      result.name,
      result.surname,
      result.gender,
      result.dateOfBirth,
      borrowerId,
    ]
  );
  await auditLog({
    entityType: 'borrower',
    entityId: borrowerId,
    action: 'DHA_VERIFIED',
    afterData: { reference: result.reference, status: result.status },
  });
}

// ─── Netcash TT1 (DebiCheck Real-Time Mandate) ────────────────
export interface MandateRequest {
  loanId: string;
  borrowerId: string;
  amount: number;
  debitDay: number;
  bankAccountNo: string;
  bankBranchCode: string;
  bankName: string;
  consumerPhone: string;
}

export interface MandateResult {
  success: boolean;
  mandateRef: string;
  netcashRef: string;
  sarbToken?: string;
  status: 'PENDING' | 'AUTHENTICATED' | 'FAILED';
  message?: string;
}

export async function createTt1Mandate(req: MandateRequest): Promise<MandateResult> {
  if (!process.env.NETCASH_SERVICE_KEY) {
    logger.warn('NETCASH_SERVICE_KEY not set — using mock TT1 mandate');
    const mandateRef = `TT1-MOCK-${Date.now()}`;
    const netcashRef = `NC-MOCK-${Date.now()}`;
    const sarbToken = crypto.randomBytes(32).toString('hex');
    await saveMandateRecord(req, mandateRef, netcashRef, sarbToken, 'PENDING');
    return { success: true, mandateRef, netcashRef, sarbToken, status: 'PENDING' };
  }

  try {
    // Netcash TT1 API call — ASMX SOAP requires application/x-www-form-urlencoded format for HTTP POST method
    // Docs: https://netcash.co.za/documentation/debicheck
    const payload = new URLSearchParams({
      ServiceKey: process.env.NETCASH_SERVICE_KEY,
      SoftwareVendorKey: process.env.NETCASH_SOFTWARE_VENDOR_KEY || '',
      AccountRef: process.env.NETCASH_ACCOUNT_REF || '',
      ConsumerAccountNumber: req.bankAccountNo,
      ConsumerBranchCode: req.bankBranchCode,
      ConsumerBankName: req.bankName,
      CollectionAmount: req.amount.toFixed(2),
      CollectionDay: String(req.debitDay),
      MandateType: 'TT1',  // Real-time authenticated
      ConsumerCellphone: req.consumerPhone,
    });

    const response = await axios.post(
      `${process.env.NETCASH_TT1_URL}/CreateMandate`,
      payload.toString(),
      {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        timeout: 15000,
      }
    );

    const xmlStr = response.data;
    if (typeof xmlStr !== 'string') {
      throw new Error('Unexpected response format from Netcash');
    }

    const getTag = (tag: string) => {
      const match = xmlStr.match(new RegExp(`<${tag}>([^<]+)</${tag}>`));
      return match ? match[1] : '';
    };

    const mandateRef = getTag('MandateReference');
    const netcashRef = getTag('NetcashReference');
    const sarbToken = getTag('SARBToken');

    if (!mandateRef) {
      // Netcash ASMX errors are returned inside Error elements
      const errorMsg = getTag('Error') || 'Unknown error response';
      throw new Error(`Netcash rejected mandate: ${errorMsg}`);
    }

    await saveMandateRecord(req, mandateRef, netcashRef, sarbToken, 'PENDING');

    // Update loan with mandate reference
    await query(
      `UPDATE loans SET debicheck_mandate = $1, updated_at = NOW() WHERE id = $2`,
      [mandateRef, req.loanId]
    );

    logger.info(`TT1 Mandate created: ${mandateRef} for loan ${req.loanId}`);
    return { success: true, mandateRef, netcashRef, sarbToken, status: 'PENDING', message: 'SMS sent to borrower for authentication' };
  } catch (err: any) {
    logger.error('TT1 mandate creation failed', err);
    return { success: false, mandateRef: '', netcashRef: '', status: 'FAILED', message: err.message || 'Mandate creation failed' };
  }
}

async function saveMandateRecord(
  req: MandateRequest,
  mandateRef: string,
  netcashRef: string,
  sarbToken: string,
  status: 'PENDING' | 'AUTHENTICATED'
): Promise<void> {
  // Create tamper-detection hash at creation time
  const tamperHash = crypto.createHash('sha256')
    .update(`${sarbToken}|${Number(req.amount).toFixed(2)}|${req.bankAccountNo}|${req.debitDay}`)
    .digest('hex');

  await query(
    `INSERT INTO mandates (loan_id, borrower_id, netcash_ref, sarb_token, amount, debit_day, bank_name, account_no, branch_code, status, tamper_hash)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     ON CONFLICT (netcash_ref) DO UPDATE SET status = $10`,
    [
      req.loanId, req.borrowerId, netcashRef, sarbToken,
      req.amount, req.debitDay, req.bankName,
      req.bankAccountNo, req.bankBranchCode, status, tamperHash,
    ]
  );
}

// ─── Netcash Bank Statement Direct Pull ──────────────────────
export async function pullBankStatements(
  idNumber: string,
  bankAccountNo: string,
  consentToken: string  // obtained from borrower consent flow
): Promise<Record<string, unknown>> {
  if (!process.env.NETCASH_SERVICE_KEY) {
    logger.warn('NETCASH_SERVICE_KEY not set — returning mock bank data');
    return generateMockBankData();
  }

  const payload = new URLSearchParams({
    ServiceKey: process.env.NETCASH_SERVICE_KEY,
    IDNumber: idNumber,
    AccountNumber: bankAccountNo,
    ConsentToken: consentToken,
    Months: '3',
  });

  const response = await axios.post(
    `${process.env.NETCASH_API_URL}/BankStatements/Pull`,
    payload.toString(),
    {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      timeout: 30000,
    }
  );

  const xmlStr = response.data;
  if (typeof xmlStr !== 'string') {
    throw new Error('Unexpected response format from Netcash');
  }

  const getTag = (tag: string) => {
    const match = xmlStr.match(new RegExp(`<${tag}>([^<]+)</${tag}>`));
    return match ? match[1] : '';
  };

  const sessionToken = getTag('SessionToken');
  if (!sessionToken) {
    const errorMsg = getTag('Error') || 'Failed to pull bank statements';
    throw new Error(`Netcash rejected bank statement request: ${errorMsg}`);
  }

  const transactions: any[] = [];
  const rx = /<Transaction>([\s\S]*?)<\/Transaction>/g;
  let match;
  while ((match = rx.exec(xmlStr)) !== null) {
    const tXml = match[1];
    const getSubTag = (tag: string) => {
      const m = tXml.match(new RegExp(`<${tag}>([^<]+)</${tag}>`));
      return m ? m[1] : '';
    };
    transactions.push({
      date: getSubTag('Date'),
      description: getSubTag('Description'),
      credit: Number(getSubTag('Credit') || 0),
      debit: Number(getSubTag('Debit') || 0),
      balance: Number(getSubTag('Balance') || 0),
    });
  }

  return {
    source: 'NETCASH',
    sessionToken,
    transactions: transactions.length > 0 ? transactions : undefined,
    rawXml: xmlStr,
  };
}

// ─── Paid-Up Letter Generation ────────────────────────────────
export async function generatePaidUpLetter(loanId: string): Promise<{ pdfS3: string; reference: string }> {
  const loan = await queryOne<Record<string, unknown>>(
    `SELECT l.*, b.first_names, b.surname, b.id_number
     FROM loans l JOIN borrowers b ON b.id = l.borrower_id
     WHERE l.id = $1`,
    [loanId]
  );
  if (!loan) throw new Error('Loan not found');

  const reference = `LMP-PU-${Date.now()}`;
  const s3Key = `paidup-letters/${loanId}.pdf`;

  // Generate and upload PDF to MinIO/S3
  const pdfBuffer = await generatePaidUpLetterPdf(loan);
  await storage.putObject('contracts', s3Key, pdfBuffer, pdfBuffer.length, {
    'Content-Type': 'application/pdf',
  });

  // Mark loan as closed
  await query(
    `UPDATE loans SET loan_status = 'CLOSED', close_date = CURRENT_DATE, close_reason = 'PU', updated_at = NOW() WHERE id = $1`,
    [loanId]
  );

  // Record paid-up letter
  await query(
    `INSERT INTO paidup_letters (loan_id, borrower_id, pdf_s3, final_receipt)
     VALUES ($1, $2, $3, $4)`,
    [loanId, loan.borrower_id, s3Key, reference]
  );

  await auditLog({ entityType: 'loan', entityId: loanId, action: 'PAID_UP', afterData: { reference } });
  logger.info(`Paid-up letter generated: ${loanId} ref:${reference}`);
  return { pdfS3: s3Key, reference };
}

// ─── Helpers ─────────────────────────────────────────────────
function extractDobFromId(idNumber: string): string {
  const dob = idNumber.substring(0, 6);
  const yy = dob.substring(0, 2);
  const mm = dob.substring(2, 4);
  const dd = dob.substring(4, 6);
  const year = parseInt(yy) > 30 ? `19${yy}` : `20${yy}`;
  return `${year}-${mm}-${dd}`;
}

function extractGenderFromId(idNumber: string): string {
  const genderDigit = parseInt(idNumber.charAt(6));
  return genderDigit >= 5 ? 'M' : 'F';
}

function generateMockBankData(): Record<string, unknown> {
  const transactions = [];
  const now = new Date();
  for (let m = 0; m < 3; m++) {
    const month = new Date(now.getFullYear(), now.getMonth() - m, 1);
    transactions.push({ date: new Date(month.getFullYear(), month.getMonth(), 25).toISOString().split('T')[0], description: 'RETAIL SA SALARY', credit: 28450, debit: 0, balance: 28450 });
    transactions.push({ date: new Date(month.getFullYear(), month.getMonth(), 1).toISOString().split('T')[0], description: 'RENT PAYMENT', credit: 0, debit: 7500, balance: 20950 });
    transactions.push({ date: new Date(month.getFullYear(), month.getMonth(), 3).toISOString().split('T')[0], description: 'NEDBANK HOME LOAN', credit: 0, debit: 3800, balance: 17150 });
    transactions.push({ date: new Date(month.getFullYear(), month.getMonth(), 5).toISOString().split('T')[0], description: 'WOOLWORTHS FOOD', credit: 0, debit: 2200, balance: 14950 });
  }
  return {
    source: 'NETCASH_MOCK',
    sessionToken: `mock_session_${Date.now()}`,
    accountHolder: 'MOCK BORROWER',
    accountNumber: '62847501234',
    bankName: 'FNB',
    transactions,
    metadata: { createdDate: new Date().toISOString(), modifiedDate: new Date().toISOString(), author: 'FNB Systems' },
  };
}
