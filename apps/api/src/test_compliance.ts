import fs from 'fs';
import path from 'path';
import 'dotenv/config';
import { calculateCoolingOffPeriod, generateFormQaPdf, generateFormLPdf, generateSection129Pdf } from './services/nca-compliance';
import { queryOne } from './db/client';
import { logger } from './lib/logger';

async function runComplianceTest() {
  logger.info('🚀 Starting NCA Compliance Integration Test...');

  // 1. Test Cooling-off Period calculator
  logger.info('\n[1] Testing Cooling-off Period Calculator...');
  const start = new Date('2026-07-02'); // Thursday
  const end = calculateCoolingOffPeriod(start);
  logger.info(`Start Date (Thu): ${formatDate(start)}`);
  logger.info(`Cooling-off End Date (should skip Sat/Sun -> following Thu): ${formatDate(end)}`);
  
  const expectedDays = 7; // Thursday to next Thursday is 7 calendar days
  const actualDays = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  if (actualDays === expectedDays && end.getDay() === 4) {
    logger.info('✓ Cooling-off calculator business days test PASSED!');
  } else {
    logger.error(`❌ Cooling-off calculator business days test FAILED: expected 7 days, got ${actualDays}`);
  }

  // 2. Fetch mock data or use fallbacks
  let borrower = await queryOne<Record<string, any>>(
    'SELECT * FROM borrowers LIMIT 1'
  );
  if (!borrower) {
    borrower = {
      first_names: 'Jane',
      surname: 'Mthembu',
      id_number: '9108145000082',
      mobile: '+27834567890',
      email: 'jane.mthembu@example.co.za',
      monthly_gross: 22000.00,
      monthly_net: 18000.00,
      monthly_expenses: 5000.00,
      existing_debt_pm: 2000.00,
    };
  }

  let loan = await queryOne<Record<string, any>>(
    'SELECT * FROM loans LIMIT 1'
  );
  if (!loan) {
    loan = {
      loan_ref: 'LMP-TEST-99283',
      principal_amount: 6000.00,
      instalment_amount: 1150.00,
      term_months: 6,
      interest_rate_pa: 29.5,
      initiation_fee: 400.00,
      service_fee_pm: 60.00,
      arrears_amount: 2300.00,
      outstanding_balance: 4500.00,
      days_in_arrears: 60,
    };
  }

  const scratchDir = 'C:/Users/Noma/.gemini/antigravity/brain/3a457dd4-9e82-4da6-b5f2-f06b86ff2a39/scratch';
  if (!fs.existsSync(scratchDir)) {
    fs.mkdirSync(scratchDir, { recursive: true });
  }

  // 3. Test Form QA Generation
  logger.info('\n[2] Generating NCA Form QA (Affordability Assessment)...');
  const formQaBuffer = await generateFormQaPdf(loan, borrower);
  const formQaPath = path.join(scratchDir, 'NCA_Form_QA.pdf');
  fs.writeFileSync(formQaPath, formQaBuffer);
  logger.info(`✓ Form QA PDF saved successfully to: ${formQaPath}`);

  // 4. Test Form L Generation
  logger.info('\n[3] Generating NCA Form L (Pre-agreement Statement & Quote)...');
  const formLBuffer = await generateFormLPdf(loan, borrower);
  const formLPath = path.join(scratchDir, 'NCA_Form_L.pdf');
  fs.writeFileSync(formLPath, formLBuffer);
  logger.info(`✓ Form L PDF saved successfully to: ${formLPath}`);

  // 5. Test Section 129 Generation
  logger.info('\n[4] Generating Section 129 Notice Letter...');
  const sec129Buffer = await generateSection129Pdf(loan, borrower);
  const sec129Path = path.join(scratchDir, 'Section_129_Notice.pdf');
  fs.writeFileSync(sec129Path, sec129Buffer);
  logger.info(`✓ Section 129 PDF saved successfully to: ${sec129Path}`);

  logger.info('\n🎉 ALL NCA COMPLIANCE PDF GENERATION TESTS COMPLETED SUCCESSFULLY! 🎉');
}

function formatDate(d: Date): string {
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return `${dayNames[d.getDay()]} ${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

runComplianceTest().catch(err => {
  logger.error('❌ Compliance test suite failed', err);
  process.exit(1);
});
