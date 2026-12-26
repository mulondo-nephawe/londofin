import 'dotenv/config';
import { query, queryOne } from './db/client';
import { createTt1Mandate } from './services/integrations';
import { verifyMandateTamper } from './services/fraud';
import { logger } from './lib/logger';

async function runTest() {
  logger.info('🚀 Starting DebiCheck End-to-End Integration Test...');

  try {
    // 1. Ensure a borrower exists or create a test one
    let borrower = await queryOne<Record<string, any>>(
      "SELECT * FROM borrowers WHERE id_number = '8803125000084'"
    );

    if (!borrower) {
      logger.info('Creating a mock test borrower...');
      const [newBorrower] = await query<Record<string, any>>(
        `INSERT INTO borrowers (
          id_number, first_names, surname, mobile, email,
          monthly_net, monthly_gross, monthly_expenses, existing_debt_pm,
          dha_verified, dha_verified_at, dha_reference, dc_status
        ) VALUES (
          '8803125000084', 'Sipho', 'Mthembu', '+27821234567', 'sipho@example.co.za',
          15000, 20000, 4000, 1000,
          true, NOW(), 'DHA-REF-MOCK', 'NONE'
        ) RETURNING *`
      );
      borrower = newBorrower;
      logger.info(`Test borrower created with ID: ${borrower.id}`);
    } else {
      logger.info(`Using existing test borrower: ${borrower.first_names} ${borrower.surname}`);
    }

    // 2. Ensure an approved loan exists or create one
    let loan = await queryOne<Record<string, any>>(
      `SELECT * FROM loans WHERE borrower_id = $1 AND loan_status = 'APPROVED' LIMIT 1`,
      [borrower.id]
    );

    if (!loan) {
      logger.info('Creating a mock approved loan application...');
      const loanRef = `LMP-TEST-${Date.now().toString().slice(-6)}`;
      const [newLoan] = await query<Record<string, any>>(
        `INSERT INTO loans (
          borrower_id, loan_ref, principal_amount, interest_rate_pa, term_months,
          loan_purpose, debit_day, instalment_amount, outstanding_balance,
          initiation_fee, service_fee_pm, loan_status, open_date, contract_hash
        ) VALUES (
          $1, $2, 10000, 29.5, 12,
          'Personal Use', 25, 1012.50, 10000,
          700.00, 69.00, 'APPROVED', CURRENT_DATE, 'mock_contract_hash_123456'
        ) RETURNING *`,
        [borrower.id, loanRef]
      );
      loan = newLoan;
      logger.info(`Test loan created with Reference: ${loan.loan_ref}`);
    } else {
      logger.info(`Using existing approved loan: ${loan.loan_ref}`);
    }

    // 3. Create DebiCheck mandate (TT1)
    logger.info('Step A: Initiating TT1 DebiCheck mandate...');
    const mandateRequest = {
      loanId: String(loan.id),
      borrowerId: String(borrower.id),
      amount: Number(loan.instalment_amount),
      debitDay: Number(loan.debit_day),
      bankAccountNo: '1234567890',
      bankBranchCode: '250655',
      bankName: 'Standard Bank',
      consumerPhone: String(borrower.mobile),
    };

    const mandateRes = await createTt1Mandate(mandateRequest);
    logger.info(`Mandate initiation result: ${JSON.stringify(mandateRes)}`);

    if (!mandateRes.success || !mandateRes.netcashRef) {
      throw new Error('Mandate creation failed');
    }

    // 4. Verify PENDING state in Database
    const mandateDb = await queryOne<Record<string, any>>(
      'SELECT * FROM mandates WHERE netcash_ref = $1',
      [mandateRes.netcashRef]
    );
    if (!mandateDb || mandateDb.status !== 'PENDING') {
      throw new Error(`Database check failed: Mandate not found or not in PENDING state (Status: ${mandateDb?.status})`);
    }
    logger.info('✓ Mandate registered in DB with status: PENDING');

    // 5. Simulate Borrower Bank Authentication (Webhook Callback)
    logger.info('Step B: Simulating customer bank authentication callback...');
    const authenticated = true;
    await query(
      `UPDATE mandates
       SET status = $1, authenticated_at = CASE WHEN $2 THEN NOW() ELSE NULL END
       WHERE netcash_ref = $3`,
      [authenticated ? 'AUTHENTICATED' : 'FAILED', authenticated, mandateRes.netcashRef]
    );
    logger.info('✓ Authentication webhook completed');

    // 6. Verify Mandate updated to AUTHENTICATED
    const mandateDbAuth = await queryOne<Record<string, any>>(
      'SELECT * FROM mandates WHERE netcash_ref = $1',
      [mandateRes.netcashRef]
    );
    if (!mandateDbAuth || mandateDbAuth.status !== 'AUTHENTICATED') {
      throw new Error(`Verification failed: Mandate status is not AUTHENTICATED (Status: ${mandateDbAuth?.status})`);
    }
    logger.info('✓ Mandate updated in DB to: AUTHENTICATED');

    // 7. Verify Mandate Integrity (Tamper Protection Hash Check)
    logger.info('Step C: Verifying Mandate Tamper-Proof Integrity...');
    const integrityRes = await verifyMandateTamper(mandateDbAuth.id);
    logger.info(`Integrity check details: ${JSON.stringify(integrityRes)}`);
    if (integrityRes.tampered) {
      throw new Error(`Integrity check failed: ${integrityRes.detail}`);
    }
    logger.info('✓ DebiCheck mandate integrity verified. Tamper protection check PASSED!');

    logger.info('🎉 ALL DEBICHECK TESTS PASSED SUCCESSFULLY! E2E integration verified.');
  } catch (err: any) {
    logger.error('❌ DebiCheck test failed:', err);
    process.exit(1);
  }

  process.exit(0);
}

runTest();
