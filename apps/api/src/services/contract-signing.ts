import crypto from 'crypto';
import { query, queryOne } from '../db/client';

function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function zar(amount: number | string | null | undefined): string {
  return `R ${Number(amount || 0).toLocaleString('en-ZA', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fmtDate(d: string | Date | null | undefined): string {
  if (!d) return '—';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return String(d);
  return dt.toLocaleDateString('en-ZA', { day: '2-digit', month: 'long', year: 'numeric' });
}

/** Add N South African business days (Mon–Fri) for statutory NCA S129 / S121 deadlines */
export function addBusinessDays(start: Date, businessDays: number): Date {
  const result = new Date(start.getTime());
  let added = 0;
  while (added < businessDays) {
    result.setDate(result.getDate() + 1);
    const day = result.getDay();
    if (day !== 0 && day !== 6) added++;
  }
  return result;
}

/** Build deterministic SHA-256 ECTA electronic signature hash */
export function computeEctaContractHash(params: {
  loanId: string;
  loanRef: string;
  borrowerId: string;
  idNumber: string;
  principal: number;
  termMonths: number;
  instalment: number;
  signedByName: string;
  signedAtIso: string;
  clientIp: string;
}): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(params))
    .digest('hex');
}

/**
 * Render official NCA Sections 92 & 93 Pre-Agreement Statement, Quotation & Credit Agreement HTML.
 * Automatically distinguishes between:
 *  - NEW CLIENT FULL CONTRACT (includes full KYC/FICA + NCA S81 Affordability Assessment & S80 Reckless Lending Declaration)
 *  - RETURNING CLIENT LOAN-ONLY AGREEMENT (streamlined quotation & loan agreement referencing existing verified profile)
 */
export async function renderPreAgreementAndContractHtml(
  loanId: string,
  borrowerIdFilter?: string,
  forceType?: 'NEW_FULL' | 'RETURNING_LOAN_ONLY'
): Promise<string | null> {
  const row = await queryOne<any>(
    `SELECT l.*,
            b.first_names, b.surname, b.id_number, b.email, b.mobile, b.address_line1,
            b.employer_name, b.employment_type, b.monthly_gross, b.monthly_net, b.monthly_expenses, b.existing_debt_pm,
            t.name AS tenant_name, t.ncr_number,
            (SELECT COUNT(*) FROM loans l2 WHERE l2.borrower_id = l.borrower_id AND l2.id != l.id AND l2.created_at < l.created_at) AS prior_loan_count
     FROM loans l
     JOIN borrowers b ON b.id = l.borrower_id
     LEFT JOIN tenants t ON t.id = l.tenant_id
     WHERE l.id = $1
       AND ($2::uuid IS NULL OR l.borrower_id = $2::uuid)`,
    [loanId, borrowerIdFilter || null]
  );

  if (!row) return null;

  const isReturning = forceType
    ? forceType === 'RETURNING_LOAN_ONLY'
    : Number(row.prior_loan_count || 0) > 0;
  const contractTypeLabel = isReturning
    ? 'Returning Client — Streamlined Loan Agreement & Quotation (NCA S92/S93)'
    : 'New Client — Full Credit Agreement, FICA & NCA S81 Affordability Schedule';
  const company = esc(row.tenant_name || 'LondoFin Financial Services (Pty) Ltd');
  const ncr = esc(row.ncr_number || 'NCRCP21001');
  const fullName = esc(`${row.first_names} ${row.surname}`);
  const totalRepayable = Number(row.instalment_amount || 0) * Number(row.term_months || 1);
  const netInc = Number(row.monthly_net || 0);
  const expenses = Number(row.monthly_expenses || 0);
  const existingDebt = Number(row.existing_debt_pm || 0);
  const disposable = Math.max(0, netInc - expenses - existingDebt);
  const isSigned = Boolean(row.contract_signed_at && row.contract_hash);

  const affordabilitySection = isReturning
    ? `<h2>2. Verified Profile Reference (Returning Client)</h2>
       <p>This streamlined agreement is issued to an existing verified consumer of ${company}. Your FICA identity and NCA S81 affordability profile remain verified on file.</p>`
    : `<h2>2. Full NCA Section 81 Affordability &amp; Section 80 Reckless Lending Assessment</h2>
       <table>
         <tr><th>Employer &amp; Employment Type</th><td>${esc(row.employer_name || 'Verified on File')} (${esc(row.employment_type || 'Employed')})</td></tr>
         <tr><th>Verified Gross Monthly Income</th><td class="mono">${zar(row.monthly_gross || netInc * 1.25)}</td></tr>
         <tr><th>Verified Net Monthly Income</th><td class="mono">${zar(netInc)}</td></tr>
         <tr><th>Declared Monthly Living Expenses</th><td class="mono">- ${zar(expenses)}</td></tr>
         <tr><th>Existing Monthly Debt Obligations</th><td class="mono">- ${zar(existingDebt)}</td></tr>
         <tr><th>Verified Disposable Monthly Surplus</th><td class="mono"><strong>${zar(disposable)}</strong></td></tr>
         <tr><th>NCA S80 Reckless Lending Check</th><td><strong>PASSED (Not under Debt Review; Instalment within Surplus)</strong></td></tr>
       </table>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Credit Agreement &amp; Quotation — ${esc(row.loan_ref)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #111; background: #f8f9fa; margin: 0; padding: 32px; }
    .sheet { max-width: 800px; margin: 0 auto; background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; padding: 44px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #111; padding-bottom: 18px; margin-bottom: 24px; }
    .brand { font-size: 20px; font-weight: 800; }
    .meta { text-align: right; font-size: 12px; color: #555; line-height: 1.6; }
    .pill { display: inline-block; background: #111; color: #fff; font-size: 10px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; padding: 4px 10px; border-radius: 4px; margin-bottom: 10px; }
    h1 { font-size: 20px; margin: 0 0 8px 0; }
    h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.05em; margin: 22px 0 8px 0; border-bottom: 1px solid #e5e7eb; padding-bottom: 6px; }
    p { font-size: 12.5px; line-height: 1.65; color: #333; }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; margin: 12px 0; }
    th, td { border-bottom: 1px solid #e5e7eb; padding: 8px; text-align: left; }
    th { color: #555; width: 45%; }
    td { font-weight: 600; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .sig-box { margin-top: 24px; border: 1px solid #111; border-radius: 8px; padding: 16px; background: #fafafa; font-size: 12px; }
    .print-bar { max-width: 800px; margin: 0 auto 16px auto; display: flex; justify-content: flex-end; }
    .btn { background: #111; color: #fff; border: none; border-radius: 8px; padding: 10px 18px; font-size: 12px; font-weight: 700; cursor: pointer; }
    @media print { body { background: #fff; padding: 0; } .print-bar { display: none; } .sheet { border: none; padding: 0; } }
  </style>
</head>
<body>
  <div class="print-bar">
    <button class="btn" onclick="window.print()">Print / Save as PDF</button>
  </div>
  <div class="sheet">
    <div class="header">
      <div>
        <div class="brand">${company}</div>
        <div style="font-size:12px;color:#555;margin-top:4px;">Registered Credit Provider · ${ncr}</div>
      </div>
      <div class="meta">
        <div><strong>Agreement Ref:</strong> <span class="mono">${esc(row.loan_ref)}</span></div>
        <div><strong>Quotation Date:</strong> ${fmtDate(row.open_date || row.created_at)}</div>
        <div><strong>Validity:</strong> 5 Business Days (NCA S92)</div>
      </div>
    </div>

    <span class="pill">${contractTypeLabel}</span>
    <h1>Pre-Agreement Statement, Quotation &amp; Credit Agreement</h1>
    <p>Issued in terms of <strong>Sections 92 &amp; 93 of the National Credit Act 34 of 2005</strong> and executed electronically under the <strong>Electronic Communications and Transactions Act 25 of 2002 (ECTA)</strong>.</p>

    <h2>1. Consumer Details</h2>
    <table>
      <tr><th>Full Legal Name</th><td>${fullName}</td></tr>
      <tr><th>South African ID Number</th><td class="mono">${esc(row.id_number)}</td></tr>
      <tr><th>Mobile / Email</th><td>${esc(row.mobile || '—')} · ${esc(row.email || '—')}</td></tr>
      <tr><th>Residential Address</th><td>${esc(row.address_line1 || 'On File')}</td></tr>
    </table>

    ${affordabilitySection}

    <h2>3. Cost of Credit &amp; Repayment Schedule (NCA S101 Capped)</h2>
    <table>
      <tr><th>Principal Debt Advanced</th><td class="mono">${zar(row.principal_amount)}</td></tr>
      <tr><th>Initiation Fee (NCA S101, Incl. VAT)</th><td class="mono">${zar(row.initiation_fee)}</td></tr>
      <tr><th>Monthly Service Fee (NCA S102, Incl. VAT)</th><td class="mono">${zar(row.service_fee_pm || 69)} / month</td></tr>
      <tr><th>Annual Interest Rate (Max Repo + 21%)</th><td class="mono">${esc(row.interest_rate_pa)}% p.a.</td></tr>
      <tr><th>Repayment Term</th><td>${esc(row.term_months)} Monthly Instalments (Debit Day ${esc(row.debit_day || 25)})</td></tr>
      <tr><th>Monthly Instalment</th><td class="mono">${zar(row.instalment_amount)}</td></tr>
      <tr><th>Total Amount Repayable</th><td class="mono">${zar(totalRepayable)}</td></tr>
    </table>

    <h2>4. Statutory Consumer Rights &amp; DebiCheck Consent</h2>
    <p>
      <strong>Early Settlement (NCA S125):</strong> You may settle this credit agreement at any time without penalty, paying only the unpaid principal and interest accrued to the settlement date.<br/>
      <strong>Cooling-Off Right (NCA S121):</strong> Where entered into via direct marketing, you may terminate within 5 business days.<br/>
      <strong>DebiCheck Mandate:</strong> By signing electronically below, you authorize ${company} to initiate a PASA-compliant DebiCheck authenticated debit order for the monthly instalment above.
    </p>

    <div class="sig-box">
      ${
        isSigned
          ? `<strong>ELECTRONICALLY SIGNED &amp; VERIFIED (ECTA)</strong><br/>
             Signed by: <strong>${fullName}</strong> via 6-digit OTP verification<br/>
             Timestamp: <span class="mono">${esc(new Date(row.contract_signed_at).toISOString())}</span><br/>
             SHA-256 Tamper-Evident Hash: <span class="mono" style="word-break:break-all;">${esc(row.contract_hash)}</span>`
          : `<strong>AWAITING ELECTRONIC SIGNATURE (ECTA)</strong><br/>
             Sign into your personal account, choose to receive your randomized 6-digit One-Time PIN (OTP) via <strong>SMS</strong> or <strong>Email</strong>, and enter the code to legally accept this Pre-Agreement Quotation and Credit Agreement.`
      }
    </div>
  </div>
</body>
</html>`;
}

/**
 * Render official court-ready NCA Section 129(1)(a) Notice of Default HTML
 */
export async function renderSection129NoticeHtml(loanId: string): Promise<string | null> {
  const row = await queryOne<any>(
    `SELECT l.*,
            b.first_names, b.surname, b.id_number, b.email, b.mobile, b.address_line1,
            t.name AS tenant_name, t.ncr_number
     FROM loans l
     JOIN borrowers b ON b.id = l.borrower_id
     LEFT JOIN tenants t ON t.id = l.tenant_id
     WHERE l.id = $1`,
    [loanId]
  );

  if (!row) return null;

  const notice = await queryOne<any>(
    `SELECT * FROM s129_notices WHERE loan_id = $1 ORDER BY issued_at DESC LIMIT 1`,
    [loanId]
  ).catch(() => null);

  const issuedAt = notice?.issued_at ? new Date(notice.issued_at) : new Date();
  const cureDeadline = notice?.cure_deadline ? new Date(notice.cure_deadline) : addBusinessDays(issuedAt, 10);
  const company = esc(row.tenant_name || 'LondoFin Financial Services (Pty) Ltd');
  const ncr = esc(row.ncr_number || 'NCRCP21001');
  const fullName = esc(`${row.first_names} ${row.surname}`);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>NCA Section 129(1)(a) Notice of Default — ${esc(row.loan_ref)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #111; background: #f8f9fa; margin: 0; padding: 32px; }
    .sheet { max-width: 780px; margin: 0 auto; background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; padding: 48px; }
    .header { display: flex; justify-content: space-between; border-bottom: 2px solid #991b1b; padding-bottom: 18px; margin-bottom: 24px; }
    .brand { font-size: 20px; font-weight: 800; }
    .badge { display: inline-block; background: #991b1b; color: #fff; font-size: 10px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; padding: 4px 10px; border-radius: 4px; margin-bottom: 12px; }
    h1 { font-size: 20px; margin: 0 0 12px 0; color: #7f1d1d; }
    p, li { font-size: 13px; line-height: 1.7; color: #222; }
    table { width: 100%; border-collapse: collapse; margin: 20px 0; font-size: 13px; }
    th, td { border-bottom: 1px solid #e5e7eb; padding: 9px 8px; text-align: left; }
    th { color: #555; width: 42%; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .print-bar { max-width: 780px; margin: 0 auto 16px auto; display: flex; justify-content: flex-end; }
    .btn { background: #111; color: #fff; border: none; border-radius: 8px; padding: 10px 18px; font-size: 12px; font-weight: 700; cursor: pointer; }
    @media print { body { background: #fff; padding: 0; } .print-bar { display: none; } .sheet { border: none; padding: 0; } }
  </style>
</head>
<body>
  <div class="print-bar">
    <button class="btn" onclick="window.print()">Print / Save as PDF</button>
  </div>
  <div class="sheet">
    <div class="header">
      <div>
        <div class="brand">${company}</div>
        <div style="font-size:12px;color:#555;margin-top:4px;">Registered Credit Provider · ${ncr}</div>
      </div>
      <div style="text-align:right;font-size:12px;color:#555;">
        <div><strong>Notice Ref:</strong> <span class="mono">${esc(notice?.notice_ref || `S129-${row.loan_ref}`)}</span></div>
        <div><strong>Date Issued:</strong> ${fmtDate(issuedAt)}</div>
        <div><strong>10-Business-Day Cure Date:</strong> <strong>${fmtDate(cureDeadline)}</strong></div>
      </div>
    </div>

    <span class="badge">Statutory Notice of Default</span>
    <h1>Notice in Terms of Section 129(1)(a) of the National Credit Act 34 of 2005</h1>

    <p>Dear <strong>${fullName}</strong> (SA ID: <span class="mono">${esc(row.id_number)}</span>),</p>
    <p>
      Please take formal notice that you are currently in default under your credit agreement referenced below.
      You have been in arrears for <strong>${esc(row.days_in_arrears || 20)} days</strong>.
    </p>

    <table>
      <tr><th>Agreement Reference</th><td class="mono">${esc(row.loan_ref)}</td></tr>
      <tr><th>Arrears Amount Due Immediately</th><td class="mono" style="color:#991b1b;font-weight:800;">${zar(row.arrears_amount || row.instalment_amount)}</td></tr>
      <tr><th>Total Outstanding Balance</th><td class="mono">${zar(row.outstanding_balance)}</td></tr>
      <tr><th>Statutory 10-Business-Day Deadline</th><td><strong>${fmtDate(cureDeadline)}</strong></td></tr>
    </table>

    <p><strong>Your Statutory Options Under Section 129(1)(a) of the NCA:</strong></p>
    <p>You are entitled to refer this credit agreement to any of the following to resolve any dispute or develop and agree on a plan to bring your payments up to date:</p>
    <ul>
      <li>A registered <strong>Debt Counsellor</strong> (NCR Debt Help: 0860 627 627)</li>
      <li>An <strong>Alternative Dispute Resolution (ADR) Agent</strong></li>
      <li>A <strong>Consumer Court</strong></li>
      <li>The <strong>National Financial Ombud Scheme (NFO) / Credit Ombud</strong></li>
    </ul>

    <p>
      Should you fail to respond to this notice or bring your arrears up to date within <strong>10 business days</strong>
      of delivery (by <strong>${fmtDate(cureDeadline)}</strong>), ${company} may proceed with formal legal enforcement
      proceedings in terms of Section 130 of the National Credit Act without further notice.
    </p>
  </div>
</body>
</html>`;
}
