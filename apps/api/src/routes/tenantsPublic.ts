import { Router, Request, Response } from 'express';
import { queryOne } from '../db/client';
import { logger } from '../lib/logger';
import { resolveTenantSlugFromHost } from '../middleware/tenant';

const router = Router();

/**
 * GET /api/tenants/resolve/:hostname
 * 
 * Public endpoint for the client portal to resolve tenant configuration
 * by the incoming hostname. Supports:
 *   - Platform subdomains: lendgo.yourloanadmin.co.za → slug "lendgo"
 *   - Custom domains: lendgo.africa → domain lookup
 *   - Localhost dev: lendgo.localhost → slug "lendgo"
 * 
 * Returns tenant branding config (name, colors, logo, NCR#, calculator limits, and landing page content).
 */
router.get('/:hostname', async (req: Request, res: Response) => {
  try {
    const hostname = req.params.hostname.split(':')[0].toLowerCase().replace(/^www\./, ''); // Strip port and leading www.
    
    // 1. Try subdomain resolution
    const slug = resolveTenantSlugFromHost(hostname);
    let tenant;
    
    if (slug) {
      tenant = await queryOne<Record<string, any>>(
        `SELECT id, name, slug, domain, logo_url, primary_color, ncr_number,
                custom_domain_verified, is_active, landing_page_config,
                calculator_min_amount, calculator_max_amount, calculator_default_amount,
                calculator_min_term, calculator_max_term, calculator_default_term
         FROM tenants WHERE slug = $1 AND is_active = true`,
        [slug]
      );
    }
    
    // 2. If no subdomain match, try custom domain lookup
    if (!tenant) {
      tenant = await queryOne<Record<string, any>>(
        `SELECT id, name, slug, domain, logo_url, primary_color, ncr_number,
                custom_domain_verified, is_active, landing_page_config,
                calculator_min_amount, calculator_max_amount, calculator_default_amount,
                calculator_min_term, calculator_max_term, calculator_default_term
         FROM tenants WHERE domain = $1 AND is_active = true`,
        [hostname]
      );
    }
    
    // 3. Fallback to default tenant if localhost or dev
    if (!tenant && (hostname === 'localhost' || hostname === '127.0.0.1')) {
      tenant = await queryOne<Record<string, any>>(
        `SELECT id, name, slug, domain, logo_url, primary_color, ncr_number,
                custom_domain_verified, is_active, landing_page_config,
                calculator_min_amount, calculator_max_amount, calculator_default_amount,
                calculator_min_term, calculator_max_term, calculator_default_term
         FROM tenants WHERE is_active = true ORDER BY created_at ASC LIMIT 1`
      );
    }
    
    if (!tenant) {
      return res.status(404).json({ error: 'No active tenant found for this domain.' });
    }
    
    // Format response for the client portal
    res.json({
      id: tenant.id,
      name: tenant.name,
      slug: tenant.slug,
      domain: tenant.domain,
      logoUrl: tenant.logo_url,
      primaryColor: tenant.primary_color || '#00D4FF',
      ncrNumber: tenant.ncr_number,
      customDomainVerified: tenant.custom_domain_verified,
      landingPageConfig: tenant.landing_page_config || {
        hero: {
          title: "Get up to R8,000 deposited fast",
          subtitle: "Quick, digital loan applications with transparent rates. No hidden fees.",
          ctaText: "Apply Now",
          heroImageUrl: null
        },
        features: [
          {
            title: "Lightning Fast Approvals",
            desc: "Our automated system assesses your application quickly. Payouts within 24-48 hours."
          },
          {
            title: "Unmatched Transparency",
            desc: "We believe in honest, straightforward lending. What you see is what you pay."
          }
        ],
        contact: {
          phone: "0800 123 456",
          email: `info@${tenant.slug}.co.za`,
          address: "Johannesburg, South Africa"
        }
      },
      calculatorConfig: {
        minAmount: Number(tenant.calculator_min_amount) || 500,
        maxAmount: Number(tenant.calculator_max_amount) || 8000,
        defaultAmount: Number(tenant.calculator_default_amount) || 3000,
        minTerm: Number(tenant.calculator_min_term) || 1,
        maxTerm: Number(tenant.calculator_max_term) || 12,
        defaultTerm: Number(tenant.calculator_default_term) || 3,
      },
    });
  } catch (err) {
    logger.error('Failed to resolve tenant by hostname', err);
    res.status(500).json({ error: 'Failed to resolve tenant' });
  }
});

router.get('/:hostname/products', async (req: Request, res: Response) => {
  try {
    const hostname = req.params.hostname.split(':')[0].toLowerCase().replace(/^www\./, ''); // Normalize host & strip www.
    const slug = resolveTenantSlugFromHost(hostname);
    let tenant;
    if (slug) {
      tenant = await queryOne<Record<string, any>>('SELECT id FROM tenants WHERE slug = $1 AND is_active = true', [slug]);
    }
    if (!tenant) {
      tenant = await queryOne<Record<string, any>>('SELECT id FROM tenants WHERE domain = $1 AND is_active = true', [hostname]);
    }
    if (!tenant && (hostname === 'localhost' || hostname === '127.0.0.1')) {
      tenant = await queryOne<Record<string, any>>('SELECT id FROM tenants WHERE is_active = true ORDER BY created_at ASC LIMIT 1');
    }

    if (!tenant) {
      return res.status(404).json({ error: 'No active tenant found.' });
    }

    // Fetch products
    const { query } = require('../db/client');
    const products = await query(
      'SELECT * FROM loan_products WHERE tenant_id = $1 AND active = TRUE ORDER BY created_at ASC',
      [tenant.id]
    );

    res.json(products);
  } catch (err) {
    logger.error('Failed to fetch public tenant products', err);
    res.status(500).json({ error: 'Failed to fetch products' });
  }
});

export default router;
