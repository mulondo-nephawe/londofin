import axios from 'axios';

const API_URL = 'http://localhost:3001';

async function runTestFlow() {
  console.log('=== STARTING LOANMASTER PRO FLOW TEST ===');

  try {
    // 1. LOGIN
    console.log('\n[1] Logging in...');
    const loginRes = await axios.post(`${API_URL}/api/auth/login`, {
      email: 'admin@loanmaster.co.za',
      password: 'Admin@2025!'
    });
    
    const token = loginRes.data.token;
    console.log('✅ Logged in successfully. Token obtained.');

    const client = axios.create({
      baseURL: API_URL,
      headers: {
        Authorization: `Bearer ${token}`
      }
    });

    // 2. CREATE BORROWER
    console.log('\n[2] Creating borrower (John Doe)...');
    const idNumber = '850707' + Math.floor(1000 + Math.random() * 9000) + '08' + Math.floor(Math.random() * 10);
    const borrowerPayload = {
      idNumber,
      firstName: 'John',
      surname: 'Doe',
      mobile: '+27821234567',
      email: 'john.doe@example.com',
      monthlyNet: 25000,
      monthlyGross: 30000,
      monthlyExpenses: 7000,
      existingDebtPm: 1500,
      employerName: 'Acme SA',
      employmentType: 'PERMANENT'
    };

    const borrowerRes = await client.post('/api/borrowers', borrowerPayload);
    const borrowerId = borrowerRes.data.borrowerId;
    console.log(`✅ Borrower created successfully. ID: ${borrowerId}`);
    console.log(`DHA Verification Result: ${borrowerRes.data.dhaVerified ? 'VERIFIED' : 'FAILED'}`);

    // 3. PULL BANK STATEMENTS
    console.log('\n[3] Pulling bank statements...');
    const statementRes = await client.post(`/api/borrowers/${borrowerId}/bank-statements`, {
      bankAccountNo: '1234567890',
      consentToken: 'mock_consent'
    });
    console.log('✅ Bank statements pulled and analyzed.');
    console.log(`Fraud check: ${statementRes.data.message}`);

    // 4. CREATE LOAN APPLICATION
    console.log('\n[4] Creating loan application...');
    const loanPayload = {
      borrowerId: borrowerId,
      principal: 5000,
      termMonths: 6,
      loanPurpose: 'Medical Expense',
      debitDay: 25
    };

    const loanRes = await client.post('/api/loans', loanPayload);
    const loanId = loanRes.data.loanId;
    console.log(`✅ Loan application created. ID: ${loanId}, Ref: ${loanRes.data.loanRef}`);
    console.log(`Monthly Instalment: R ${loanRes.data.instalment}`);

    // 5. APPROVE LOAN
    console.log('\n[5] Approving loan...');
    const approveRes = await client.post(`/api/loans/${loanId}/approve`);
    console.log(`✅ Loan approved: ${approveRes.data.message}`);

    // 6. GENERATE CONTRACT PDF
    console.log('\n[6] Generating contract PDF...');
    const contractRes = await client.post(`/api/loans/${loanId}/contract`, {
      officerName: 'System Test Suite'
    });
    console.log(`✅ Contract generated. Hash: ${contractRes.data.contractHash}`);

    // 7. SIGN CONTRACT
    console.log('\n[7] Signing contract...');
    const signRes = await client.post(`/api/contracts/${loanId}/sign`, {
      signatureSvg: '<svg><path d="M10,20 L30,40" /></svg>',
      selfieBase64: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
      gpsLat: -26.2041,
      gpsLng: 28.0473,
      deviceFingerprint: 'browser-mock-user-agent'
    });
    console.log(`✅ Contract signed: ${signRes.data.message}`);

    // 8. DISBURSE LOAN
    console.log('\n[8] Disbursing loan...');
    const disburseRes = await client.post(`/api/loans/${loanId}/disburse`);
    console.log(`✅ Loan disbursed: ${disburseRes.data.message}`);

    // 9. GENERATE SACRRA L700v2 MONTHLY REPORT
    console.log('\n[9] Generating monthly SACRRA L700v2 export...');
    const l700Res = await client.post('/api/l700/generate', {
      month: new Date().toISOString()
    });
    console.log(`✅ SACRRA L700v2 export generated.`);
    console.log(`Record Count: ${l700Res.data.recordCount}`);
    console.log(`File S3 Path: ${l700Res.data.s3Key}`);

    console.log('\n=======================================');
    console.log('🎉 ALL TESTS PASSED SUCCESSFULLY! NO ERRORS FOUND. 🎉');
    console.log('=======================================');

  } catch (error: any) {
    console.error('\n❌ TEST FAILED WITH ERROR:');
    if (error.response) {
      console.error(`Status: ${error.response.status}`);
      console.error('Data:', JSON.stringify(error.response.data, null, 2));
    } else {
      console.error(error.message);
    }
    process.exit(1);
  }
}

runTestFlow();
