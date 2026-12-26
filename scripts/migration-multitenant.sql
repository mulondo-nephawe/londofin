-- ============================================================
-- MIGRATION: MULTI-TENANT CONSTRAINTS
-- ============================================================

-- 1. Create tenants table
CREATE TABLE IF NOT EXISTS tenants (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name              VARCHAR(100) NOT NULL,
  slug              VARCHAR(100) UNIQUE NOT NULL,
  domain            VARCHAR(255) UNIQUE,
  logo_url          TEXT,
  primary_color     VARCHAR(7) DEFAULT '#00D4FF',
  ncr_number        VARCHAR(50),
  api_credit_bal    INT DEFAULT 1000,
  is_active         BOOLEAN DEFAULT TRUE,
  created_at        TIMESTAMPTZ DEFAULT NOW(),
  updated_at        TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Seed default tenant
INSERT INTO tenants (name, slug, domain, logo_url, primary_color, ncr_number)
VALUES ('Londolani Financial Services', 'londolani-financial', 'londolanifinancial.co.za', '/logos/londolani.svg', '#6C5CE7', 'NCRCP21001')
ON CONFLICT (slug) DO NOTHING;

-- 3. Add tenant_id columns to scoped tables
ALTER TABLE users ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES tenants(id) ON DELETE RESTRICT;
ALTER TABLE borrowers ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES tenants(id) ON DELETE RESTRICT;
ALTER TABLE loans ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES tenants(id) ON DELETE RESTRICT;
ALTER TABLE mandates ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES tenants(id) ON DELETE RESTRICT;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES tenants(id) ON DELETE RESTRICT;
ALTER TABLE ncr_submissions ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES tenants(id) ON DELETE RESTRICT;
ALTER TABLE l700_exports ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES tenants(id) ON DELETE RESTRICT;
ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES tenants(id) ON DELETE RESTRICT;

-- 4. Associate existing items with the default operator tenant
DO $$
DECLARE
  default_tenant_id UUID;
BEGIN
  SELECT id INTO default_tenant_id FROM tenants WHERE slug = 'londolani-financial';

  UPDATE users SET tenant_id = default_tenant_id WHERE tenant_id IS NULL;
  UPDATE borrowers SET tenant_id = default_tenant_id WHERE tenant_id IS NULL;
  UPDATE loans SET tenant_id = default_tenant_id WHERE tenant_id IS NULL;
  UPDATE mandates SET tenant_id = default_tenant_id WHERE tenant_id IS NULL;
  UPDATE payments SET tenant_id = default_tenant_id WHERE tenant_id IS NULL;
  UPDATE ncr_submissions SET tenant_id = default_tenant_id WHERE tenant_id IS NULL;
  UPDATE l700_exports SET tenant_id = default_tenant_id WHERE tenant_id IS NULL;
  UPDATE audit_log SET tenant_id = default_tenant_id WHERE tenant_id IS NULL;
END $$;

-- 5. Seed Super Admin user (not associated with any specific tenant)
INSERT INTO users (email, password_hash, full_name, role, tenant_id)
VALUES (
  'superadmin@loanmaster.co.za',
  crypt('Admin@2025!', gen_salt('bf')),
  'Platform Super Administrator',
  'SUPER_ADMIN',
  NULL
)
ON CONFLICT (email) DO NOTHING;
