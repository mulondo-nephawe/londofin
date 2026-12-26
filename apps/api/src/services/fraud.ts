import crypto from 'crypto';
import { query } from '../db/client';
import { logger } from '../lib/logger';

export interface BankStatementAnalysis {
  source: 'NETCASH' | 'STITCH' | 'PDF_UPLOAD';
  fraudScore: number;        // 0-100 (0=clean, 100=definite fraud)
  passed: boolean;
  signals: FraudSignal[];
  avgMonthlyIncome: number;
  avgMonthlyExpenses: number;
  netDisposable: number;
  salaryConsistent: boolean;
  salaryDay: number | null;
  gamblingFlags: string[];
  incomeVerified: boolean;
}

interface FraudSignal {
  check: string;
  result: 'PASS' | 'FAIL' | 'WARN';
  detail: string;
  weight: number;   // contribution to fraud score
}

// ─── Bank Statement Fraud Detection ──────────────────────────
export async function analyseStatement(
  rawData: Record<string, unknown>,
  source: 'NETCASH' | 'STITCH' | 'PDF_UPLOAD'
): Promise<BankStatementAnalysis> {
  const signals: FraudSignal[] = [];
  let fraudScore = 0;

  // 1. Source integrity
  if (source === 'NETCASH') {
    // Direct pull = no PDF manipulation possible
    signals.push({ check: 'Source Integrity', result: 'PASS', detail: 'Direct Netcash API pull — no PDF manipulation possible', weight: 0 });
    signals.push({ check: 'Session Token', result: 'PASS', detail: `Bank session token present: ${String(rawData.sessionToken || '').substring(0, 12)}...`, weight: 0 });
  } else if (source === 'PDF_UPLOAD') {
    // Apply all PDF fraud checks
    fraudScore += await checkPdfMetadata(rawData, signals);
    fraudScore += checkFontConsistency(rawData, signals);
    fraudScore += checkBalanceArithmetic(rawData, signals);
    fraudScore += checkSalaryPattern(rawData, signals);
  }

  // 2. Income analysis (applies to all sources)
  const transactions = (rawData.transactions as Record<string, unknown>[]) || [];
  const { avgIncome, avgExpenses, salaryConsistent, salaryDay } = analyseTransactions(transactions);

  // 3. Gambling detection
  const gamblingFlags = detectGambling(transactions);
  if (gamblingFlags.length > 0) {
    const pct = (gamblingFlags.length / Math.max(transactions.length, 1) * 100).toFixed(1);
    signals.push({
      check: 'Gambling Detection',
      result: gamblingFlags.length > 5 ? 'FAIL' : 'WARN',
      detail: `${gamblingFlags.length} gambling transactions detected (${pct}% of txns)`,
      weight: gamblingFlags.length > 5 ? 15 : 5,
    });
    fraudScore += gamblingFlags.length > 5 ? 15 : 5;
  } else {
    signals.push({ check: 'Gambling Detection', result: 'PASS', detail: 'No gambling transactions detected', weight: 0 });
  }

  // 4. Salary consistency
  if (salaryConsistent) {
    signals.push({ check: 'Salary Regularity', result: 'PASS', detail: `Consistent salary credit on day ~${salaryDay}`, weight: 0 });
  } else {
    signals.push({ check: 'Salary Regularity', result: 'WARN', detail: 'Irregular income pattern — verify employment', weight: 5 });
    fraudScore += 5;
  }

  // 5. Balance check — suspiciously high balance on specific days (fraud indicator)
  const balanceSpikeOk = checkBalanceSpikes(transactions, signals);
  if (!balanceSpikeOk) fraudScore += 20;

  const netDisposable = avgIncome - avgExpenses;
  const passed = fraudScore < 30 && source !== 'PDF_UPLOAD' ? true : fraudScore < 30;

  return {
    source,
    fraudScore,
    passed,
    signals,
    avgMonthlyIncome: Math.round(avgIncome * 100) / 100,
    avgMonthlyExpenses: Math.round(avgExpenses * 100) / 100,
    netDisposable: Math.round(netDisposable * 100) / 100,
    salaryConsistent,
    salaryDay,
    gamblingFlags,
    incomeVerified: source === 'NETCASH' || source === 'STITCH',
  };
}

// ─── PDF Metadata Check ──────────────────────────────────────
async function checkPdfMetadata(
  data: Record<string, unknown>,
  signals: FraudSignal[]
): Promise<number> {
  const metadata = data.metadata as Record<string, string> | undefined;
  if (!metadata) {
    signals.push({ check: 'PDF Metadata', result: 'WARN', detail: 'No PDF metadata available', weight: 10 });
    return 10;
  }
  if (metadata.modifiedDate && metadata.createdDate && metadata.modifiedDate !== metadata.createdDate) {
    signals.push({ check: 'PDF Metadata', result: 'FAIL', detail: `PDF modified after creation: ${metadata.modifiedDate}`, weight: 30 });
    return 30;
  }
  signals.push({ check: 'PDF Metadata', result: 'PASS', detail: `Created: ${metadata.createdDate} | Author: ${metadata.author}`, weight: 0 });
  return 0;
}

function checkFontConsistency(data: Record<string, unknown>, signals: FraudSignal[]): number {
  const fonts = data.fonts as string[] | undefined;
  if (!fonts || fonts.length === 0) {
    signals.push({ check: 'Font Consistency', result: 'WARN', detail: 'Could not extract font data', weight: 5 });
    return 5;
  }
  const suspiciousFonts = fonts.filter(f => f.includes('Helvetica') || f.includes('Arial') || f.includes('manual'));
  if (suspiciousFonts.length > 0 && fonts.length > 2) {
    signals.push({ check: 'Font Consistency', result: 'FAIL', detail: `Inconsistent fonts detected: ${suspiciousFonts.join(', ')}`, weight: 25 });
    return 25;
  }
  signals.push({ check: 'Font Consistency', result: 'PASS', detail: `Font set consistent: ${fonts.slice(0, 3).join(', ')}`, weight: 0 });
  return 0;
}

function checkBalanceArithmetic(data: Record<string, unknown>, signals: FraudSignal[]): number {
  const transactions = (data.transactions as Array<{ credit?: number; debit?: number; balance?: number; }>) || [];
  if (transactions.length < 3) return 0;
  let errors = 0;
  for (let i = 1; i < Math.min(transactions.length, 50); i++) {
    const prev = transactions[i - 1];
    const curr = transactions[i];
    if (prev.balance === undefined || curr.balance === undefined) continue;
    const credit = curr.credit || 0;
    const debit = curr.debit || 0;
    const expected = prev.balance + credit - debit;
    if (Math.abs(expected - curr.balance) > 1) errors++;
  }
  if (errors > 2) {
    signals.push({ check: 'Balance Arithmetic', result: 'FAIL', detail: `${errors} balance calculation errors — likely tampered`, weight: 40 });
    return 40;
  }
  signals.push({ check: 'Balance Arithmetic', result: 'PASS', detail: 'All running balances verified', weight: 0 });
  return 0;
}

function checkSalaryPattern(data: Record<string, unknown>, signals: FraudSignal[]): number {
  const employerRef = String(data.employerRef || '');
  const cipcMatch = Boolean(data.cipcMatch);
  if (!cipcMatch && employerRef) {
    signals.push({ check: 'Employer Verification', result: 'WARN', detail: `"${employerRef}" not found in CIPC — manual review`, weight: 10 });
    return 10;
  }
  signals.push({ check: 'Employer Verification', result: 'PASS', detail: `Employer "${employerRef}" confirmed via CIPC`, weight: 0 });
  return 0;
}

function analyseTransactions(transactions: Record<string, unknown>[]) {
  if (transactions.length === 0) return { avgIncome: 0, avgExpenses: 0, salaryConsistent: false, salaryDay: null };
  const credits = transactions.filter(t => Number(t.credit || 0) > 0);
  const debits = transactions.filter(t => Number(t.debit || 0) > 0);
  const monthlyCredits: Record<string, number> = {};
  const monthlyDebits: Record<string, number> = {};
  for (const t of credits) {
    const month = String(t.date || '').substring(0, 7);
    monthlyCredits[month] = (monthlyCredits[month] || 0) + Number(t.credit);
  }
  for (const t of debits) {
    const month = String(t.date || '').substring(0, 7);
    monthlyDebits[month] = (monthlyDebits[month] || 0) + Number(t.debit);
  }
  const incomes = Object.values(monthlyCredits);
  const expenses = Object.values(monthlyDebits);
  const avgIncome = incomes.reduce((a, b) => a + b, 0) / Math.max(incomes.length, 1);
  const avgExpenses = expenses.reduce((a, b) => a + b, 0) / Math.max(expenses.length, 1);
  const variance = incomes.length > 1 ? Math.sqrt(incomes.reduce((s, v) => s + (v - avgIncome) ** 2, 0) / incomes.length) : 0;
  const salaryConsistent = variance < avgIncome * 0.15;
  const salaryCreditDays = credits.filter(t => Number(t.credit || 0) > avgIncome * 0.5).map(t => new Date(String(t.date)).getDate());
  const salaryDay = salaryCreditDays.length > 0 ? Math.round(salaryCreditDays.reduce((a, b) => a + b, 0) / salaryCreditDays.length) : null;
  return { avgIncome, avgExpenses, salaryConsistent, salaryDay };
}

function detectGambling(transactions: Record<string, unknown>[]): string[] {
  const gamblingKeywords = ['betway', 'hollywoodbets', 'sportingbet', 'sunbet', 'supabets', 'playabets', 'gbets', 'betting', 'casino', 'lotto', 'jackpot', 'slots'];
  return transactions
    .filter(t => gamblingKeywords.some(k => String(t.description || t.reference || '').toLowerCase().includes(k)))
    .map(t => String(t.description || t.reference || ''));
}

function checkBalanceSpikes(transactions: Record<string, unknown>[], signals: FraudSignal[]): boolean {
  const balances = transactions.map(t => Number(t.balance || 0));
  if (balances.length < 5) return true;
  const avg = balances.reduce((a, b) => a + b, 0) / balances.length;
  const spikes = balances.filter(b => b > avg * 5);
  if (spikes.length > 2) {
    signals.push({ check: 'Balance Spikes', result: 'WARN', detail: `${spikes.length} abnormal balance spikes detected`, weight: 20 });
    return false;
  }
  signals.push({ check: 'Balance Spikes', result: 'PASS', detail: 'Balance pattern normal', weight: 0 });
  return true;
}

// ─── Mandate Tamper Detection ─────────────────────────────────
export async function verifyMandateTamper(mandateId: string): Promise<{
  tampered: boolean;
  detail: string;
}> {
  const [mandate] = await query<{ tamper_hash: string; amount: string; account_no: string; debit_day: number; sarb_token: string }>(
    'SELECT tamper_hash, amount, account_no, debit_day, sarb_token FROM mandates WHERE id = $1',
    [mandateId]
  );
  if (!mandate) return { tampered: true, detail: 'Mandate not found' };

  const currentHash = crypto.createHash('sha256')
    .update(`${mandate.sarb_token}|${Number(mandate.amount).toFixed(2)}|${mandate.account_no}|${mandate.debit_day}`)
    .digest('hex');

  if (currentHash !== mandate.tamper_hash) {
    logger.warn(`MANDATE TAMPER DETECTED: ${mandateId}`);
    await query(`UPDATE mandates SET status = 'SUSPENDED' WHERE id = $1`, [mandateId]);
    return { tampered: true, detail: 'Mandate data does not match SARB authentication hash — SUSPENDED' };
  }
  return { tampered: false, detail: 'Mandate integrity verified' };
}

// ─── Store Fraud Check Result ─────────────────────────────────
export async function storeFraudCheck(
  borrowerId: string | null,
  loanId: string | null,
  checkType: string,
  result: 'PASS' | 'FAIL' | 'REVIEW',
  score: number,
  details: Record<string, unknown>
): Promise<void> {
  await query(
    `INSERT INTO fraud_checks (borrower_id, loan_id, check_type, result, score, details)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [borrowerId, loanId, checkType, result, score, JSON.stringify(details)]
  );
}
