import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';

const outDir = path.resolve(__dirname, '../../../../apps/web/public/docs');
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, 'System-Manual.pdf');

const doc = new PDFDocument({ margin: 56, size: 'A4' });
doc.pipe(fs.createWriteStream(outFile));

// Cover Page
doc.fontSize(10).fillColor('#666666').text('INSTITUTIONAL MULTI-TENANT LENDING PLATFORM', { align: 'left' });
doc.moveDown(0.5);
doc.fontSize(26).fillColor('#111111').text('System Operations & Compliance Manual');
doc.moveDown(0.4);
doc.fontSize(11).fillColor('#444444').text('Dual-Deployment Architecture: LondoFin (londofin.co.za) & SaaS Platform');
doc.moveDown(2);

const sections = [
  {
    title: '1. Multi-Tenant Domain Architecture',
    bullets: [
      'Tenant #1 (LondoFin): londofin.co.za hosts your public lending site & borrower application portal.',
      'SaaS Platform: Standard credit providers operate on <tenant>.<base-domain>; enterprise clients point a custom domain via CNAME.',
      'Isolated portals cover Public Marketing, Tenant Operations, Mobile Field Officers (/agent), Verified Partners (/partner), and Super Admin (/super-admin).',
    ],
  },
  {
    title: '2. Enterprise RBAC & Security Controls',
    bullets: [
      'Single-source-of-truth RBAC matrix enforced at sidebar, middleware, and API layers.',
      'Live PostgreSQL user status checks block suspended accounts immediately.',
      'Strict HTTP security headers (HSTS, CSP, X-Frame-Options: DENY, Permissions-Policy) enforced across web portals.',
    ],
  },
  {
    title: '3. NCR / NCA Compliance & SACRRA L700v2',
    bullets: [
      'Automated NCA S80 reckless lending & S81 affordability verification on every application.',
      'Auto-calculated S100/S101/S102 rate and fee caps with ECTA-compliant electronic signatures.',
      'Auto-prefilled Form 39 (quarterly), Form 40 (monthly), S125 paid-up letters, and 1-click L700v2 bureau exports.',
    ],
  },
  {
    title: '4. Payment Rails & Automated Collections',
    bullets: [
      'Unified payment rails supporting Stripe SetupIntents, Stitch / Netcash DebiCheck mandates, and EFT batches.',
      'Deterministic checksum-protected bill-pay references (YLA-XXXX-XXXXXX-CC) for zero-ambiguity reconciliation.',
      'RFC-4180 Debit-Order Batch CSV export for bank upload.',
    ],
  },
];

for (const section of sections) {
  doc.fontSize(14).fillColor('#111111').text(section.title);
  doc.moveDown(0.3);
  for (const b of section.bullets) {
    doc.fontSize(10.5).fillColor('#333333').text(`•  ${b}`, { indent: 12 });
    doc.moveDown(0.25);
  }
  doc.moveDown(0.8);
}

doc.end();
console.log(`Generated PDF System Manual at ${outFile}`);
