import { format } from 'date-fns';
import crypto from 'crypto';
import { query, queryOne } from '../db/client';
import { storage } from './storage';
import { auditLog } from './audit';
import { logger } from '../lib/logger';

// ─── L700v2 Field Codes (SACRRA Standard) ────────────────────
// Full spec: contact SACRRA at https://www.sacrra.org.za
const L700_VERSION = 'L700V2';
const RECORD_SEPARATOR = '|';

interface L700Record {
  SC01: ConsumerIdentity;
  SC02: ConsumerContact;
  AC01: AccountOpen;
  AC02: PaymentStatus;
  AC03: Balance;
  AC04: CollectionMethod;
  SC_DC?: DebtCounselling;
  SC_CL?: ClosedAccount;
}

interface ConsumerIdentity {
  ID_NUMBER: string;      // 13-char SA ID
  SURNAME: string;
  FIRST_NAMES: string;
  GENDER: string;         // M | F | U
  DATE_OF_BIRTH: string;  // YYYYMMDD
}

interface ConsumerContact {
  TELEPHONE: string;
  EMAIL: string;
  PROVINCE: string;       // GP | WC | KZN | EC | FS | NW | NC | LP | MP
  POSTAL_CODE: string;
}

interface AccountOpen {
  MEMBER_CODE: string;
  ACCOUNT_NUMBER: string;
  CREDIT_TYPE: string;    // PC=Personal Credit, HL=Home Loan, VF=Vehicle Finance
  CREDIT_LIMIT: string;   // R formatted, no commas
  INTEREST_RATE: string;  // 4 decimal places
  TERM: string;           // months
  OPEN_DATE: string;      // YYYYMMDD
}

interface PaymentStatus {
  PAYMENT_STATUS: string; // 000=Current, 030=30 days, 060=60, 090=90, 120=120, 150=150+
  ARREARS_BUCKET: string; // 0-5 (0=current, 1=1-30d, 2=31-60d, etc)
  INSTALMENT: string;
  TIMES_IN_ARREARS: string;
}

interface Balance {
  CURRENT_BALANCE: string;
  ARREARS_AMOUNT: string;
  LAST_PAYMENT_AMOUNT: string;
  LAST_PAYMENT_DATE: string;
}

interface CollectionMethod {
  METHOD: string;         // DEBICHECK | EFT | CASH
  MANDATE_REF: string;
  BANK_NAME: string;
  BRANCH_CODE: string;
  ACCOUNT_NUMBER: string;
}

interface DebtCounselling {
  STATUS: string;         // APPLIED | UNDER_DC | RESTRUCTURED | CLEARED
  NCRDC_REF: string;
  APPLIED_DATE: string;
}

interface ClosedAccount {
  CLOSE_DATE: string;
  CLOSE_REASON: string;   // PU=Paid Up, WO=Written Off, SD=Settled Early
}

// ─── Generate L700v2 Monthly Export ──────────────────────────
export async function generateL700Export(exportMonth?: Date): Promise<{
  fileContent: string;
  recordCount: number;
  exportId: string;
  s3Key: string;
  fileHash: string;
}> {
  const month = exportMonth || new Date();
  const monthStr = format(month, 'yyyy-MM');
  const generatedAt = format(new Date(), 'yyyyMMddHHmmss');

  logger.info(`Generating L700v2 export for ${monthStr}`);

  // Pull all active and recently updated loan records
  const records = await query<Record<string, unknown>>(`
    SELECT
      b.id_number, b.surname, b.first_names, b.gender, b.date_of_birth,
      b.mobile, b.email, b.province_code, b.postal_code,
      b.dc_status, b.dc_ncrdc_ref, b.dc_applied_at,
      l.id AS loan_id, l.loan_ref, l.account_type, l.principal_amount,
      l.interest_rate_pa, l.term_months, l.open_date, l.close_date, l.close_reason,
      l.payment_status_code, l.days_in_arrears, l.instalment_amount,
      l.outstanding_balance, l.arrears_amount,
      l.debicheck_mandate, l.bank_name, l.bank_branch_code, l.bank_account_no,
      l.loan_status,
      p.amount AS last_payment_amount,
      p.payment_date AS last_payment_date
    FROM borrowers b
    JOIN loans l ON b.id = l.borrower_id
    LEFT JOIN LATERAL (
      SELECT amount, payment_date FROM payments
      WHERE loan_id = l.id AND status = 'COLLECTED'
      ORDER BY payment_date DESC LIMIT 1
    ) p ON TRUE
    WHERE l.loan_status NOT IN ('DECLINED')
    ORDER BY b.surname, b.first_names
  `);

  const memberCode = process.env.SACRRA_MEMBER_CODE || 'LMP001';
  const lines: string[] = [];

  // FILE HEADER
  lines.push([
    'HDR',
    L700_VERSION,
    memberCode,
    format(month, 'yyyyMM'),
    generatedAt,
    String(records.length).padStart(6, '0'),
  ].join(RECORD_SEPARATOR));

  // DATA RECORDS
  for (const row of records) {
    const r = row as Record<string, string | number | null | Date>;

    // SC01 — Consumer Identity
    lines.push([
      'SC01',
      String(r.id_number || '').padEnd(13),
      String(r.surname || '').toUpperCase().padEnd(50).trim(),
      String(r.first_names || '').toUpperCase().padEnd(100).trim(),
      String(r.gender || 'U'),
      r.date_of_birth ? format(new Date(String(r.date_of_birth)), 'yyyyMMdd') : '00000000',
    ].join(RECORD_SEPARATOR));

    // SC02 — Contact
    lines.push([
      'SC02',
      String(r.mobile || '').replace(/\D/g, '').padEnd(20).trim(),
      String(r.email || '').toLowerCase().padEnd(100).trim(),
      String(r.province_code || 'GP'),
      String(r.postal_code || '0000'),
    ].join(RECORD_SEPARATOR));

    // AC01 — Account
    lines.push([
      'AC01',
      memberCode,
      String(r.loan_ref || ''),
      String(r.account_type || 'PC'),
      formatAmount(Number(r.principal_amount)),
      Number(r.interest_rate_pa).toFixed(4),
      String(r.term_months || 0),
      r.open_date ? format(new Date(String(r.open_date)), 'yyyyMMdd') : '',
      r.close_date ? format(new Date(String(r.close_date)), 'yyyyMMdd') : '',
      String(r.close_reason || ''),
    ].join(RECORD_SEPARATOR));

    // AC02 — Payment Status
    const arrearsBucket = getArrearsBucket(Number(r.days_in_arrears));
    lines.push([
      'AC02',
      String(r.payment_status_code || '000'),
      String(arrearsBucket),
      formatAmount(Number(r.instalment_amount)),
      '0', // times in arrears this period (simplified)
    ].join(RECORD_SEPARATOR));

    // AC03 — Balances
    lines.push([
      'AC03',
      formatAmount(Number(r.outstanding_balance)),
      formatAmount(Number(r.arrears_amount)),
      r.last_payment_amount ? formatAmount(Number(r.last_payment_amount)) : '0.00',
      r.last_payment_date ? format(new Date(String(r.last_payment_date)), 'yyyyMMdd') : '',
    ].join(RECORD_SEPARATOR));

    // AC04 — Collection
    lines.push([
      'AC04',
      r.debicheck_mandate ? 'DEBICHECK' : 'EFT',
      String(r.debicheck_mandate || ''),
      String(r.bank_name || ''),
      String(r.bank_branch_code || ''),
      String(r.bank_account_no || ''),
    ].join(RECORD_SEPARATOR));

    // SC_DC — Debt Counselling (if applicable)
    if (r.dc_status && r.dc_status !== 'NONE') {
      lines.push([
        'SC_DC',
        String(r.dc_status),
        String(r.dc_ncrdc_ref || ''),
        r.dc_applied_at ? format(new Date(String(r.dc_applied_at)), 'yyyyMMdd') : '',
      ].join(RECORD_SEPARATOR));
    }
  }

  // FILE TRAILER
  const totalBalance = records.reduce((sum, r) => sum + Number((r as Record<string, unknown>).outstanding_balance || 0), 0);
  lines.push([
    'TRL',
    String(records.length).padStart(6, '0'),
    formatAmount(totalBalance),
    format(new Date(), 'yyyyMMddHHmmss'),
  ].join(RECORD_SEPARATOR));

  const fileContent = lines.join('\n');
  const fileHash = crypto.createHash('sha256').update(fileContent).digest('hex');

  // Store in MinIO
  const s3Key = `l700-exports/${monthStr}/L700_${memberCode}_${generatedAt}.txt`;
  const buffer = Buffer.from(fileContent, 'utf-8');
  await storage.putObject('contracts', s3Key, buffer, buffer.length, {
    'Content-Type': 'text/plain',
    'x-l700-version': L700_VERSION,
    'x-record-count': String(records.length),
    'x-file-hash': fileHash,
  });

  // Save export record
  const [exportRecord] = await query<{ id: string }>(
    `INSERT INTO l700_exports (export_month, record_count, file_s3, file_hash, status)
     VALUES ($1, $2, $3, $4, 'GENERATED')
     RETURNING id`,
    [format(month, 'yyyy-MM-01'), records.length, s3Key, fileHash]
  );

  await auditLog({
    entityType: 'l700_export',
    entityId: exportRecord.id,
    action: 'L700_GENERATED',
    afterData: { monthStr, recordCount: records.length, fileHash: fileHash.substring(0, 16) },
  });

  logger.info(`L700v2 export generated: ${records.length} records | hash: ${fileHash.substring(0, 16)}`);
  return {
    fileContent,
    recordCount: records.length,
    exportId: exportRecord.id,
    s3Key,
    fileHash,
  };
}

// ─── Submit to SACRRA ────────────────────────────────────────
export async function submitL700ToSacrra(exportId: string): Promise<{ success: boolean; reference?: string; errors?: string[] }> {
  const exportRecord = await queryOne<Record<string, string>>(
    'SELECT * FROM l700_exports WHERE id = $1',
    [exportId]
  );
  if (!exportRecord) throw new Error('Export not found');

  // In production: POST to SACRRA API
  // const response = await axios.post(process.env.SACRRA_API_URL!, fileContent, {
  //   headers: { 'X-SACRRA-Member': process.env.SACRRA_MEMBER_CODE, 'X-API-Key': process.env.SACRRA_API_KEY }
  // });

  // Simulated success for development
  const reference = `SACRRA-${format(new Date(), 'yyyyMM')}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

  await query(
    `UPDATE l700_exports SET submitted_at = NOW(), status = 'SUBMITTED' WHERE id = $1`,
    [exportId]
  );

  logger.info(`L700 submitted to SACRRA: ${reference}`);
  return { success: true, reference };
}

// ─── Helpers ─────────────────────────────────────────────────
function formatAmount(amount: number): string {
  return (Math.round(amount * 100) / 100).toFixed(2);
}

function getArrearsBucket(daysInArrears: number): number {
  if (daysInArrears === 0) return 0;
  if (daysInArrears <= 30) return 1;
  if (daysInArrears <= 60) return 2;
  if (daysInArrears <= 90) return 3;
  if (daysInArrears <= 120) return 4;
  return 5; // 120+
}
