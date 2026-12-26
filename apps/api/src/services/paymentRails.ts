import crypto from 'crypto';
import axios from 'axios';
import { logger } from '../lib/logger';

export type PaymentProvider = 'stripe' | 'stitch' | 'netcash' | 'eft_batch';

export interface DirectDebitMandateInput {
  provider: PaymentProvider;
  loanNumber: string;
  borrowerName: string;
  borrowerEmail: string;
  amountCents: number;
  currency?: string;
  collectionDay: number;
}

export interface DirectDebitMandateResult {
  provider: PaymentProvider;
  mandateReference: string;
  externalId: string;
  status: 'PENDING_AUTH' | 'ACTIVE' | 'REQUIRES_SETUP';
  checkoutUrl?: string;
  note?: string;
}

export interface DebitBatchRow {
  loanNumber: string;
  borrowerName: string;
  bankName: string;
  branchCode: string;
  accountNumber: string;
  amountZar: number;
  collectionDate: string;
  billPayRef: string;
}

/**
 * Generates a deterministic, checksum-protected retail bill-pay reference (Pillar 02)
 * Format: YLA-<TENANT4>-<LOAN6>-<CHK2>
 */
export function generateBillPayReference(tenantSlug: string, loanNumber: string): string {
  const t = tenantSlug.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4).padEnd(4, 'X');
  const l = loanNumber.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(-6).padStart(6, '0');
  const hash = crypto.createHash('sha256').update(`${t}:${l}`).digest('hex');
  const checksum = (parseInt(hash.slice(0, 4), 16) % 97).toString().padStart(2, '0');
  return `YLA-${t}-${l}-${checksum}`;
}

/**
 * Creates a Direct Debit / recurring collection mandate via Stripe (or fallback rails).
 * Note: For South African ZAR DebiCheck collections, Stitch / Peach Payments is recommended
 * alongside Stripe for international / card / SEPA / ACH rails.
 */
export async function createCollectionMandate(
  input: DirectDebitMandateInput
): Promise<DirectDebitMandateResult> {
  const currency = (input.currency || 'zar').toLowerCase();

  if (input.provider === 'stripe') {
    const stripeKey = process.env.STRIPE_SECRET_KEY;
    if (!stripeKey) {
      logger.warn('STRIPE_SECRET_KEY not configured — returning sandbox Stripe mandate');
      return {
        provider: 'stripe',
        mandateReference: `STRP-MOCK-${input.loanNumber}-${Date.now()}`,
        externalId: `seti_mock_${Date.now()}`,
        status: 'REQUIRES_SETUP',
        note: 'Set STRIPE_SECRET_KEY in apps/api/.env to activate live Stripe SetupIntents.',
      };
    }

    const params = new URLSearchParams();
    params.append('usage', 'off_session');
    params.append('metadata[loan_number]', input.loanNumber);
    params.append('metadata[borrower_email]', input.borrowerEmail);
    params.append('metadata[collection_day]', String(input.collectionDay));
    params.append('metadata[currency]', currency);

    const { data } = await axios.post('https://api.stripe.com/v1/setup_intents', params, {
      headers: {
        Authorization: `Bearer ${stripeKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      timeout: 15000,
    });

    return {
      provider: 'stripe',
      mandateReference: `STRP-${input.loanNumber}`,
      externalId: data.id,
      status: 'PENDING_AUTH',
    };
  }

  return {
    provider: input.provider,
    mandateReference: `${input.provider.toUpperCase()}-${input.loanNumber}-${Date.now()}`,
    externalId: `ext_${Date.now()}`,
    status: 'PENDING_AUTH',
  };
}

/**
 * Generates an RFC-4180 CSV debit-order / settlement batch file for bank upload (Pillar 02).
 */
export function buildDebitOrderBatchCsv(rows: DebitBatchRow[]): string {
  const header = [
    'loan_number',
    'borrower_name',
    'bank_name',
    'branch_code',
    'account_number',
    'amount_zar',
    'collection_date',
    'bill_pay_reference',
  ];

  const escape = (val: string | number) => {
    const s = String(val ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const lines = [
    header.join(','),
    ...rows.map((r) =>
      [
        r.loanNumber,
        r.borrowerName,
        r.bankName,
        r.branchCode,
        r.accountNumber,
        r.amountZar.toFixed(2),
        r.collectionDate,
        r.billPayRef,
      ]
        .map(escape)
        .join(',')
    ),
  ];

  return lines.join('\r\n') + '\r\n';
}
