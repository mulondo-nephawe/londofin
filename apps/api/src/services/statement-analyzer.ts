import zlib from 'zlib';

export interface StatementFlag {
  category: 'GAMBLING' | 'UNPAID_DEBIT' | 'DISCRETIONARY' | 'EXISTING_DEBT';
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  label: string;
  occurrences: number;
  estimatedTotalZar: number;
  matches: string[];
}

export interface StatementAnalysisResult {
  meritScore: number; // 0 - 100
  meritGrade: 'A' | 'B' | 'C' | 'D';
  recommendation: 'APPROVE' | 'MANUAL_REVIEW' | 'DECLINE';
  detectedMonthlyIncomeZar: number | null;
  detectedExistingDebtZar: number;
  gamblingSpendZar: number;
  gamblingCount: number;
  unpaidDebitCount: number;
  discretionaryCount: number;
  maxRecommendedLoanZar: number;
  flags: StatementFlag[];
  analysedAt: string;
  fileName: string;
}

const GAMBLING_PATTERNS = [
  'BETWAY',
  'HOLLYWOODBETS',
  'HOLLYWOOD BETS',
  'SUPABETS',
  'LOTTOSTAR',
  'PLAYABETS',
  'YESPLAY',
  'SUNBET',
  '10BET',
  'GBETS',
  'SPORTINGBET',
  'BET.CO.ZA',
  'CASINO',
  'WORLD SPORTS BETTING',
  'WSB ',
  'ITHUBA',
  'LOTTOLAND',
];

const UNPAID_PATTERNS = [
  'UNPAID',
  'RETURNED DEBIT',
  'INSUFFICIENT FUNDS',
  'HONOURING FEE',
  'UNPAID ITEM',
  'DEBIT ORDER REVERSAL',
  'DISHONOURED',
  'BOUNCED',
];

const DISCRETIONARY_PATTERNS = [
  'TOPS AT SPAR',
  'LIQUOR',
  'BOTTLE STORE',
  'CHECKERS LIQUOR',
  'PNP LIQUOR',
  'NIGHTCLUB',
  'TAVERN',
  'BAR LOUNGE',
  'UBER EATS',
  'MR D FOOD',
];

const EXISTING_DEBT_PATTERNS = [
  'CAPFIN',
  'AFRICAN BANK',
  'BAYPORT',
  'DIRECTAXIS',
  'FINCHOICE',
  'WONGA',
  'BARKO',
  'ATLAS FINANCE',
  'IZWE',
  'DEBICHECK',
  'LOAN REPAYMENT',
];

const INCOME_PATTERNS = [
  'SALARY',
  'PAYROLL',
  'WAGES',
  'NET PAY',
  'NET SALARY',
  'SASSA',
  'GRANT',
  'COMMISSION PAYOUT',
];

/** Extract readable ASCII/UTF-8 text from PDF (including FlateDecode streams), CSV, or plain text buffers */
export function extractTextFromDocument(buffer: Buffer, mimeType = '', fileName = ''): string {
  const lowerName = fileName.toLowerCase();
  if (mimeType.includes('text') || lowerName.endsWith('.csv') || lowerName.endsWith('.txt')) {
    return buffer.toString('utf8');
  }

  // Lightweight zero-dependency PDF stream text extractor (works on Vercel serverless)
  const rawLatin = buffer.toString('latin1');
  const chunks: string[] = [];

  // 1. Extract plain parenthesized PDF strings outside compressed streams
  const plainMatches = rawLatin.match(/\(([^()\\]{3,160})\)/g);
  if (plainMatches) {
    chunks.push(plainMatches.map((m) => m.slice(1, -1)).join(' '));
  }

  // 2. Inflate FlateDecode streams inside PDF
  const streamRegex = /stream[\r\n]+([\s\S]*?)[\r\n]+endstream/g;
  let match: RegExpExecArray | null;
  let streamCount = 0;
  while ((match = streamRegex.exec(rawLatin)) !== null && streamCount < 40) {
    streamCount++;
    try {
      const streamBuf = Buffer.from(match[1], 'latin1');
      const inflated = zlib.inflateSync(streamBuf).toString('latin1');
      const textParts = inflated.match(/\(([^()\\]{2,160})\)/g);
      if (textParts) {
        chunks.push(textParts.map((t) => t.slice(1, -1)).join(' '));
      } else {
        chunks.push(inflated.replace(/[^\x20-\x7E\r\n]/g, ' '));
      }
    } catch {
      // Non-Flate stream (e.g., image/font) — skip cleanly
    }
  }

  return chunks.join('\n').replace(/\s+/g, ' ').trim();
}

/** Extract numeric ZAR amounts near a matched keyword */
function extractAmountsNear(upperText: string, keyword: string): number[] {
  const amounts: number[] = [];
  let idx = upperText.indexOf(keyword);
  let guard = 0;
  while (idx !== -1 && guard < 25) {
    guard++;
    const snippet = upperText.slice(Math.max(0, idx - 25), Math.min(upperText.length, idx + 85));
    const numMatch = snippet.match(/(?:R\s*|ZAR\s*)?(\d{1,3}(?:[,\s]\d{3})*(?:\.\d{2})|\d+(?:\.\d{2}))/);
    if (numMatch) {
      const parsed = Number(numMatch[1].replace(/[,\s]/g, ''));
      if (!Number.isNaN(parsed) && parsed > 0 && parsed < 500000) {
        amounts.push(parsed);
      }
    }
    idx = upperText.indexOf(keyword, idx + keyword.length);
  }
  return amounts;
}

/**
 * Analyse an uploaded South African bank statement or payslip for:
 *  - Income detection
 *  - Gambling flags (Betway, Hollywoodbets, Lottostar, etc.)
 *  - Unpaid / returned debit orders
 *  - Non-essential / discretionary spend
 *  - Existing micro-lender obligations
 *  - 0–100 Creditworthiness Merit Score & Max Recommended Loan Amount
 */
export function analyzeBankStatementBuffer(
  buffer: Buffer,
  options: { mimeType?: string; fileName?: string; declaredMonthlyNet?: number }
): StatementAnalysisResult {
  const text = extractTextFromDocument(buffer, options.mimeType, options.fileName);
  const upper = text.toUpperCase();

  const flags: StatementFlag[] = [];

  // 1. Gambling scan
  const gamblingMatches: string[] = [];
  let gamblingCount = 0;
  let gamblingSpendZar = 0;
  for (const kw of GAMBLING_PATTERNS) {
    const amts = extractAmountsNear(upper, kw);
    const occurrences = upper.split(kw).length - 1;
    if (occurrences > 0) {
      gamblingCount += occurrences;
      gamblingMatches.push(kw);
      gamblingSpendZar += amts.reduce((a, b) => a + b, 0);
    }
  }
  if (gamblingCount > 0) {
    flags.push({
      category: 'GAMBLING',
      severity: gamblingCount >= 3 || gamblingSpendZar >= 1000 ? 'HIGH' : 'MEDIUM',
      label: `Gambling activity detected (${gamblingCount} transaction${gamblingCount > 1 ? 's' : ''})`,
      occurrences: gamblingCount,
      estimatedTotalZar: Math.round(gamblingSpendZar * 100) / 100,
      matches: gamblingMatches.slice(0, 6),
    });
  }

  // 2. Unpaid / returned debit orders scan
  const unpaidMatches: string[] = [];
  let unpaidDebitCount = 0;
  for (const kw of UNPAID_PATTERNS) {
    const occurrences = upper.split(kw).length - 1;
    if (occurrences > 0) {
      unpaidDebitCount += occurrences;
      unpaidMatches.push(kw);
    }
  }
  if (unpaidDebitCount > 0) {
    flags.push({
      category: 'UNPAID_DEBIT',
      severity: unpaidDebitCount >= 2 ? 'HIGH' : 'MEDIUM',
      label: `Returned / unpaid debit orders (${unpaidDebitCount} occurrence${unpaidDebitCount > 1 ? 's' : ''})`,
      occurrences: unpaidDebitCount,
      estimatedTotalZar: 0,
      matches: unpaidMatches.slice(0, 5),
    });
  }

  // 3. Discretionary / non-essential spend scan
  const discMatches: string[] = [];
  let discretionaryCount = 0;
  let discretionaryTotal = 0;
  for (const kw of DISCRETIONARY_PATTERNS) {
    const occurrences = upper.split(kw).length - 1;
    if (occurrences > 0) {
      discretionaryCount += occurrences;
      discMatches.push(kw);
      discretionaryTotal += extractAmountsNear(upper, kw).reduce((a, b) => a + b, 0);
    }
  }
  if (discretionaryCount >= 3) {
    flags.push({
      category: 'DISCRETIONARY',
      severity: 'LOW',
      label: `Elevated non-essential / lifestyle spend (${discretionaryCount} transactions)`,
      occurrences: discretionaryCount,
      estimatedTotalZar: Math.round(discretionaryTotal * 100) / 100,
      matches: discMatches.slice(0, 5),
    });
  }

  // 4. Existing lender debt scan
  const debtMatches: string[] = [];
  let debtCount = 0;
  let detectedExistingDebtZar = 0;
  for (const kw of EXISTING_DEBT_PATTERNS) {
    const occurrences = upper.split(kw).length - 1;
    if (occurrences > 0) {
      debtCount += occurrences;
      debtMatches.push(kw);
      detectedExistingDebtZar += extractAmountsNear(upper, kw).reduce((a, b) => a + b, 0);
    }
  }
  if (debtCount > 0) {
    flags.push({
      category: 'EXISTING_DEBT',
      severity: debtCount >= 3 ? 'MEDIUM' : 'LOW',
      label: `Existing credit / micro-lender obligations detected (${debtCount})`,
      occurrences: debtCount,
      estimatedTotalZar: Math.round(detectedExistingDebtZar * 100) / 100,
      matches: debtMatches.slice(0, 5),
    });
  }

  // 5. Income detection
  const incomeAmounts: number[] = [];
  for (const kw of INCOME_PATTERNS) {
    incomeAmounts.push(...extractAmountsNear(upper, kw));
  }
  const detectedMonthlyIncomeZar =
    incomeAmounts.length > 0
      ? Math.round(Math.max(...incomeAmounts) * 100) / 100
      : options.declaredMonthlyNet || null;

  // 6. Compute 0–100 Institutional Merit Score
  let score = 100;
  if (gamblingCount >= 3 || gamblingSpendZar >= 1500) score -= 35;
  else if (gamblingCount > 0) score -= 20;

  if (unpaidDebitCount >= 2) score -= 30;
  else if (unpaidDebitCount === 1) score -= 18;

  if (discretionaryCount >= 5) score -= 12;
  else if (discretionaryCount >= 3) score -= 6;

  const baseIncome = detectedMonthlyIncomeZar || options.declaredMonthlyNet || 0;
  if (baseIncome > 0 && detectedExistingDebtZar / baseIncome > 0.45) {
    score -= 15;
  }

  score = Math.max(0, Math.min(100, Math.round(score)));

  const meritGrade: 'A' | 'B' | 'C' | 'D' =
    score >= 80 ? 'A' : score >= 60 ? 'B' : score >= 40 ? 'C' : 'D';
  const recommendation: 'APPROVE' | 'MANUAL_REVIEW' | 'DECLINE' =
    score >= 70 ? 'APPROVE' : score >= 45 ? 'MANUAL_REVIEW' : 'DECLINE';

  // Conservative max recommended loan based on income & merit score
  const multiplier = meritGrade === 'A' ? 0.5 : meritGrade === 'B' ? 0.35 : meritGrade === 'C' ? 0.2 : 0;
  const maxRecommendedLoanZar = Math.min(25000, Math.round((baseIncome * multiplier) / 100) * 100);

  return {
    meritScore: score,
    meritGrade,
    recommendation,
    detectedMonthlyIncomeZar,
    detectedExistingDebtZar: Math.round(detectedExistingDebtZar * 100) / 100,
    gamblingSpendZar: Math.round(gamblingSpendZar * 100) / 100,
    gamblingCount,
    unpaidDebitCount,
    discretionaryCount,
    maxRecommendedLoanZar,
    flags,
    analysedAt: new Date().toISOString(),
    fileName: options.fileName || 'statement.pdf',
  };
}
