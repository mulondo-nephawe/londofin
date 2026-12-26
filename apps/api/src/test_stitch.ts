import axios from 'axios';
import 'dotenv/config';
import { queryOne, query } from './db/client';
import { logger } from './lib/logger';
import { exchangeStitchCode, executeStitchCollection } from './services/stitch';

async function runStitchTest() {
  logger.info('🚀 Starting Stitch LinkPay Integration Verification...');

  // 1. Fetch a borrower and active loan from the database
  const borrower = await queryOne<Record<string, any>>(
    'SELECT id FROM borrowers LIMIT 1'
  );
  if (!borrower) {
    logger.error('❌ Test failed: No borrower found in the database. Run E2E test first.');
    return;
  }

  const loan = await queryOne<Record<string, any>>(
    'SELECT id FROM loans WHERE borrower_id = $1 LIMIT 1',
    [borrower.id]
  );
  if (!loan) {
    logger.error('❌ Test failed: No active loan found for borrower.');
    return;
  }

  logger.info(`Borrower ID: ${borrower.id}`);
  logger.info(`Loan ID: ${loan.id}`);

  // 2. Test exchangeStitchCode (bank connection link)
  logger.info('\n[1] Testing Stitch LinkPay Authorization & Account Token Exchange...');
  const linkResult = await exchangeStitchCode({
    loanId: loan.id,
    borrowerId: borrower.id,
    authorizationCode: 'mock_auth_code_982347',
    redirectUri: 'http://localhost:3002/stitch-callback'
  });

  if (linkResult.success && linkResult.paymentToken) {
    logger.info('✓ Stitch account linking OAuth flow simulation PASSED!');
    logger.info(`Payment Token: ${linkResult.paymentToken}`);
    logger.info(`Consent ID: ${linkResult.consentId}`);
    logger.info(`Linked Bank: ${linkResult.bankName} (Acc: ${linkResult.accountNo})`);
  } else {
    logger.error('❌ Stitch account linking OAuth flow simulation FAILED.');
    return;
  }

  // 3. Fetch the newly created Stitch mandate from DB
  const mandate = await queryOne<Record<string, any>>(
    "SELECT * FROM mandates WHERE loan_id = $1 AND payment_method = 'STITCH_LINKPAY' ORDER BY created_at DESC LIMIT 1",
    [loan.id]
  );
  if (!mandate) {
    logger.error('❌ Test failed: Mandate record was not written to database.');
    return;
  }
  logger.info(`✓ Successfully retrieved Stitch mandate from DB: ${mandate.id}`);

  // 4. Test executeStitchCollection (GraphQL repayment pull)
  logger.info('\n[2] Testing Stitch LinkPay Variable Recurring Payment Collection...');
  const collectionResult = await executeStitchCollection({
    mandateId: mandate.id,
    amount: 350.00,
    reference: 'TEST-STITCH-REPAY-1'
  });

  if (collectionResult.success && collectionResult.status === 'SUCCESS') {
    logger.info('✓ Stitch LinkPay VRP collection simulation PASSED!');
    logger.info(`Stitch Transaction ID: ${collectionResult.transactionId}`);
  } else {
    logger.error(`❌ Stitch LinkPay VRP collection simulation FAILED: ${collectionResult.message}`);
    return;
  }

  // 5. Verify audit log entry
  const log = await queryOne<Record<string, any>>(
    "SELECT * FROM audit_log WHERE action = 'STITCH_COLLECTION_EXECUTED' ORDER BY created_at DESC LIMIT 1"
  );
  if (log) {
    logger.info(`✓ Found payment audit log: ${log.action}`);
  } else {
    logger.warn('⚠️ Warning: Audit log entry not found.');
  }

  logger.info('\n🎉 ALL STITCH LINKPAY INTEGRATION TESTS COMPLETED SUCCESSFULLY! 🎉');
}

runStitchTest().catch(err => {
  logger.error('❌ Stitch test suite failed', err);
  process.exit(1);
});
