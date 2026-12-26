import { Router, Request, Response } from 'express';
import { query, queryOne } from '../db/client';
import { logger } from '../lib/logger';
import { requireRole } from '../middleware/auth';
import { resolveTenantSlugFromHost } from '../middleware/tenant';

const router = Router();

// ─── PROTECTED ROUTES (Super Admin only) ─────────────────────

// GET /api/tenants — List all tenants (Super Admin only)
router.get('/', requireRole('SUPER_ADMIN'), async (req: Request, res: Response) => {
  try {
    const list = await query(
      `SELECT t.*, 
              (SELECT COUNT(*) FROM loans WHERE tenant_id = t.id) as active_loans_count,
              (SELECT COALESCE(SUM(outstanding_balance), 0) FROM loans WHERE tenant_id = t.id) as portfolio_size
       FROM tenants t 
       ORDER BY t.created_at DESC`
    );
    res.json(list);
  } catch (err) {
    logger.error('Failed to list tenants', err);
    res.status(500).json({ error: 'Failed to list tenants' });
  }
});

// POST /api/tenants — Provision a new tenant
router.post('/', requireRole('SUPER_ADMIN'), async (req: Request, res: Response) => {
  try {
    const { name, slug, domain, logoUrl, primaryColor, ncrNumber, apiCreditBal,
            calculatorMinAmount, calculatorMaxAmount, calculatorDefaultAmount,
            calculatorMinTerm, calculatorMaxTerm, calculatorDefaultTerm } = req.body;
    if (!name || !slug) return res.status(400).json({ error: 'Tenant name and slug are required' });

    const [existing] = await query('SELECT id FROM tenants WHERE slug = $1', [slug.toLowerCase().trim()]);
    if (existing) return res.status(400).json({ error: 'Tenant slug already exists' });

    // Check domain uniqueness if provided
    if (domain) {
      const [domainTaken] = await query('SELECT id FROM tenants WHERE domain = $1', [domain.trim()]);
      if (domainTaken) return res.status(400).json({ error: 'Domain is already registered to another tenant' });
    }

    const [tenant] = await query<Record<string, any>>(
      `INSERT INTO tenants (name, slug, domain, logo_url, primary_color, ncr_number, api_credit_bal,
                            calculator_min_amount, calculator_max_amount, calculator_default_amount,
                            calculator_min_term, calculator_max_term, calculator_default_term)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING *`,
      [
        name,
        slug.toLowerCase().trim(),
        domain || null,
        logoUrl || null,
        primaryColor || '#00D4FF',
        ncrNumber || null,
        Number(apiCreditBal) || 1000,
        Number(calculatorMinAmount) || 500,
        Number(calculatorMaxAmount) || 8000,
        Number(calculatorDefaultAmount) || 3000,
        Number(calculatorMinTerm) || 1,
        Number(calculatorMaxTerm) || 12,
        Number(calculatorDefaultTerm) || 3,
      ]
    );

    logger.info(`SaaS Tenant created: ${tenant.name} (${tenant.slug})`);
    res.status(201).json(tenant);
  } catch (err) {
    logger.error('Failed to create tenant', err);
    res.status(500).json({ error: 'Failed to create tenant' });
  }
});

// PUT /api/tenants/:id — Update tenant details or active status
router.put('/:id', requireRole('SUPER_ADMIN'), async (req: Request, res: Response) => {
  try {
    const { name, domain, logoUrl, primaryColor, ncrNumber, apiCreditBal, isActive,
            customDomainVerified } = req.body;
    const tenant = await queryOne('SELECT id FROM tenants WHERE id = $1', [req.params.id]);
    if (!tenant) return res.status(404).json({ error: 'Tenant not found' });

    // Check domain uniqueness if changing domain
    if (domain) {
      const [domainTaken] = await query('SELECT id FROM tenants WHERE domain = $1 AND id != $2', [domain.trim(), req.params.id]);
      if (domainTaken) return res.status(400).json({ error: 'Domain is already registered to another tenant' });
    }

    const [updated] = await query<Record<string, any>>(
      `UPDATE tenants
       SET name = COALESCE($1, name),
           domain = COALESCE($2, domain),
           logo_url = COALESCE($3, logo_url),
           primary_color = COALESCE($4, primary_color),
           ncr_number = COALESCE($5, ncr_number),
           api_credit_bal = COALESCE($6, api_credit_bal),
           is_active = COALESCE($7, is_active),
           custom_domain_verified = COALESCE($8, custom_domain_verified),
           updated_at = NOW()
       WHERE id = $9
       RETURNING *`,
      [
        name,
        domain,
        logoUrl,
        primaryColor,
        ncrNumber,
        apiCreditBal !== undefined ? Number(apiCreditBal) : null,
        isActive !== undefined ? isActive : null,
        customDomainVerified !== undefined ? customDomainVerified : null,
        req.params.id
      ]
    );

    res.json(updated);
  } catch (err) {
    logger.error('Failed to update tenant', err);
    res.status(500).json({ error: 'Failed to update tenant' });
  }
});

// GET /api/tenants/stats — Aggregated SaaS portfolio stats
router.get('/stats', requireRole('SUPER_ADMIN'), async (req: Request, res: Response) => {
  try {
    const [stats] = await query<Record<string, string>>(`
      SELECT 
        (SELECT COUNT(*) FROM tenants) as total_tenants,
        (SELECT COUNT(*) FROM loans) as total_loans,
        (SELECT COALESCE(SUM(outstanding_balance), 0) FROM loans) as total_portfolio_size,
        (SELECT COUNT(*) FROM borrowers) as total_borrowers,
        (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE status = 'COLLECTED') as total_collected
    `);
    
    // Monthly stats group by tenant
    const tenantStats = await query(`
      SELECT t.id, t.name, t.slug,
             COUNT(l.id) as active_loans,
             COALESCE(SUM(l.outstanding_balance), 0) as portfolio_balance
      FROM tenants t
      LEFT JOIN loans l ON l.tenant_id = t.id
      GROUP BY t.id, t.name, t.slug
    `);

    res.json({
      summary: {
        totalTenants: Number(stats.total_tenants),
        totalLoans: Number(stats.total_loans),
        totalPortfolioSize: Number(stats.total_portfolio_size),
        totalBorrowers: Number(stats.total_borrowers),
        totalCollected: Number(stats.total_collected),
      },
      tenants: tenantStats
    });
  } catch (err) {
    logger.error('Failed to fetch SaaS stats', err);
    res.status(500).json({ error: 'Failed to fetch SaaS stats' });
  }
});

export default router;
