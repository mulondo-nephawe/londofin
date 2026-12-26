import PDFDocument from 'pdfkit';
import { format } from 'date-fns';
import { query, queryOne } from '../db/client';
import { storage } from './storage';
import { auditLog } from './audit';
import { logger } from '../lib/logger';

// ─── 1. Cooling-off Period Calculator ────────────────────────
export function calculateCoolingOffPeriod(startDate: Date): Date {
  const date = new Date(startDate);
  let count = 0;
  while (count < 5) {
    date.setDate(date.getDate() + 1);
    const day = date.getDay();
    if (day !== 0 && day !== 6) { // Skip Sunday (0) and Saturday (6)
      count++;
    }
  }
  return date;
}

// ─── 2. NCA Form QA: Affordability Assessment PDF ────────────
export function generateFormQaPdf(loan: any, borrower: any): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const today = format(new Date(), 'dd MMMM yyyy');

    // Header
    doc.fontSize(14).font('Helvetica-Bold')
      .text('NCA FORM QA — AFFORDABILITY ASSESSMENT', { align: 'center' })
      .fontSize(9).font('Helvetica').fillColor('#555')
      .text('In terms of Section 81(2) of the National Credit Act 34 of 2005', { align: 'center' })
      .moveDown(0.5);

    doc.fontSize(8).fillColor('#666')
      .text(`NCR Reg: ${process.env.NCR_REGISTRATION_NO} | Assessment Date: ${today}`, { align: 'center' })
      .moveDown(1);

    const section = (title: string) => {
      doc.x = 50;
      doc.fontSize(10).font('Helvetica-Bold').fillColor('#000').text(title).moveDown(0.3);
      doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke('#CCC').moveDown(0.5);
    };

    const row = (label: string, value: string) => {
      const startY = doc.y;
      doc.fontSize(9).font('Helvetica').fillColor('#444').text(label, 50, startY, { width: 220 });
      const labelY = doc.y;
      doc.font('Helvetica-Bold').fillColor('#000').text(value, 280, startY, { width: 265, align: 'right' });
      const valueY = doc.y;
      doc.y = Math.max(labelY, valueY);
      doc.x = 50;
      doc.moveDown(0.25);
    };

    section('1. CONSUMER DETAILS');
    row('Full Names & Surname:', `${borrower.first_names} ${borrower.surname}`);
    row('Identity Number:', borrower.id_number || '');
    row('Mobile Contact:', borrower.mobile || '-');
    row('Email Address:', borrower.email || '-');
    doc.moveDown(0.5);

    section('2. INCOME VERIFICATION & SURPLUS ASSESSMENT');
    const netIncome = Number(borrower.monthly_net) || 0;
    const grossIncome = Number(borrower.monthly_gross) || 0;
    const expenses = Number(borrower.monthly_expenses) || 0;
    const existingDebt = Number(borrower.existing_debt_pm) || 0;
    const surplus = netIncome - expenses - existingDebt;

    row('Gross Monthly Income:', `R ${grossIncome.toFixed(2)}`);
    row('Net Monthly Income (Verified):', `R ${netIncome.toFixed(2)}`);
    row('Declared Monthly Expenses:', `- R ${expenses.toFixed(2)}`);
    row('Existing Debt Service Commitments (Bureau):', `- R ${existingDebt.toFixed(2)}`);
    row('Net Monthly Disposable Surplus:', `R ${surplus.toFixed(2)}`);
    doc.moveDown(0.5);

    section('3. PROPOSED CREDIT TRANSACTION');
    const principal = Number(loan.principal_amount) || 0;
    const instalment = Number(loan.instalment_amount) || 0;
    const term = loan.term_months || 0;

    row('Principal Amount:', `R ${principal.toFixed(2)}`);
    row('Loan Term:', `${term} months`);
    row('Proposed Monthly Instalment:', `R ${instalment.toFixed(2)}`);
    row('Instalment-to-Surplus Coverage:', surplus >= instalment ? 'PASS (Surplus covers instalment)' : 'FAIL (Deficit risk)');
    doc.moveDown(0.5);

    section('4. CREDIT PROVIDER EVALUATION & DECLARATION');
    doc.fontSize(8.5).font('Helvetica').fillColor('#333').lineGap(2)
      .text('The Credit Provider hereby declares that it has conducted a mandatory credit assessment and financial evaluation as required by Section 81 of the National Credit Act. Having regard to the consumer\'s verified net disposable surplus, the proposed transaction does not result in the consumer becoming over-indebted, nor is it reckless credit in terms of Section 80.')
      .moveDown(1.5);

    // Signatures
    const sigY = doc.y;
    doc.rect(50, sigY, 220, 70).stroke('#BBB');
    doc.fontSize(8).fillColor('#666').text('CONSUMER DECLARATION & SIGNATURE', 55, sigY + 5);
    doc.fontSize(7).fillColor('#444').text('I confirm my financial details are true & correct.', 55, sigY + 45);
    doc.fontSize(8).fillColor('#222').text('Signature: ________________', 55, sigY + 58);

    doc.rect(320, sigY, 220, 70).stroke('#BBB');
    doc.fontSize(8).fillColor('#666').text('FOR CREDIT PROVIDER — AUTHORISED OFFICER', 325, sigY + 5);
    doc.fontSize(9).font('Helvetica-Bold').fillColor('#000').text('System Compliance Officer', 325, sigY + 35);
    doc.fontSize(8).font('Helvetica').fillColor('#222').text('Signature: ________________', 325, sigY + 58);

    doc.end();
  });
}

// ─── 3. NCA Form L: Pre-agreement Statement & Quote ──────────
export function generateFormLPdf(loan: any, borrower: any): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const today = format(new Date(), 'dd MMMM yyyy');
    const validityDate = format(calculateCoolingOffPeriod(new Date()), 'dd MMMM yyyy');

    // Header
    doc.fontSize(14).font('Helvetica-Bold')
      .text('NCA FORM L — PRE-AGREEMENT STATEMENT & QUOTE', { align: 'center' })
      .fontSize(9).font('Helvetica').fillColor('#555')
      .text('In terms of Section 92 of the National Credit Act 34 of 2005', { align: 'center' })
      .moveDown(0.5);

    doc.fontSize(8).fillColor('#666')
      .text(`NCR Reg: ${process.env.NCR_REGISTRATION_NO} | Quote Date: ${today} | Valid Until: ${validityDate}`, { align: 'center' })
      .moveDown(1);

    const section = (title: string) => {
      doc.x = 50;
      doc.fontSize(10).font('Helvetica-Bold').fillColor('#000').text(title).moveDown(0.3);
      doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke('#CCC').moveDown(0.5);
    };

    const row = (label: string, value: string) => {
      const startY = doc.y;
      doc.fontSize(9).font('Helvetica').fillColor('#444').text(label, 50, startY, { width: 220 });
      const labelY = doc.y;
      doc.font('Helvetica-Bold').fillColor('#000').text(value, 280, startY, { width: 265, align: 'right' });
      const valueY = doc.y;
      doc.y = Math.max(labelY, valueY);
      doc.x = 50;
      doc.moveDown(0.25);
    };

    section('1. PARTIES');
    row('Credit Provider:', `${process.env.COMPANY_NAME}`);
    row('NCR Registration Number:', `${process.env.NCR_REGISTRATION_NO}`);
    row('Consumer Full Names:', `${borrower.first_names} ${borrower.surname}`);
    row('Identity Number:', borrower.id_number || '');
    doc.moveDown(0.5);

    section('2. COST OF CREDIT BREAKDOWN');
    const principal = Number(loan.principal_amount) || 0;
    const term = loan.term_months || 0;
    const rate = Number(loan.interest_rate_pa) || 0;
    const initiation = Number(loan.initiation_fee) || 0;
    const serviceFee = Number(loan.service_fee_pm) || 0;
    const instalment = Number(loan.instalment_amount) || 0;
    const totalCost = (instalment * term) + initiation;

    row('Principal Capital Amount:', `R ${principal.toFixed(2)}`);
    row('Repayment Term:', `${term} months`);
    row('Interest Rate (per annum):', `${rate}% (Daily: ${(rate / 365).toFixed(4)}%)`);
    row('Statutory Initiation Fee:', `R ${initiation.toFixed(2)}`);
    row('Monthly Service Fee:', `R ${serviceFee.toFixed(2)}`);
    row('Estimated Monthly Instalment:', `R ${instalment.toFixed(2)}`);
    row('Total Cost of Credit (Estimated):', `R ${totalCost.toFixed(2)}`);
    row('Annual Percentage Rate (APR):', `${((totalCost - principal) / principal / (term / 12) * 100).toFixed(1)}%`);
    doc.moveDown(0.5);

    section('3. QUOTATION VALIDITY & ACCEPTANCE');
    doc.fontSize(8.5).font('Helvetica').fillColor('#333').lineGap(2)
      .text(`In terms of Section 92(1) of the NCA, this statement and quotation is valid and binding on the Credit Provider for 5 (five) business days from the date of issue. The consumer has the right to accept or decline this quotation within this period.`)
      .moveDown(1.5);

    // Signatures
    const sigY = doc.y;
    doc.rect(50, sigY, 220, 70).stroke('#BBB');
    doc.fontSize(8).fillColor('#666').text('CONSUMER QUOTE ACCEPTANCE', 55, sigY + 5);
    doc.fontSize(7).fillColor('#444').text('I accept the terms, fees, and costs detailed above.', 55, sigY + 45);
    doc.fontSize(8).fillColor('#222').text('Signature: ________________', 55, sigY + 58);

    doc.rect(320, sigY, 220, 70).stroke('#BBB');
    doc.fontSize(8).fillColor('#666').text('FOR CREDIT PROVIDER', 325, sigY + 5);
    doc.fontSize(9).font('Helvetica-Bold').fillColor('#000').text('System Compliance Officer', 325, sigY + 35);
    doc.fontSize(8).font('Helvetica').fillColor('#222').text('Signature: ________________', 325, sigY + 58);

    doc.end();
  });
}

// ─── 4. Section 129: Default Notice Letter ───────────────────
export function generateSection129Pdf(loan: any, borrower: any): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const today = format(new Date(), 'dd MMMM yyyy');

    // Header
    doc.fontSize(14).font('Helvetica-Bold').fillColor('#A30000')
      .text('SECTION 129 NOTICE — NOTICE OF DEFAULT', { align: 'center' })
      .fontSize(9).font('Helvetica').fillColor('#555')
      .text('In terms of Section 129(1)(a) of the National Credit Act 34 of 2005', { align: 'center' })
      .moveDown(0.5);

    doc.fontSize(8).fillColor('#666')
      .text(`NCR Reg: ${process.env.NCR_REGISTRATION_NO} | Reference: S129-${loan.loan_ref} | Date: ${today}`, { align: 'center' })
      .moveDown(1.5);

    doc.fontSize(10).font('Helvetica').fillColor('#222').lineGap(3)
      .text(`To: ${borrower.first_names} ${borrower.surname}`)
      .text(`ID Number: ${borrower.id_number}`)
      .text(`Address: ${borrower.address_line1 || ''}, ${borrower.city || ''}, ${borrower.postal_code || ''}`)
      .moveDown(1)
      .font('Helvetica-Bold').text(`RE: URGENT NOTICE OF DEFAULT ON CREDIT AGREEMENT ${loan.loan_ref}`)
      .font('Helvetica').moveDown(0.5)
      .text(`Dear Consumer,`)
      .moveDown(0.5)
      .text(`You are hereby notified that you are currently in default of your payment obligations under the credit agreement referenced above. As of the date of this notice, your account is in arrears by the following amount:`)
      .moveDown(0.5);

    const row = (label: string, value: string) => {
      const startY = doc.y;
      doc.fontSize(9).font('Helvetica').fillColor('#444').text(label, 50, startY, { width: 220 });
      const labelY = doc.y;
      doc.font('Helvetica-Bold').fillColor('#000').text(value, 280, startY, { width: 265, align: 'right' });
      const valueY = doc.y;
      doc.y = Math.max(labelY, valueY);
      doc.x = 50;
      doc.moveDown(0.25);
    };

    row('Outstanding Arrears Amount:', `R ${(Number(loan.arrears_amount) || 0).toFixed(2)}`);
    row('Total Outstanding Balance:', `R ${(Number(loan.outstanding_balance) || 0).toFixed(2)}`);
    row('Days Consecutive in Arrears:', `${loan.days_in_arrears || 0} days`);
    doc.moveDown(1);

    doc.fontSize(9.5).font('Helvetica').fillColor('#222').lineGap(3)
      .text('In terms of Section 129(1)(a) of the National Credit Act, we advise you that you may refer this credit agreement to a Debt Counsellor, an Alternative Dispute Resolution Agent, a Consumer Court, or an Ombud with jurisdiction. The purpose of such referral is to resolve any dispute under the agreement or to develop and agree on a plan to bring the payments up to date.')
      .moveDown(0.5)
      .text('Please note that we may not commence any legal proceedings to enforce this agreement unless you have been in default for at least 20 (twenty) business days, and at least 10 (ten) business days have elapsed since the delivery of this notice, and you have not responded to this notice or have rejected our proposals.')
      .moveDown(0.5)
      .text('Please contact our collections department immediately on the details below to arrange a payment restructure or clear your outstanding arrears.')
      .moveDown(1.5);

    doc.fontSize(9).font('Helvetica-Bold').text('National Credit Regulator Hotline: 0860 627 627 | www.ncr.org.za')
      .moveDown(1.5);

    // Signature Block
    const sigY = doc.y;
    doc.fontSize(9).font('Helvetica-Bold').text('Sincerely,', 50, sigY);
    doc.fontSize(10).font('Helvetica-Bold').text(`${process.env.COMPANY_NAME || 'LONDOLANI FINANCIAL SERVICES'}`, 50, sigY + 30);
    doc.fontSize(9).font('Helvetica').text('Compliance & Collections Department', 50, sigY + 45);

    doc.end();
  });
}
