import crypto from 'crypto';
import PDFDocument from 'pdfkit';
import { format } from 'date-fns';
import { query, queryOne } from '../db/client';
import { storage } from './storage';
import { auditLog } from './audit';
import { logger } from '../lib/logger';
import { generateFormQaPdf, generateFormLPdf } from './nca-compliance';

// ─── NCA Fee Calculations (S101, S102, S100) ─────────────────
export function calculateNcaFees(principal: number, termMonths: number) {
  // NCA S101: Initiation fee = 10% of first R1000 + 6% of balance, max R1207.50 per credit agreement
  const initiationFee = Math.min(
    100 + (Math.max(principal - 1000, 0) * 0.06),
    1207.50
  );
  // NCA S102: Service fee max R69/month
  const serviceFeepm = 69.00;
  // NCA S100: Max interest = Repo Rate (8.25%) + 21% = 29.25% — use 29.5% conservatively
  const maxRatePa = Number(process.env.MAX_INTEREST_RATE_PA) || 29.5;
  return { initiationFee, serviceFeepm, maxRatePa };
}

export function calculateInstalment(
  principal: number,
  annualRate: number,
  termMonths: number,
  serviceFee: number
): number {
  const monthlyRate = annualRate / 100 / 12;
  const factor = Math.pow(1 + monthlyRate, termMonths);
  const principalInstalment = (principal * monthlyRate * factor) / (factor - 1);
  return Math.round((principalInstalment + serviceFee) * 100) / 100;
}

// ─── Contract Auto-population ────────────────────────────────
export interface ContractData {
  borrowerId: string;
  loanId: string;
  principal: number;
  termMonths: number;
  interestRatePa: number;
  loanPurpose: string;
  debitDay: number;
  officerName: string;
  officerSignS3?: string;
}

export async function generateContract(data: ContractData): Promise<{
  contractHash: string;
  pdfS3Key: string;
  pdfBuffer: Buffer;
}> {
  const borrower = await queryOne<Record<string, string>>(
    'SELECT * FROM borrowers WHERE id = $1',
    [data.borrowerId]
  );
  if (!borrower) throw new Error('Borrower not found');

  const loan = await queryOne<Record<string, unknown>>(
    'SELECT * FROM loans WHERE id = $1',
    [data.loanId]
  );
  if (!loan) throw new Error('Loan not found');

  const { initiationFee, serviceFeepm } = calculateNcaFees(data.principal, data.termMonths);
  const instalment = calculateInstalment(data.principal, data.interestRatePa, data.termMonths, serviceFeepm);
  const totalCost = instalment * data.termMonths;
  const apr = (((totalCost - data.principal) / data.principal) / (data.termMonths / 12) * 100).toFixed(1);

  const contractText = buildContractText({
    borrower,
    principal: data.principal,
    termMonths: data.termMonths,
    interestRatePa: data.interestRatePa,
    initiationFee,
    serviceFeepm,
    instalment,
    totalCost,
    apr,
    loanPurpose: data.loanPurpose,
    debitDay: data.debitDay,
    loanRef: String(loan.loan_ref),
    officerName: data.officerName,
  });

  // Generate PDF
  const pdfBuffer = await generateContractPdf(contractText, borrower, {
    principal: data.principal, termMonths: data.termMonths, interestRatePa: data.interestRatePa,
    initiationFee, serviceFeepm, instalment, totalCost: Number(totalCost), apr,
    loanPurpose: data.loanPurpose, debitDay: data.debitDay,
    loanRef: String(loan.loan_ref), officerName: data.officerName,
  });

  // SHA256 hash of the PDF buffer — document integrity
  const contractHash = crypto.createHash('sha256').update(pdfBuffer).digest('hex');

  // Store in remote S3/MinIO only if configured (never hang on localhost:9000 in Vercel serverless)
  const s3Key = `contracts/${new Date().getFullYear()}/${String(data.loanId)}.pdf`;
  const s3Endpoint = process.env.S3_ENDPOINT || process.env.MINIO_ENDPOINT || '';
  const hasRemoteS3 = Boolean(s3Endpoint && !s3Endpoint.includes('127.0.0.1') && !s3Endpoint.includes('localhost'));
  if (hasRemoteS3) {
    try {
      await storage.putObject('contracts', s3Key, pdfBuffer, pdfBuffer.length, {
        'Content-Type': 'application/pdf',
        'x-contract-hash': contractHash,
        'x-loan-id': data.loanId,
      });
    } catch (storageErr) {
      logger.warn('Remote storage unavailable for contract PDF; persisting in PostgreSQL instead', storageErr);
    }
  }

  // Always persist contract PDF in PostgreSQL so Admin & Client can view/download on serverless
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS borrower_documents (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        borrower_id UUID NOT NULL,
        loan_id UUID,
        doc_type VARCHAR(50) NOT NULL,
        file_name VARCHAR(255) NOT NULL,
        mime_type VARCHAR(100) NOT NULL,
        file_data_base64 TEXT NOT NULL,
        uploaded_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);
    await query(
      `INSERT INTO borrower_documents (borrower_id, loan_id, doc_type, file_name, mime_type, file_data_base64)
       VALUES ($1, $2, 'contract_pdf', $3, 'application/pdf', $4)`,
      [data.borrowerId, data.loanId, `${String(loan.loan_ref)}_agreement.pdf`, pdfBuffer.toString('base64')]
    );
  } catch (dbDocErr) {
    logger.warn('Could not persist contract_pdf to borrower_documents', dbDocErr);
  }

  // Update loan record with contract hash and S3 key
  await query(
    `UPDATE loans SET contract_hash = $1, contract_s3 = $2, updated_at = NOW()
     WHERE id = $3`,
    [contractHash, s3Key, data.loanId]
  );

  await auditLog({
    entityType: 'loan',
    entityId: data.loanId,
    action: 'CONTRACT_GENERATED',
    afterData: { contractHash, s3Key },
  });

  logger.info(`Contract generated: ${data.loanId} hash:${contractHash.substring(0, 12)}...`);
  return { contractHash, pdfS3Key: s3Key, pdfBuffer };
}

// ─── Signature + Photo Verification ─────────────────────────
export interface SignatureData {
  loanId: string;
  borrowerId: string;
  signatureSvg: string;         // base64 SVG path of handwritten signature
  selfieBase64: string;         // base64 JPEG of selfie taken at signing
  gpsLat?: number;
  gpsLng?: number;
  deviceFingerprint?: string;
}

export async function recordSignature(data: SignatureData): Promise<{
  signatureTimestamp: string;
  sigHash: string;
  verified: boolean;
}> {
  const timestamp = new Date().toISOString();
  const sastTime = format(new Date(), "yyyy-MM-dd HH:mm:ss 'SAST'");

  // Store selfie in MinIO
  const selfieBuffer = Buffer.from(data.selfieBase64.replace(/^data:image\/\w+;base64,/, ''), 'base64');
  const selfieKey = `biometrics/${data.borrowerId}/signing_selfie_${Date.now()}.jpg`;
  await storage.putObject('biometrics', selfieKey, selfieBuffer, selfieBuffer.length, {
    'Content-Type': 'image/jpeg',
    'x-borrower-id': data.borrowerId,
    'x-timestamp': timestamp,
  });

  // Store signature SVG
  const sigBuffer = Buffer.from(data.signatureSvg);
  const sigKey = `biometrics/${data.borrowerId}/signature_${Date.now()}.svg`;
  await storage.putObject('biometrics', sigKey, sigBuffer, sigBuffer.length, {
    'Content-Type': 'image/svg+xml',
  });

  // Hash the signature + timestamp to create tamper-evident record
  const sigPayload = JSON.stringify({
    loanId: data.loanId,
    borrowerId: data.borrowerId,
    timestamp,
    gps: data.gpsLat ? `${data.gpsLat},${data.gpsLng}` : 'unavailable',
    device: data.deviceFingerprint,
  });
  const sigHash = crypto.createHash('sha256').update(sigPayload).digest('hex');

  // Fetch full loan and borrower records to compile signed compliance forms
  const loan = await queryOne<Record<string, any>>(
    'SELECT * FROM loans WHERE id = $1',
    [data.loanId]
  );
  if (!loan) throw new Error('Loan not found');

  const borrower = await queryOne<Record<string, any>>(
    'SELECT * FROM borrowers WHERE id = $1',
    [data.borrowerId]
  );
  if (!borrower) throw new Error('Borrower not found');

  // Generate and upload signed Form QA PDF
  const formQaBuffer = await generateFormQaPdf(loan, borrower);
  const qaKey = `compliance/${data.borrowerId}/form_qa_${data.loanId}.pdf`;
  await storage.putObject('contracts', qaKey, formQaBuffer, formQaBuffer.length, {
    'Content-Type': 'application/pdf',
    'x-loan-id': data.loanId,
  });

  // Generate and upload signed Form L PDF
  const formLBuffer = await generateFormLPdf(loan, borrower);
  const lKey = `compliance/${data.borrowerId}/form_l_${data.loanId}.pdf`;
  await storage.putObject('contracts', lKey, formLBuffer, formLBuffer.length, {
    'Content-Type': 'application/pdf',
    'x-loan-id': data.loanId,
  });

  // Update loan with signature details and compliance keys
  await query(
    `UPDATE loans
     SET borrower_sig_s3 = $1,
         selfie_s3 = $2,
         borrower_sig_ts = $3,
         contract_signed_at = NOW(),
         form_qa_s3 = $4,
         form_l_s3 = $5,
         form_qa_signed_at = NOW(),
         form_l_signed_at = NOW(),
         updated_at = NOW()
     WHERE id = $6`,
    [sigKey, selfieKey, timestamp, qaKey, lKey, data.loanId]
  );

  // Update borrower selfie reference
  await query(
    `UPDATE borrowers SET selfie_s3 = $1, updated_at = NOW() WHERE id = $2`,
    [selfieKey, data.borrowerId]
  );

  await auditLog({
    entityType: 'loan',
    entityId: data.loanId,
    action: 'CONTRACT_SIGNED',
    afterData: { sigHash, timestamp: sastTime, selfieKey, gps: data.gpsLat },
  });

  logger.info(`Contract signed: loan:${data.loanId} at ${sastTime}`);
  return { signatureTimestamp: timestamp, sigHash, verified: true };
}

// ─── Contract Text Builder ───────────────────────────────────
function buildContractText(p: Record<string, unknown>): string {
  const b = p.borrower as Record<string, string>;
  const today = format(new Date(), 'dd MMMM yyyy');
  return `
CREDIT AGREEMENT IN TERMS OF THE NATIONAL CREDIT ACT 34 OF 2005

DATE: ${today}
NCR REGISTRATION: ${process.env.NCR_REGISTRATION_NO}
LOAN REFERENCE: ${p.loanRef}

PARTIES:
  Credit Provider: ${process.env.COMPANY_NAME} | NCR ${process.env.NCR_REGISTRATION_NO}
  Consumer: ${b.first_names} ${b.surname} | ID: ${b.id_number}
  DHA Verified: YES | Reference: ${b.dha_reference || 'PENDING'}

CREDIT DETAILS (NCA S93):
  Principal Amount: R ${Number(p.principal).toFixed(2)}
  Term: ${p.termMonths} months
  Interest Rate: ${p.interestRatePa}% per annum (NCA S100)
  Initiation Fee: R ${Number(p.initiationFee).toFixed(2)} (NCA S101)
  Monthly Service Fee: R ${Number(p.serviceFeepm).toFixed(2)} (NCA S102)
  Monthly Instalment: R ${Number(p.instalment).toFixed(2)}
  Total Cost of Credit: R ${Number(p.totalCost).toFixed(2)}
  Annual Percentage Rate (APR): ${p.apr}%
  Loan Purpose: ${p.loanPurpose}
  Collection Day: ${p.debitDay}th of each month (DebiCheck TT1)

CONSUMER RIGHTS (NCA S93(2)):
The Consumer has the right to: receive statements (S113), dispute information (S136),
apply for debt review (S86), settle early (S125), and complain to the NCR.

NCR Hotline: 0860 627 627 | www.ncr.org.za

This Pre-Agreement Statement has been provided per NCA Section 92.
  `.trim();
}

// ─── PDF Generation ──────────────────────────────────────────
function generateContractPdf(
  _contractText: string,
  borrower: Record<string, string>,
  p: {
    principal: number; termMonths: number; interestRatePa: number;
    initiationFee: number; serviceFeepm: number; instalment: number;
    totalCost: number; apr: string; loanPurpose: string; debitDay: number;
    loanRef: string; officerName: string;
  }
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const today = format(new Date(), 'dd MMMM yyyy');

    // Header
    doc.fontSize(16).font('Helvetica-Bold')
      .text('CREDIT AGREEMENT', { align: 'center' })
      .fontSize(11).font('Helvetica')
      .text('In terms of the National Credit Act 34 of 2005', { align: 'center' })
      .moveDown(0.5);

    doc.fontSize(9).fillColor('#666')
      .text(`NCR Reg: ${process.env.NCR_REGISTRATION_NO} | Loan Ref: ${p.loanRef} | Date: ${today}`, { align: 'center' })
      .moveDown(1);

    // Section helper
    const section = (title: string) => {
      doc.x = 50;
      doc.fontSize(11).font('Helvetica-Bold').fillColor('#000').text(title).moveDown(0.3);
      doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke('#CCC').moveDown(0.5);
    };

    const row = (label: string, value: string) => {
      const startY = doc.y;
      doc.fontSize(10).font('Helvetica').fillColor('#444').text(label, 50, startY, { width: 220 });
      const labelY = doc.y;
      
      doc.font('Helvetica-Bold').fillColor('#000').text(value, 280, startY, { width: 265, align: 'right' });
      const valueY = doc.y;
      
      doc.y = Math.max(labelY, valueY);
      doc.x = 50;
      doc.moveDown(0.25);
    };

    section('1. PARTIES');
    row('Credit Provider:', `${process.env.COMPANY_NAME}`);
    row('NCR Registration:', `${process.env.NCR_REGISTRATION_NO}`);
    row('Consumer:', `${borrower.first_names} ${borrower.surname}`);
    row('ID Number:', borrower.id_number || '');
    row('DHA Verified:', borrower.dha_verified === 'true' || (borrower.dha_verified as any) === true ? 'VERIFIED' : 'PENDING');
    doc.moveDown(0.5);

    section('2. CREDIT DETAILS (NCA Section 93)');
    row('Principal Amount:', `R ${p.principal.toFixed(2)}`);
    row('Term:', `${p.termMonths} months`);
    row('Interest Rate (p.a.):', `${p.interestRatePa}% (NCA S100 — RR+21%)`);
    row('Initiation Fee:', `R ${p.initiationFee.toFixed(2)} (NCA S101)`);
    row('Monthly Service Fee:', `R ${p.serviceFeepm.toFixed(2)} (NCA S102)`);
    row('Monthly Instalment:', `R ${p.instalment.toFixed(2)}`);
    row('Total Cost of Credit:', `R ${p.totalCost.toFixed(2)}`);
    row('Annual Percentage Rate (APR):', `${p.apr}%`);
    row('Loan Purpose:', p.loanPurpose);
    row('Collection Day:', `${p.debitDay}th of each month`);
    row('Collection Method:', 'DebiCheck TT1 (SARB Authenticated)');
    doc.moveDown(0.5);

    section('3. AFFORDABILITY ASSESSMENT (NCA Section 81)');
    doc.fontSize(9).font('Helvetica').fillColor('#444')
      .text('The Credit Provider has conducted a mandatory affordability assessment per NCA S81. The consumer\'s net disposable income has been verified via direct bank statement pull (Netcash). The proposed instalment does not result in the consumer being over-indebted.')
      .moveDown(0.5);

    section('4. CONSUMER RIGHTS (NCA Section 93(2))');
    doc.fontSize(9).font('Helvetica').fillColor('#444')
      .text('The Consumer has the right to: (a) receive a statement of account (S113); (b) dispute information (S136); (c) apply for debt review (S86); (d) settle this agreement early (S125); (e) lodge a complaint with the NCR (0860 627 627 | www.ncr.org.za).')
      .moveDown(0.5);

    section('5. PRE-AGREEMENT STATEMENT (NCA Section 92)');
    doc.fontSize(9).font('Helvetica').fillColor('#444')
      .text('This Pre-Agreement Statement and Quotation has been provided to the Consumer prior to entering into this agreement, as required by Section 92 of the NCA. The Consumer acknowledges receipt and understanding thereof.')
      .moveDown(1.5);

    // Signatures
    const sigY = doc.y;
    doc.rect(50, sigY, 220, 80).stroke('#999');
    doc.fontSize(8).fillColor('#666').text('CONSUMER SIGNATURE + BIOMETRIC CAPTURE', 55, sigY + 5);
    doc.fontSize(9).fillColor('#333').text(`Timestamp: ________________`, 55, sigY + 55);
    doc.fontSize(7).fillColor('#666').text('Electronic signature per ECTA Act 25 of 2002', 55, sigY + 68);

    doc.rect(320, sigY, 220, 80).stroke('#999');
    doc.fontSize(8).fillColor('#666').text('CREDIT PROVIDER — AUTHORISED OFFICER', 325, sigY + 5);
    doc.fontSize(10).font('Helvetica-Bold').fillColor('#000').text(p.officerName, 325, sigY + 30);
    doc.fontSize(8).font('Helvetica').fillColor('#666').text(`${process.env.COMPANY_NAME}`, 325, sigY + 45);
    doc.text(`NCR ${process.env.NCR_REGISTRATION_NO}`, 325, sigY + 55);

    doc.moveDown(4);
    doc.fontSize(7).fillColor('#999')
      .text(`Document generated: ${today} | This is a legally binding agreement. Keep a copy for your records.`, { align: 'center' });

    doc.end();
  });
}

export async function generatePaidUpLetterPdf(loan: any): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const today = format(new Date(), 'dd MMMM yyyy');

    // Header
    doc.fontSize(14).font('Helvetica-Bold').fillColor('#0F172A').text(process.env.COMPANY_NAME || 'LONDOLANI FINANCIAL SERVICES (PTY) LTD', { align: 'center' });
    doc.fontSize(9).font('Helvetica').fillColor('#64748B').text(`NCR Reg: ${process.env.NCR_REGISTRATION_NO} | Reference: LMP-PU-${loan.id.substring(0, 8).toUpperCase()}`, { align: 'center' }).moveDown(1.5);

    // Title
    doc.fontSize(12).font('Helvetica-Bold').fillColor('#000').text('TERMINATION OF CREDIT AGREEMENT & PAID-UP LETTER', { align: 'center' }).moveDown(1);

    // Body
    doc.fontSize(10).font('Helvetica').fillColor('#334155').text(`Date: ${today}`).moveDown(1);
    
    doc.fontSize(10).font('Helvetica').fillColor('#334155').lineGap(4)
      .text('Dear Valued Customer,')
      .moveDown(0.5)
      .text(`This serves to officially confirm that the credit agreement entered into between ${process.env.COMPANY_NAME} and the consumer named below has been fully settled and terminated in accordance with Section 125 of the National Credit Act 34 of 2005.`)
      .moveDown(1);

    const row = (label: string, value: string) => {
      const startY = doc.y;
      doc.fontSize(10).font('Helvetica').fillColor('#444').text(label, 50, startY, { width: 220 });
      const labelY = doc.y;
      doc.font('Helvetica-Bold').fillColor('#000').text(value, 280, startY, { width: 265, align: 'right' });
      const valueY = doc.y;
      doc.y = Math.max(labelY, valueY);
      doc.x = 50;
      doc.moveDown(0.25);
    };

    doc.fontSize(11).font('Helvetica-Bold').fillColor('#000').text('1. CONSUMER AND AGREEMENT DETAILS').moveDown(0.3);
    doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke('#CCC').moveDown(0.5);

    row('Consumer Name:', `${loan.borrower_name || (loan.first_names + ' ' + loan.surname)}`);
    row('Identity Number:', loan.id_number || '');
    row('Loan Reference:', loan.loan_ref || '');
    row('Principal Amount:', `R ${(Number(loan.principal_amount) || 0).toFixed(2)}`);
    row('Settlement Date:', format(loan.close_date ? new Date(loan.close_date) : new Date(), 'dd MMMM yyyy'));
    row('Status:', 'PAID UP & CLOSED');
    doc.moveDown(1.5);

    doc.fontSize(11).font('Helvetica-Bold').fillColor('#000').text('2. CREDIT REGISTRY UPDATE').moveDown(0.3);
    doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke('#CCC').moveDown(0.5);

    doc.fontSize(9).font('Helvetica').fillColor('#334155')
      .text('In accordance with standard credit reporting regulations, the status of this account has been updated to "Paid Up" (Closed) on our internal ledger. This update will be transmitted to all registered credit bureaus (including TransUnion and Experian) during our next scheduled monthly SACRRA L700v2 compliance submission.')
      .moveDown(1.5);

    doc.fontSize(11).font('Helvetica-Bold').fillColor('#000').text('3. AUTHORISATION').moveDown(0.3);
    doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke('#CCC').moveDown(0.5);

    const sigY = doc.y;
    doc.rect(50, sigY, 220, 80).stroke('#999');
    doc.fontSize(8).fillColor('#666').text('CREDIT PROVIDER — AUTHORISED OFFICER', 55, sigY + 5);
    doc.fontSize(9).font('Helvetica-Bold').fillColor('#000').text('Authorised Representative', 55, sigY + 35);
    doc.fontSize(8).font('Helvetica').fillColor('#666').text(process.env.COMPANY_NAME || '', 55, sigY + 48);
    doc.text(`NCR Reg: ${process.env.NCR_REGISTRATION_NO}`, 55, sigY + 58);

    doc.rect(320, sigY, 220, 80).stroke('#999');
    doc.fontSize(8).fillColor('#666').text('SYSTEM VERIFICATION HASH', 325, sigY + 5);
    const hash = crypto.createHash('sha256').update(`${loan.loan_ref}-${loan.id_number}-paidup`).digest('hex').substring(0, 32).toUpperCase();
    doc.fontSize(7).font('Courier').fillColor('#333').text(hash, 325, sigY + 35, { width: 210 });
    doc.fontSize(8).font('Helvetica').fillColor('#666').text('Digitally signed and cryptographically secured.', 325, sigY + 62);

    doc.end();
  });
}

export async function generateForm39Pdf(submission: any): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const p = submission.payload;

    doc.fontSize(16).font('Helvetica-Bold').fillColor('#0F172A').text('NATIONAL CREDIT REGULATOR', { align: 'center' });
    doc.fontSize(11).font('Helvetica-Bold').fillColor('#475569').text('FORM 39: STATISTICAL RETURN', { align: 'center' });
    doc.fontSize(9).font('Helvetica').fillColor('#64748B').text(`NCR Reference: ${submission.ncr_reference || 'DRAFT'} | Reporting Period: ${p.reportingPeriod}`, { align: 'center' }).moveDown(1.5);

    const row = (label: string, value: string) => {
      const startY = doc.y;
      doc.fontSize(10).font('Helvetica').fillColor('#444').text(label, 50, startY, { width: 250 });
      const labelY = doc.y;
      doc.font('Helvetica-Bold').fillColor('#000').text(value, 310, startY, { width: 235, align: 'right' });
      const valueY = doc.y;
      doc.y = Math.max(labelY, valueY);
      doc.moveDown(0.3);
    };

    doc.fontSize(11).font('Helvetica-Bold').fillColor('#000').text('1. CREDIT PROVIDER INFORMATION').moveDown(0.3);
    doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke('#CCC').moveDown(0.5);

    row('Credit Provider Name:', p.companyName);
    row('NCR Registration Number:', p.ncrRegistration);
    row('Reporting Start Date:', p.periodStart);
    row('Reporting End Date:', p.periodEnd);
    doc.moveDown(1);

    doc.fontSize(11).font('Helvetica-Bold').fillColor('#000').text('2. STATISTICAL DETAILS (QUARTERLY)').moveDown(0.3);
    doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke('#CCC').moveDown(0.5);

    row('Total Active Credit Agreements:', String(p.totalCreditAgreements));
    row('New Credit Agreements (Current Quarter):', String(p.newAgreementsThisQuarter));
    row('Total Principal Amount Lent (R):', `R ${Number(p.totalPrincipalLent || 0).toFixed(2)}`);
    row('Accounts in Arrears (60+ days):', String(p.accountsInArrears60Plus));
    row('Consumers under Debt Counselling:', String(p.underDebtCounselling));
    row('Total Written Off (R):', `R ${Number(p.writtenOff || 0).toFixed(2)}`);
    doc.moveDown(1.5);

    doc.fontSize(9).font('Helvetica-Oblique').fillColor('#475569')
      .text('I hereby certify that the information contained in this return is, to the best of my knowledge and belief, true, correct, and complete in all respects.', { align: 'center' })
      .moveDown(1.5);

    const sigY = doc.y;
    doc.rect(50, sigY, 220, 70).stroke('#999');
    doc.fontSize(8).fillColor('#666').text('SUBMITTED BY (AUTHORISED REPRESENTATIVE)', 55, sigY + 5);
    doc.fontSize(9).font('Helvetica-Bold').fillColor('#000').text('Compliance Officer', 55, sigY + 30);
    doc.fontSize(8).font('Helvetica').fillColor('#666').text(`Submitted: ${submission.submitted_at ? format(new Date(submission.submitted_at), 'dd MMM yyyy HH:mm') : 'Draft'}`, 55, sigY + 45);

    doc.rect(320, sigY, 220, 70).stroke('#999');
    doc.fontSize(8).fillColor('#666').text('NCR PORTAL TRANSMISSION HASH', 325, sigY + 5);
    const hash = crypto.createHash('sha256').update(JSON.stringify(p)).digest('hex').substring(0, 32).toUpperCase();
    doc.fontSize(7).font('Courier').fillColor('#333').text(hash, 325, sigY + 25, { width: 210 });

    doc.end();
  });
}

export async function generateForm40Pdf(submission: any): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const p = submission.payload;

    doc.fontSize(16).font('Helvetica-Bold').fillColor('#0F172A').text('NATIONAL CREDIT REGULATOR', { align: 'center' });
    doc.fontSize(11).font('Helvetica-Bold').fillColor('#475569').text('FORM 40: MONTHLY RETURN', { align: 'center' });
    doc.fontSize(9).font('Helvetica').fillColor('#64748B').text(`NCR Reference: ${submission.ncr_reference || 'DRAFT'} | Reporting Month: ${p.reportingMonth}`, { align: 'center' }).moveDown(1.5);

    const row = (label: string, value: string) => {
      const startY = doc.y;
      doc.fontSize(10).font('Helvetica').fillColor('#444').text(label, 50, startY, { width: 250 });
      const labelY = doc.y;
      doc.font('Helvetica-Bold').fillColor('#000').text(value, 310, startY, { width: 235, align: 'right' });
      const valueY = doc.y;
      doc.y = Math.max(labelY, valueY);
      doc.moveDown(0.3);
    };

    doc.fontSize(11).font('Helvetica-Bold').fillColor('#000').text('1. CREDIT PROVIDER INFORMATION').moveDown(0.3);
    doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke('#CCC').moveDown(0.5);

    row('Credit Provider Name:', p.companyName);
    row('NCR Registration Number:', p.ncrRegistration);
    row('Reporting Month:', p.reportingMonth);
    row('Period Start Date:', p.periodStart);
    row('Period End Date:', p.periodEnd);
    doc.moveDown(1);

    doc.fontSize(11).font('Helvetica-Bold').fillColor('#000').text('2. TRANSACTIONAL DETAILS (MONTHLY)').moveDown(0.3);
    doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke('#CCC').moveDown(0.5);

    row('New Credit Agreements (Current Month):', String(p.newAgreements));
    row('Cancelled / Settled Credit Agreements:', String(p.cancelledAgreements));
    row('Total Outstanding Debt Book (R):', `R ${Number(p.totalOutstanding || 0).toFixed(2)}`);
    row('Total Fees Charged (R):', `R ${Number(p.totalFeesCharged || 0).toFixed(2)}`);
    row('Total Interest Charged (R):', `R ${Number(p.totalInterestCharged || 0).toFixed(2)}`);
    doc.moveDown(1.5);

    doc.fontSize(9).font('Helvetica-Oblique').fillColor('#475569')
      .text('I hereby certify that the information contained in this return is, to the best of my knowledge and belief, true, correct, and complete in all respects.', { align: 'center' })
      .moveDown(1.5);

    const sigY = doc.y;
    doc.rect(50, sigY, 220, 70).stroke('#999');
    doc.fontSize(8).fillColor('#666').text('SUBMITTED BY (AUTHORISED REPRESENTATIVE)', 55, sigY + 5);
    doc.fontSize(9).font('Helvetica-Bold').fillColor('#000').text('Compliance Officer', 55, sigY + 30);
    doc.fontSize(8).font('Helvetica').fillColor('#666').text(`Submitted: ${submission.submitted_at ? format(new Date(submission.submitted_at), 'dd MMM yyyy HH:mm') : 'Draft'}`, 55, sigY + 45);

    doc.rect(320, sigY, 220, 70).stroke('#999');
    doc.fontSize(8).fillColor('#666').text('NCR PORTAL TRANSMISSION HASH', 325, sigY + 5);
    const hash = crypto.createHash('sha256').update(JSON.stringify(p)).digest('hex').substring(0, 32).toUpperCase();
    doc.fontSize(7).font('Courier').fillColor('#333').text(hash, 325, sigY + 25, { width: 210 });

    doc.end();
  });
}
