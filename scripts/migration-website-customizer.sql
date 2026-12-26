-- =====================================================
-- Migration: Tenant Website Customizer Config
-- Run against PostgreSQL (loanmaster_pro)
-- =====================================================

-- Add landing page configuration JSONB column
ALTER TABLE tenants 
ADD COLUMN IF NOT EXISTS landing_page_config JSONB DEFAULT '{
  "hero": {
    "title": "Get up to R8,000 deposited fast",
    "subtitle": "Quick, digital loan applications with transparent rates. No hidden fees.",
    "cta_text": "Apply Now",
    "hero_image_url": null
  },
  "features": [
    {
      "title": "Lightning Fast Approvals",
      "desc": "Our automated system assesses your application quickly. Payouts within 24-48 hours."
    },
    {
      "title": "Unmatched Transparency",
      "desc": "We believe in honest, straightforward lending. What you see is what you pay."
    }
  ],
  "contact": {
    "phone": "0800 123 456",
    "email": "info@tenantdomain.co.za",
    "address": "Johannesburg, South Africa"
  }
}'::jsonb;

-- Update all existing tenants to have the default config
UPDATE tenants 
SET landing_page_config = '{
  "hero": {
    "title": "Get up to R8,000 deposited fast",
    "subtitle": "Quick, digital loan applications with transparent rates. No hidden fees.",
    "cta_text": "Apply Now",
    "hero_image_url": null
  },
  "features": [
    {
      "title": "Lightning Fast Approvals",
      "desc": "Our automated system assesses your application quickly. Payouts within 24-48 hours."
    },
    {
      "title": "Unmatched Transparency",
      "desc": "We believe in honest, straightforward lending. What you see is what you pay."
    }
  ],
  "contact": {
    "phone": "0800 123 456",
    "email": "info@tenantdomain.co.za",
    "address": "Johannesburg, South Africa"
  }
}'::jsonb
WHERE landing_page_config IS NULL;
