import { query, queryOne } from '../db/client';
import { auditLog } from './audit';
import { logger } from '../lib/logger';
import { sendTransactionalNotification } from './notifications';

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtZar(amount: number | string | null | undefined): string {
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

/**
 * Automatically issue (or return existing) NCA Section 125 Paid-Up Letter for a settled loan
 * and ensure it is immediately visible on the borrower's LondoFin client dashboard.
 */
export async function issuePaidUpLetter(loanId: string) {
  const loan = await queryOne<any>(
    `SELECT l.*, b.first_names, b.surname, b.id_number, b.email, b.mobile,
            t.name AS tenant_name, t.ncr_number
     FROM loans l
     JOIN borrowers b ON b.id = l.borrower_id
     LEFT JOIN tenants t ON t.id = l.tenant_id
     WHERE l.id = $1`,
    [loanId]
  );

  if (!loan) {
    throw new Error('Loan not found');
  }

  // Mark loan settled/closed if not already (valid loan_status enum value: CLOSED)
  await query(
    `UPDATE loans
     SET loan_status = 'CLOSED',
         outstanding_balance = 0,
         arrears_amount = 0,
         days_in_arrears = 0,
         close_date = COALESCE(close_date, CURRENT_DATE),
         close_reason = COALESCE(close_reason, 'PU'),
         updated_at = NOW()
     WHERE id = $1`,
    [loanId]
  );

  // Check if a paid-up letter already exists
  const existing = await queryOne<any>(
    `SELECT * FROM paidup_letters WHERE loan_id = $1 ORDER BY generated_at DESC LIMIT 1`,
    [loanId]
  );
  if (existing) {
    return existing;
  }

  const finalReceipt = `PAIDUP-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
  const [created] = await query<any>(
    `INSERT INTO paidup_letters (loan_id, borrower_id, final_receipt, sent_email, sent_whatsapp, generated_at)
     VALUES ($1, $2, $3, TRUE, FALSE, NOW())
     RETURNING *`,
    [loan.id, loan.borrower_id, finalReceipt]
  );

  await auditLog({
    entityType: 'paidup_letter',
    entityId: created.id,
    action: 'NCA_S125_PAIDUP_ISSUED',
    afterData: {
      loanId: loan.id,
      loanRef: loan.loan_ref,
      borrowerId: loan.borrower_id,
      finalReceipt,
      deliveredToClientPortal: true,
    },
  }).catch((err) => logger.warn('Audit log failed for paid-up letter', err));

  await sendTransactionalNotification({
    tenantId: loan.tenant_id,
    borrowerId: loan.borrower_id,
    email: loan.email,
    mobile: loan.mobile,
    event: 'PAID_UP_LETTER_READY',
    subject: `Your Paid-Up Letter is Ready (${loan.loan_ref})`,
    html: `<p>Hi ${loan.first_names},</p><p>Congratulations! Your loan <strong>${loan.loan_ref}</strong> has been settled in full. Your official NCA Section 125 Paid-Up Letter (Ref: <strong>${finalReceipt}</strong>) is now available to download in your personal account.</p>`,
    smsText: `Your loan ${loan.loan_ref} is paid in full! Download your Paid-Up Letter (${finalReceipt}) in your account.`,
  }).catch(() => {});

  return created;
}

/**
 * Render an official, printable NCA Section 125 Paid-Up Letter HTML document.
 */
export async function renderPaidUpLetterHtml(paidUpId: string, borrowerIdFilter?: string): Promise<string | null> {
  const row = await queryOne<any>(
    `SELECT pl.*,
            l.loan_ref, l.principal_amount, l.total_paid, l.open_date, l.close_date, l.term_months,
            b.first_names, b.surname, b.id_number, b.email, b.mobile,
            t.name AS tenant_name, t.ncr_number, t.domain
     FROM paidup_letters pl
     JOIN loans l ON l.id = pl.loan_id
     JOIN borrowers b ON b.id = pl.borrower_id
     LEFT JOIN tenants t ON t.id = l.tenant_id
     WHERE pl.id = $1
       AND ($2::uuid IS NULL OR pl.borrower_id = $2::uuid)`,
    [paidUpId, borrowerIdFilter || null]
  );

  if (!row) return null;

  const company = escapeHtml(row.tenant_name || 'LondoFin Financial Services (Pty) Ltd');
  const ncr = escapeHtml(row.ncr_number || 'NCRCP21001');
  const fullName = escapeHtml(`${row.first_names} ${row.surname}`);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Paid-Up Letter — ${escapeHtml(row.loan_ref)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #111; background: #f8f9fa; margin: 0; padding: 32px; }
    .sheet { max-width: 760px; margin: 0 auto; background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; padding: 48px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #111; padding-bottom: 20px; margin-bottom: 28px; }
    .brand { font-size: 20px; font-weight: 800; letter-spacing: -0.02em; }
    .meta { text-align: right; font-size: 12px; color: #555; line-height: 1.6; }
    .badge { display: inline-block; background: #111; color: #fff; font-size: 10px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; padding: 4px 10px; border-radius: 4px; margin-bottom: 14px; }
    h1 { font-size: 22px; margin: 0 0 12px 0; }
    p { font-size: 13.5px; line-height: 1.7; color: #333; }
    table { width: 100%; border-collapse: collapse; margin: 24px 0; font-size: 13px; }
    th, td { border-bottom: 1px solid #e5e7eb; padding: 10px 8px; text-align: left; }
    th { color: #666; font-weight: 600; width: 42%; }
    td { font-weight: 600; color: #111; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .footer { margin-top: 36px; padding-top: 18px; border-top: 1px solid #e5e7eb; font-size: 11px; color: #666; line-height: 1.6; }
    .print-bar { max-width: 760px; margin: 0 auto 16px auto; display: flex; justify-content: flex-end; gap: 8px; }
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
        <div><strong>Receipt Ref:</strong> <span class="mono">${escapeHtml(row.final_receipt)}</span></div>
        <div><strong>Date Issued:</strong> ${fmtDate(row.generated_at)}</div>
        <div><strong>Statutory Basis:</strong> NCA Section 125</div>
      </div>
    </div>

    <span class="badge">Official Paid-Up Confirmation</span>
    <h1>Certificate of Full Settlement (Paid-Up Letter)</h1>

    <p>
      To whom it may concern,
    </p>
    <p>
      This letter serves as formal confirmation in terms of <strong>Section 125 of the National Credit Act 34 of 2005 (NCA)</strong>
      that the credit agreement listed below held by <strong>${fullName}</strong> (South African ID:
      <span class="mono">${escapeHtml(row.id_number)}</span>) has been <strong>paid and settled in full</strong>.
      The outstanding balance on this account is <strong>R 0.00</strong>.
    </p>

    <table>
      <tr><th>Account Holder</th><td>${fullName}</td></tr>
      <tr><th>South African ID Number</th><td class="mono">${escapeHtml(row.id_number)}</td></tr>
      <tr><th>Credit Agreement Reference</th><td class="mono">${escapeHtml(row.loan_ref)}</td></tr>
      <tr><th>Original Principal Advanced</th><td class="mono">${fmtZar(row.principal_amount)}</td></tr>
      <tr><th>Total Amount Paid</th><td class="mono">${fmtZar(row.total_paid || row.principal_amount)}</td></tr>
      <tr><th>Current Closing Balance</th><td class="mono">R 0.00 (SETTLED IN FULL)</td></tr>
      <tr><th>Date Settled / Closed</th><td>${fmtDate(row.close_date || row.generated_at)}</td></tr>
      <tr><th>Final Settlement Receipt</th><td class="mono">${escapeHtml(row.final_receipt)}</td></tr>
    </table>

    <p>
      In accordance with NCA Section 71A and SACRRA credit bureau reporting standards, we will submit the updated
      paid-up status to all registered South African credit bureaus within the prescribed statutory period, and any
      associated DebiCheck debit order mandate for this agreement has been terminated.
    </p>

    <div class="footer">
      <strong>${company}</strong> · National Credit Regulator Registration: ${ncr}<br/>
      This is an electronically generated statutory document issued from the ${company} compliance ledger and synced
      directly to the consumer's personal portal. No physical signature is required.
    </div>
  </div>
</body>
</html>`;
}

/**
 * Render an official, printable NCA Section 108–110 Statement of Account HTML document.
 */
export async function renderStatementOfAccountHtml(loanId: string, borrowerIdFilter?: string): Promise<string | null> {
  const loan = await queryOne<any>(
    `SELECT l.*,
            b.first_names, b.surname, b.id_number, b.email, b.mobile,
            t.name AS tenant_name, t.ncr_number
     FROM loans l
     JOIN borrowers b ON b.id = l.borrower_id
     LEFT JOIN tenants t ON t.id = l.tenant_id
     WHERE l.id = $1
       AND ($2::uuid IS NULL OR l.borrower_id = $2::uuid)`,
    [loanId, borrowerIdFilter || null]
  );

  if (!loan) return null;

  const payments = await query<any>(
    `SELECT id, payment_date, amount, status, netcash_ref, created_at
     FROM payments
     WHERE loan_id = $1
     ORDER BY payment_date ASC, created_at ASC`,
    [loanId]
  );

  const company = escapeHtml(loan.tenant_name || 'LondoFin Financial Services (Pty) Ltd');
  const ncr = escapeHtml(loan.ncr_number || 'NCRCP21001');
  const fullName = escapeHtml(`${loan.first_names} ${loan.surname}`);

  const paymentRowsHtml =
    payments.length === 0
      ? `<tr><td colspan="4" style="text-align:center;color:#777;padding:18px;">No repayments recorded yet on this agreement.</td></tr>`
      : payments
          .map(
            (p) => `
          <tr>
            <td>${fmtDate(p.payment_date || p.created_at)}</td>
            <td class="mono">${escapeHtml(p.netcash_ref || p.id.slice(0, 8).toUpperCase())}</td>
            <td>${escapeHtml(p.status)}</td>
            <td class="mono" style="text-align:right;">${fmtZar(p.amount)}</td>
          </tr>`
          )
          .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Statement of Account (NCA S110) — ${escapeHtml(loan.loan_ref)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #111; background: #f8f9fa; margin: 0; padding: 32px; }
    .sheet { max-width: 800px; margin: 0 auto; background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; padding: 44px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #111; padding-bottom: 18px; margin-bottom: 24px; }
    .brand { font-size: 20px; font-weight: 800; }
    .meta { text-align: right; font-size: 12px; color: #555; line-height: 1.6; }
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin: 20px 0 28px 0; }
    .kpi { border: 1px solid #e5e7eb; border-radius: 8px; padding: 14px; background: #fafafa; }
    .kpi-label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; color: #666; font-weight: 700; }
    .kpi-val { font-size: 16px; font-weight: 800; margin-top: 4px; }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; margin-top: 12px; }
    th, td { border-bottom: 1px solid #e5e7eb; padding: 9px 8px; text-align: left; }
    th { background: #f3f4f6; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: #444; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .footer { margin-top: 32px; padding-top: 16px; border-top: 1px solid #e5e7eb; font-size: 11px; color: #666; line-height: 1.6; }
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
        <div><strong>Statement Type:</strong> NCA Sections 108–110 Statement of Account</div>
        <div><strong>Statement Date:</strong> ${fmtDate(new Date())}</div>
        <div><strong>Agreement Ref:</strong> <span class="mono">${escapeHtml(loan.loan_ref)}</span></div>
      </div>
    </div>

    <div style="font-size:13px;line-height:1.7;margin-bottom:18px;">
      <strong>Consumer:</strong> ${fullName} · <strong>SA ID:</strong> <span class="mono">${escapeHtml(loan.id_number)}</span><br/>
      <strong>Status:</strong> ${escapeHtml(loan.loan_status)} · <strong>Term:</strong> ${escapeHtml(loan.term_months || 3)} months ·
      <strong>Rate:</strong> ${escapeHtml(loan.interest_rate_pa || 29.5)}% p.a. (NCA S101 capped)
    </div>

    <div class="grid">
      <div class="kpi">
        <div class="kpi-label">Original Principal</div>
        <div class="kpi-val mono">${fmtZar(loan.principal_amount)}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Total Paid to Date</div>
        <div class="kpi-val mono">${fmtZar(loan.total_paid || 0)}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Current Closing Balance</div>
        <div class="kpi-val mono">${fmtZar(loan.outstanding_balance || 0)}</div>
      </div>
    </div>

    <h3 style="font-size:13px;text-transform:uppercase;letter-spacing:0.05em;margin:0 0 8px 0;">Account Fees &amp; Terms</h3>
    <table>
      <tr><th>Initiation Fee (NCA S101)</th><td class="mono">${fmtZar(loan.initiation_fee || 0)}</td><th>Monthly Service Fee</th><td class="mono">${fmtZar(loan.service_fee_pm || 69)}</td></tr>
      <tr><th>Monthly Instalment</th><td class="mono">${fmtZar(loan.instalment_amount || 0)}</td><th>Arrears Balance</th><td class="mono">${fmtZar(loan.arrears_amount || 0)}</td></tr>
    </table>

    <h3 style="font-size:13px;text-transform:uppercase;letter-spacing:0.05em;margin:24px 0 8px 0;">Itemized Payment Ledger</h3>
    <table>
      <thead>
        <tr>
          <th>Date</th>
          <th>Reference</th>
          <th>Status</th>
          <th style="text-align:right;">Amount</th>
        </tr>
      </thead>
      <tbody>
        ${paymentRowsHtml}
      </tbody>
    </table>

    <div class="footer">
      Issued in terms of <strong>Sections 108–110 of the National Credit Act 34 of 2005</strong>. Consumers are entitled to
      request a Statement of Account free of charge once per month. For early settlement figures under Section 113 / 125,
      use the Early Settlement Quote feature in your personal portal.
    </div>
  </div>
</body>
</html>`;
}
