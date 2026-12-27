/**
 * South African National Credit Act (NCA Reg 42) — Automatic Product Classification & Fee Engine
 * Auto-classifies Short-Term vs. Unsecured Credit based on principal amount & repayment term.
 */

export type NcaProductClass = 'SHORT_TERM_CREDIT' | 'UNSECURED_CREDIT';

export interface NcaLoanQuote {
  productClass: NcaProductClass;
  productLabel: string;
  securityType: 'UNSECURED';
  principalZar: number;
  termMonths: number;
  interestRateLabel: string;
  initiationFeeZar: number;
  monthlyServiceFeeZar: number;
  monthlyInstalmentZar: number;
  totalRepayableZar: number;
  totalCostOfCreditZar: number;
}

const VAT_RATE = 1.15;
const SERVICE_FEE_MONTHLY = 69.0; // NCA Reg 44 cap (incl. VAT)

export function classifyAndQuoteNcaLoan(
  principalZar: number,
  termMonths: number,
  isRepeatBorrowerSameYear = false
): NcaLoanQuote {
  const principal = Math.max(0, Number(principalZar) || 0);
  const months = Math.max(1, Math.round(Number(termMonths) || 1));

  // NCA Reg 39/42: Short-Term Credit <= R8,000 AND <= 6 months
  const isShortTerm = principal <= 8000 && months <= 6;

  // Initiation Fee: R165 + 10% of amount over R1,000, capped at R1,050 excl. VAT (R1,207.50 incl. VAT)
  const rawInit = principal > 0 ? 165 + Math.max(0, principal - 1000) * 0.1 : 0;
  const cappedInitExclVat = Math.min(rawInit, 1050);
  const initiationFeeZar = Math.min(cappedInitExclVat * VAT_RATE, principal * 0.15);

  if (isShortTerm) {
    const monthlyRate = isRepeatBorrowerSameYear ? 0.03 : 0.05; // 5% pm first loan, 3% pm subsequent
    const totalInterest = principal * monthlyRate * months;
    const totalServiceFees = SERVICE_FEE_MONTHLY * months;
    const totalRepayableZar = principal + initiationFeeZar + totalInterest + totalServiceFees;
    const monthlyInstalmentZar = totalRepayableZar / months;

    return {
      productClass: 'SHORT_TERM_CREDIT',
      productLabel: months === 1 ? 'Short-Term Single-Instalment (NCA Reg 42)' : `Short-Term ${months}-Month Credit (NCA Reg 42)`,
      securityType: 'UNSECURED',
      principalZar: principal,
      termMonths: months,
      interestRateLabel: `${(monthlyRate * 100).toFixed(0)}% per month (NCA cap)`,
      initiationFeeZar,
      monthlyServiceFeeZar: SERVICE_FEE_MONTHLY,
      monthlyInstalmentZar,
      totalRepayableZar,
      totalCostOfCreditZar: totalRepayableZar - principal,
    };
  }

  // Unsecured Credit Transaction (> R8,000 OR > 6 months): Repo + 21% p.a. (~28.75% p.a. max)
  const annualRate = 0.2875;
  const monthlyRate = annualRate / 12;
  const financedPrincipal = principal + initiationFeeZar;
  const factor = Math.pow(1 + monthlyRate, months);
  const amortisedBase = financedPrincipal * ((monthlyRate * factor) / (factor - 1));
  const monthlyInstalmentZar = amortisedBase + SERVICE_FEE_MONTHLY;
  const totalRepayableZar = monthlyInstalmentZar * months;

  return {
    productClass: 'UNSECURED_CREDIT',
    productLabel: `Unsecured Instalment Loan · ${months} Months (NCA Reg 42)`,
    securityType: 'UNSECURED',
    principalZar: principal,
    termMonths: months,
    interestRateLabel: `${(annualRate * 100).toFixed(2)}% p.a. (Repo + 21% cap)`,
    initiationFeeZar,
    monthlyServiceFeeZar: SERVICE_FEE_MONTHLY,
    monthlyInstalmentZar,
    totalRepayableZar,
    totalCostOfCreditZar: totalRepayableZar - principal,
  };
}
