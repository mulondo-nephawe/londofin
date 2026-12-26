import axios from 'axios';
import crypto from 'crypto';
import { query, queryOne } from '../db/client';
import { logger } from '../lib/logger';
import { auditLog } from './audit';

export interface StitchLinkAccountInput {
  loanId: string;
  borrowerId: string;
  authorizationCode: string;
  redirectUri: string;
}

export interface StitchCollectionInput {
  mandateId: string;
  amount: number;
  reference: string;
}

// ─── OAuth & Token Exchange for Stitch LinkPay ────────────────
export async function exchangeStitchCode(input: StitchLinkAccountInput): Promise<{
  success: boolean;
  paymentToken: string;
  consentId: string;
  bankName: string;
  accountNo: string;
}> {
  const { loanId, borrowerId, authorizationCode, redirectUri } = input;

  if (!process.env.STITCH_CLIENT_ID || !process.env.STITCH_CLIENT_SECRET) {
    logger.warn('STITCH_CLIENT_ID or STITCH_CLIENT_SECRET not set — simulating Stitch LinkPay token exchange');
    
    // Simulate successful link
    const paymentToken = `st_tok_${crypto.randomBytes(24).toString('hex')}`;
    const consentId = `st_con_${crypto.randomBytes(16).toString('hex')}`;
    const bankName = 'Capitec';
    const accountNo = `******${Math.floor(1000 + Math.random() * 9000)}`;

    await saveStitchMandate({
      loanId,
      borrowerId,
      paymentToken,
      consentId,
      bankName,
      accountNo,
      amount: 1000.00, // placeholder default limit
      debitDay: 25
    });

    return {
      success: true,
      paymentToken,
      consentId,
      bankName,
      accountNo
    };
  }

  try {
    // 1. Post to exchange authorization code for access token
    const tokenResponse = await axios.post(
      'https://secure.stitch.money/connect/token',
      new URLSearchParams({
        grant_type: 'authorization_code',
        code: authorizationCode,
        client_id: process.env.STITCH_CLIENT_ID,
        client_secret: process.env.STITCH_CLIENT_SECRET,
        redirect_uri: redirectUri
      }).toString(),
      {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
      }
    );

    const { access_token } = tokenResponse.data;
    
    // 2. Query Stitch GraphQL API to fetch the user's linked bank account details
    const gqlQuery = {
      query: `
        query GetLinkedAccountInfo {
          user {
            bankAccounts {
              id
              name
              accountNumber
              bank {
                name
              }
            }
          }
        }
      `
    };

    const infoResponse = await axios.post(
      'https://api.stitch.money/graphql',
      gqlQuery,
      {
        headers: {
          'Authorization': `Bearer ${access_token}`,
          'Content-Type': 'application/json'
        }
      }
    );

    const bankAccount = infoResponse.data?.data?.user?.bankAccounts?.[0];
    if (!bankAccount) {
      throw new Error('No bank account found on linked Stitch profile');
    }

    const bankName = bankAccount.bank?.name || 'Unknown Bank';
    const accountNumber = bankAccount.accountNumber || '******';
    const consentId = bankAccount.id;

    await saveStitchMandate({
      loanId,
      borrowerId,
      paymentToken: access_token,
      consentId,
      bankName,
      accountNo: accountNumber,
      amount: 0,
      debitDay: 1
    });

    return {
      success: true,
      paymentToken: access_token,
      consentId,
      bankName,
      accountNo: accountNumber
    };
  } catch (err: any) {
    logger.error('Stitch link code exchange failed', err.response?.data || err);
    throw new Error(`Stitch connection failed: ${err.message}`);
  }
}

// ─── Execute Collection Repayment ───────────────────────────
export async function executeStitchCollection(input: StitchCollectionInput): Promise<{
  success: boolean;
  transactionId: string;
  status: 'PENDING' | 'SUCCESS' | 'FAILED';
  message?: string;
}> {
  const { mandateId, amount, reference } = input;

  const mandate = await queryOne<Record<string, any>>(
    'SELECT * FROM mandates WHERE id = $1',
    [mandateId]
  );
  if (!mandate) {
    throw new Error('Mandate not found');
  }

  if (mandate.payment_method !== 'STITCH_LINKPAY') {
    throw new Error('This mandate is not configured for Stitch LinkPay');
  }

  if (!process.env.STITCH_CLIENT_ID || !process.env.STITCH_CLIENT_SECRET) {
    logger.warn(`STITCH_CLIENT_ID not set — simulating Stitch collection for mandate ${mandateId}`);
    
    const transactionId = `st_tx_${crypto.randomBytes(16).toString('hex')}`;
    
    await auditLog({
      entityType: 'payment',
      entityId: mandate.loan_id,
      action: 'STITCH_COLLECTION_EXECUTED',
      afterData: { mandateId, amount, transactionId, status: 'SUCCESS' }
    });

    return {
      success: true,
      transactionId,
      status: 'SUCCESS'
    };
  }

  try {
    // Run GraphQL debit payment mutation using the stored payment token
    const gqlMutation = {
      query: `
        mutation CreateLinkPayDebit($input: CreateDebitPaymentInput!) {
          createDebitPayment(input: $input) {
            payment {
              id
              status
            }
          }
        }
      `,
      variables: {
        input: {
          consentId: mandate.stitch_consent_id,
          amount: {
            quantity: String(amount),
            currency: 'ZAR'
          },
          reference
        }
      }
    };

    const response = await axios.post(
      'https://api.stitch.money/graphql',
      gqlMutation,
      {
        headers: {
          'Authorization': `Bearer ${mandate.stitch_payment_token}`,
          'Content-Type': 'application/json'
        }
      }
    );

    const paymentResult = response.data?.data?.createDebitPayment?.payment;
    if (!paymentResult) {
      const errorMsg = response.data?.errors?.[0]?.message || 'GraphQL Mutation rejected';
      throw new Error(errorMsg);
    }

    const transactionId = paymentResult.id;
    const status = paymentResult.status === 'Completed' ? 'SUCCESS' : 'PENDING';

    await auditLog({
      entityType: 'payment',
      entityId: mandate.loan_id,
      action: 'STITCH_COLLECTION_EXECUTED',
      afterData: { mandateId, amount, transactionId, status }
    });

    return {
      success: true,
      transactionId,
      status
    };
  } catch (err: any) {
    logger.error('Stitch LinkPay collection failed', err.response?.data || err);
    return {
      success: false,
      transactionId: '',
      status: 'FAILED',
      message: err.message || 'Stitch LinkPay execution failed'
    };
  }
}

// ─── Helper to Persist Mandate Record ───────────────────────
async function saveStitchMandate(data: {
  loanId: string;
  borrowerId: string;
  paymentToken: string;
  consentId: string;
  bankName: string;
  accountNo: string;
  amount: number;
  debitDay: number;
}) {
  const mandateRef = `STITCH-LINK-${Date.now()}`;
  
  // Construct tamper verification hash
  const payloadStr = `${data.paymentToken}|${data.amount.toFixed(2)}|${data.accountNo}|${data.debitDay}`;
  const tamperHash = crypto.createHash('sha256').update(payloadStr).digest('hex');

  await query(
    `INSERT INTO mandates (
      loan_id, borrower_id, netcash_ref, sarb_token, amount, debit_day,
      bank_name, account_no, branch_code, status, tamper_hash,
      payment_method, stitch_payment_token, stitch_consent_id
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
    [
      data.loanId,
      data.borrowerId,
      mandateRef,               // map ref to netcash_ref column
      data.consentId,           // map consentId to sarb_token
      data.amount,
      data.debitDay,
      data.bankName,
      data.accountNo,
      '000000',                 // placeholder branch code
      'AUTHENTICATED',          // LinkPay links are authenticated instantly
      tamperHash,
      'STITCH_LINKPAY',
      data.paymentToken,
      data.consentId
    ]
  );

  // Update loan to set debicheck_mandate (for references)
  await query(
    'UPDATE loans SET debicheck_mandate = $1, updated_at = NOW() WHERE id = $2',
    [mandateRef, data.loanId]
  );

  logger.info(`Stitch LinkPay Mandate saved: ${mandateRef} for loan ${data.loanId}`);
}
