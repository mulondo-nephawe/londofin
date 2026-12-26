/**
 * Pillar 07 — 100% Local, Zero-API Conversational Help Desk Engine
 * Deterministic weighted keyword, synonym, and intent scoring.
 */

export interface HelpArticle {
  id: string;
  category: 'Getting Started' | 'Loans & NCA' | 'Payments & Mandates' | 'Compliance & L700' | 'Multi-Tenant & Domains';
  title: string;
  summary: string;
  steps: string[];
  troubleshooting?: string;
  screenLink?: { label: string; href: string };
  keywords: string[];
  followUps: string[];
}

export interface HelpAnswer {
  article: HelpArticle;
  confidence: number;
  related: HelpArticle[];
}

export const HELP_ARTICLES: HelpArticle[] = [
  {
    id: 'create-loan',
    category: 'Loans & NCA',
    title: 'Originate an NCA-Compliant Loan (S80 / S81 / S93)',
    summary: 'How to capture a borrower, run affordability & reckless-lending checks, and issue an NCR credit agreement.',
    steps: [
      'Open Borrowers and create or select a verified borrower (13-digit SA ID Luhn check runs automatically).',
      'Pull 3-month bank statements and verify income vs. declared expenses for NCA S81 affordability.',
      'Navigate to Loans → New Application, enter principal and term, and review auto-calculated NCA S100/101/102 initiation and service fee caps.',
      'Approve the loan (dual-approval applies on high-value disbursements) and generate the ECTA-compliant PDF contract.',
    ],
    troubleshooting: 'If approval is blocked, check that the borrower passed DHA verification and has positive disposable income after existing debt obligations.',
    screenLink: { label: 'Open Loans', href: '/loans' },
    keywords: ['loan', 'apply', 'originate', 'nca', 's80', 's81', 's93', 'affordability', 'reckless', 'approve', 'contract', 'pdf'],
    followUps: ['How do DebiCheck mandates work?', 'How do I export a debit-order batch CSV?'],
  },
  {
    id: 'payments-mandates',
    category: 'Payments & Mandates',
    title: 'Collections, Direct Debits & Bill-Pay References',
    summary: 'Configure Stripe, Stitch, or Netcash mandates, generate deterministic bill-pay references, and export bank batch CSVs.',
    steps: [
      'Open Mandates to register a TT1 DebiCheck (Stitch/Netcash) or Stripe SetupIntent mandate for the active loan.',
      'Each loan receives a deterministic checksum bill-pay reference (YLA-XXXX-XXXXXX-CC) for retail and EFT reconciliation.',
      'Before collection day, open Payments to export the RFC-4180 Debit-Order Batch CSV or trigger automated collection.',
    ],
    troubleshooting: 'If a payment gateway key is blank in apps/api/.env, the API safely runs in sandbox mock mode so you can test end-to-end without live debits.',
    screenLink: { label: 'Open Payments', href: '/payments' },
    keywords: ['payment', 'debit', 'debicheck', 'stripe', 'stitch', 'netcash', 'mandate', 'csv', 'batch', 'bill-pay', 'collection', 'eft'],
    followUps: ['How do I generate Form 39 and Form 40?', 'How do custom domains work for tenants?'],
  },
  {
    id: 'ncr-l700',
    category: 'Compliance & L700',
    title: 'NCR Form 39, Form 40 & SACRRA L700v2 Bureau Exports',
    summary: 'Auto-prefill quarterly Form 39, monthly Form 40, and 1-click SACRRA L700v2 bureau files.',
    steps: [
      'Open Compliance to review auto-prefilled Form 39 (quarterly) and Form 40 (monthly) returns.',
      'Verify totals against the Audit Log and submit directly or export for NCR portal upload.',
      'Open L700 to generate the monthly SACRRA L700v2 bureau file from the v_l700_monthly database view.',
    ],
    troubleshooting: 'Paid-up letters (NCA S125) are automatically queued once a loan balance reaches R0.00.',
    screenLink: { label: 'Open Compliance', href: '/compliance' },
    keywords: ['ncr', 'form 39', 'form 40', 'l700', 'sacrra', 'bureau', 'paid-up', 's125', 'compliance', 'audit', 'report'],
    followUps: ['How do I originate an NCA-compliant loan?', 'How does role-based access (RBAC) work?'],
  },
  {
    id: 'domains-multitenant',
    category: 'Multi-Tenant & Domains',
    title: 'Multi-Tenant Subdomains & Enterprise Custom Domains',
    summary: 'Separate your lending business (londofin.co.za) from your SaaS platform and onboard white-label enterprise clients.',
    steps: [
      'Your lending business runs as Tenant #1 on its own custom domain (londofin.co.za) with full branding isolation.',
      'Standard SaaS clients receive an instant subdomain (<tenant>.yourloanadmin.co.za) via wildcard DNS.',
      'Enterprise clients point a CNAME record from their custom domain to your platform host; tenant resolution happens automatically on every request.',
      'Use Super Admin (/super-admin) to provision tenants, manage live subscription plans, and approve partner inquiries with 1 click.',
    ],
    troubleshooting: 'Ensure DNS CNAME propagation is complete before marking custom_domain_verified = true in Super Admin.',
    screenLink: { label: 'Open Super Admin', href: '/super-admin' },
    keywords: ['domain', 'subdomain', 'tenant', 'londofin', 'cname', 'dns', 'white-label', 'super admin', 'pricing', 'partner'],
    followUps: ['How does role-based access (RBAC) work?', 'How do DebiCheck mandates work?'],
  },
  {
    id: 'rbac-security',
    category: 'Getting Started',
    title: 'Enterprise RBAC, User Roles & Security Controls',
    summary: 'Understand how permissions are enforced across the sidebar, middleware, and API.',
    steps: [
      'Roles are defined in a single RBAC matrix: superadmin, owner, manager, finance_officer, operations_specialist, office_clerk, field_agent, hr_officer, and partner.',
      'Every authenticated API request verifies that the user account is still active in PostgreSQL—suspended users are blocked immediately.',
      'Sensitive operations such as tenant provisioning and partner verification require superadmin privileges.',
    ],
    screenLink: { label: 'Open Settings', href: '/settings' },
    keywords: ['rbac', 'role', 'permission', 'security', 'user', 'suspend', 'staff', 'admin', 'access', 'login'],
    followUps: ['How do I originate an NCA-compliant loan?', 'How do custom domains work for tenants?'],
  },
];

const SYNONYMS: Record<string, string[]> = {
  money: ['payment', 'debit', 'loan', 'eft'],
  collect: ['debit', 'debicheck', 'mandate', 'payment', 'stripe', 'stitch'],
  client: ['borrower', 'tenant', 'domain'],
  website: ['domain', 'subdomain', 'white-label'],
  bureau: ['l700', 'sacrra', 'compliance'],
  staff: ['rbac', 'role', 'permission', 'user'],
  export: ['csv', 'l700', 'pdf', 'batch'],
};

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1);
}

export function searchHelpDesk(query: string): HelpAnswer | null {
  const tokens = tokenize(query);
  if (tokens.length === 0) return null;

  const expanded = new Set<string>(tokens);
  for (const t of tokens) {
    if (SYNONYMS[t]) {
      for (const s of SYNONYMS[t]) expanded.add(s);
    }
  }

  const scored = HELP_ARTICLES.map((article) => {
    let score = 0;
    const haystackTitle = article.title.toLowerCase();
    const haystackSummary = article.summary.toLowerCase();

    for (const token of Array.from(expanded)) {
      if (article.keywords.some((k) => k === token)) score += 5;
      else if (article.keywords.some((k) => k.includes(token) || token.includes(k))) score += 3;
      if (haystackTitle.includes(token)) score += 4;
      if (haystackSummary.includes(token)) score += 2;
    }

    return { article, score };
  }).sort((a, b) => b.score - a.score);

  if (scored[0].score === 0) {
    return {
      article: HELP_ARTICLES[0],
      confidence: 0.25,
      related: HELP_ARTICLES.slice(1, 3),
    };
  }

  return {
    article: scored[0].article,
    confidence: Math.min(0.99, scored[0].score / 15),
    related: scored.slice(1, 3).map((s) => s.article),
  };
}

export const PRODUCT_TOUR_STEPS: Record<string, { title: string; body: string }[]> = {
  admin: [
    {
      title: 'Welcome to Your Operations Workspace',
      body: 'Manage NCA-compliant loan origination, borrowers, contracts, and collections from one monochrome workspace.',
    },
    {
      title: 'Compliance & SACRRA L700v2 Built-In',
      body: 'Form 39, Form 40, paid-up letters (S125), and monthly L700v2 bureau files are generated straight from your ledger.',
    },
    {
      title: 'Instant Zero-API Help Desk',
      body: 'Click Help in the header anytime to ask questions, browse the manual, replay this tour, or download the PDF System Manual.',
    },
  ],
};
