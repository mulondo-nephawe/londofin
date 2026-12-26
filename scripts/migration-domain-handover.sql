-- =====================================================
-- Migration: Domain Handover & Calculator Config
-- Run against PostgreSQL (loanmaster_db)
-- =====================================================

-- 1. Add custom domain tracking columns
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS custom_domain_verified BOOLEAN DEFAULT FALSE;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS dashboard_subdomain VARCHAR(100);

-- 2. Add calculator configuration columns (per-tenant loan limits)
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS calculator_min_amount NUMERIC(12,2) DEFAULT 500;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS calculator_max_amount NUMERIC(12,2) DEFAULT 8000;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS calculator_default_amount NUMERIC(12,2) DEFAULT 3000;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS calculator_min_term INTEGER DEFAULT 1;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS calculator_max_term INTEGER DEFAULT 12;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS calculator_default_term INTEGER DEFAULT 3;

-- 3. Create unique index on domain for fast lookups and uniqueness enforcement
CREATE UNIQUE INDEX IF NOT EXISTS idx_tenants_domain_unique 
ON tenants (domain) WHERE domain IS NOT NULL;

-- 4. Create index on slug for fast subdomain resolution
CREATE INDEX IF NOT EXISTS idx_tenants_slug ON tenants (slug);

-- 5. Update the default tenant with calculator defaults
UPDATE tenants 
SET calculator_min_amount = 500,
    calculator_max_amount = 8000,
    calculator_default_amount = 3000,
    calculator_min_term = 1,
    calculator_max_term = 12,
    calculator_default_term = 3
WHERE slug = (SELECT slug FROM tenants ORDER BY created_at ASC LIMIT 1);

-- Verify
SELECT name, slug, domain, custom_domain_verified, 
       calculator_min_amount, calculator_max_amount 
FROM tenants;
