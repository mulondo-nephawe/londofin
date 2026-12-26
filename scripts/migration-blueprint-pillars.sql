-- ============================================================
-- YourLoanAdmin (yourloanadmin.co.za) — Blueprint Pillars 01–04
-- Idempotent migration for subscription_plans, platform_settings,
-- contact_submissions, and verified partners.
-- ============================================================

CREATE TABLE IF NOT EXISTS subscription_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(40) UNIQUE NOT NULL,
  name VARCHAR(100) NOT NULL,
  tagline VARCHAR(255),
  monthly_price_zar NUMERIC(12,2) NOT NULL,
  annual_price_zar NUMERIC(12,2),
  max_active_loans INTEGER NOT NULL DEFAULT 500,
  max_users INTEGER NOT NULL DEFAULT 10,
  custom_domain_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  features JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS platform_settings (
  key VARCHAR(80) PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS contact_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_type VARCHAR(30) NOT NULL DEFAULT 'DEMO', -- DEMO | PARTNER | SUPPORT
  full_name VARCHAR(150) NOT NULL,
  company_name VARCHAR(150),
  email VARCHAR(150) NOT NULL,
  phone VARCHAR(40),
  ncr_number VARCHAR(50),
  message TEXT,
  status VARCHAR(30) NOT NULL DEFAULT 'NEW', -- NEW | CONTACTED | APPROVED | ARCHIVED
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS partners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_name VARCHAR(150) NOT NULL,
  contact_name VARCHAR(150) NOT NULL,
  email VARCHAR(150) UNIQUE NOT NULL,
  phone VARCHAR(40),
  category VARCHAR(80) NOT NULL DEFAULT 'CREDIT_COLLECTION',
  verification_status VARCHAR(30) NOT NULL DEFAULT 'PENDING', -- PENDING | VERIFIED | SUSPENDED
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed default public pricing plans (ZAR)
INSERT INTO subscription_plans (code, name, tagline, monthly_price_zar, annual_price_zar, max_active_loans, max_users, custom_domain_enabled, features, is_public, is_featured, sort_order)
VALUES
  (
    'STARTER',
    'Starter Lender',
    'For newly registered NCR micro-lenders launching digital origination.',
    2499.00,
    24990.00,
    500,
    5,
    FALSE,
    '["Subdomain on yourloanadmin.co.za","NCA S80/S81 Affordability & Contracts","Form 39 & Form 40 Auto-Prefill","Deterministic Bill-Pay & Batch CSV"]'::jsonb,
    TRUE,
    FALSE,
    1
  ),
  (
    'GROWTH',
    'Institutional Growth',
    'Full compliance, automated collections, and mobile field officers.',
    6999.00,
    69990.00,
    5000,
    25,
    TRUE,
    '["Custom Domain (e.g. londofin.co.za)","Mobile Loan Officer Field App (/agent)","SACRRA L700v2 1-Click Bureau Exports","Stripe + Stitch / DebiCheck Rails","Dual-Approval Payout Gates"]'::jsonb,
    TRUE,
    TRUE,
    2
  ),
  (
    'ENTERPRISE',
    'Enterprise Credit Group',
    'Multi-branch lending groups, dedicated SLAs, and partner ecosystems.',
    14999.00,
    149990.00,
    50000,
    200,
    TRUE,
    '["Unlimited Custom Domains & Branches","Verified Partner & Collections Portal","Custom API & Webhook Integrations","Dedicated Compliance & Audit Exports","Priority SLA & Onboarding"]'::jsonb,
    TRUE,
    FALSE,
    3
  )
ON CONFLICT (code) DO NOTHING;

-- Seed default platform settings
INSERT INTO platform_settings (key, value)
VALUES
  ('brand_name', 'YourLoanAdmin'),
  ('base_domain', 'yourloanadmin.co.za'),
  ('contact_email', 'support@yourloanadmin.co.za'),
  ('sales_email', 'sales@yourloanadmin.co.za'),
  ('contact_phone', '+27 10 000 0000'),
  ('social_linkedin', 'https://linkedin.com'),
  ('social_twitter', 'https://x.com'),
  ('social_instagram', 'https://instagram.com')
ON CONFLICT (key) DO NOTHING;
