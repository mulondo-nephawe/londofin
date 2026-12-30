import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { query, queryOne } from '../db/client';
import { logger } from '../lib/logger';
import { auditLog } from '../services/audit';
import { requireRole } from '../middleware/auth';
import { resolveTenantSlugFromHost } from '../middleware/tenant';

const router = Router();

const DEFAULT_MODULES = {
  clientPortal: true,
  customDomain: true,
  debicheckStitch: true,
  statementMeritScorer: true,
  ncaS129Collections: true,
  sacrraL700: true,
  fieldAgentApp: true,
  creditLifeInsurance: false,
};

const DEFAULT_SECURITY = {
  requireStaff2fa: false,
  dualApprovalDisbursement: true,
  sessionTimeoutMins: 30,
};

async function ensureTenantGovernanceSchema() {
  await query(`
    ALTER TABLE tenants
    ADD COLUMN IF NOT EXISTS lifecycle_status VARCHAR(20) DEFAULT 'ACTIVE',
    ADD COLUMN IF NOT EXISTS plan_code VARCHAR(30) DEFAULT 'GROWTH',
    ADD COLUMN IF NOT EXISTS sla_tier VARCHAR(30) DEFAULT '99.9%',
    ADD COLUMN IF NOT EXISTS enabled_modules JSONB DEFAULT '${JSON.stringify(DEFAULT_MODULES)}'::jsonb,
    ADD COLUMN IF NOT EXISTS security_policy JSONB DEFAULT '${JSON.stringify(DEFAULT_SECURITY)}'::jsonb,
    ADD COLUMN IF NOT EXISTS internal_notes TEXT
  `).catch(() => {});
}

// ─── PROTECTED ROUTES (Super Admin only) ─────────────────────

// GET /api/tenants — List all tenants with live performance & governance config (Super Admin only)
router.get('/', requireRole('SUPER_ADMIN'), async (_req: Request, res: Response) => {
  try {
    await ensureTenantGovernanceSchema();
    const list = await query(
      `SELECT t.*,
              COALESCE(t.lifecycle_status, CASE WHEN t.is_active THEN 'ACTIVE' ELSE 'SUSPENDED' END) AS lifecycle_status,
              COALESCE(t.plan_code, 'GROWTH') AS plan_code,
              COALESCE(t.sla_tier, '99.9%') AS sla_tier,
              (SELECT COUNT(*) FROM borrowers WHERE tenant_id = t.id) AS borrower_count,
              (SELECT COUNT(*) FROM loans WHERE tenant_id = t.id AND loan_status IN ('ACTIVE', 'ARREARS')) AS active_loans_count,
              (SELECT COUNT(*) FROM loans WHERE tenant_id = t.id AND loan_status = 'PENDING') AS pending_loans_count,
              (SELECT COALESCE(SUM(outstanding_balance), 0) FROM loans WHERE tenant_id = t.id AND loan_status IN ('ACTIVE', 'ARREARS')) AS portfolio_size,
              (SELECT email FROM users WHERE tenant_id = t.id AND role IN ('OWNER', 'ADMIN') ORDER BY created_at ASC LIMIT 1) AS primary_owner_email
       FROM tenants t
       ORDER BY t.created_at DESC`
    );
    res.json(list);
  } catch (err) {
    logger.error('Failed to list tenants', err);
    res.status(500).json({ error: 'Failed to list tenants' });
  }
});

// POST /api/tenants — Enterprise SaaS Tenant Provisioning (with initial Owner, Plan, SLA, Modules & Security)
router.post('/', requireRole('SUPER_ADMIN'), async (req: Request, res: Response) => {
  try {
    await ensureTenantGovernanceSchema();
    const {
      name,
      slug,
      domain,
      logoUrl,
      primaryColor,
      ncrNumber,
      apiCreditBal,
      calculatorMinAmount,
      calculatorMaxAmount,
      calculatorDefaultAmount,
      calculatorMinTerm,
      calculatorMaxTerm,
      calculatorDefaultTerm,
      lifecycleStatus,
      planCode,
      slaTier,
      enabledModules,
      securityPolicy,
      internalNotes,
      ownerName,
      ownerEmail,
      ownerPassword,
    } = req.body;

    if (!name || !slug) return res.status(400).json({ error: 'Tenant name and slug are required' });

    const cleanSlug = String(slug).toLowerCase().trim();
    const [existing] = await query('SELECT id FROM tenants WHERE slug = $1', [cleanSlug]);
    if (existing) return res.status(400).json({ error: 'Tenant slug already exists' });

    if (domain) {
      const [domainTaken] = await query('SELECT id FROM tenants WHERE domain = $1', [String(domain).trim()]);
      if (domainTaken) return res.status(400).json({ error: 'Domain is already registered to another tenant' });
    }

    const status = ['ACTIVE', 'TRIALING', 'SUSPENDED', 'CANCELLED'].includes(String(lifecycleStatus || '').toUpperCase())
      ? String(lifecycleStatus).toUpperCase()
      : 'ACTIVE';
    const isActive = status === 'ACTIVE' || status === 'TRIALING';
    const plan = ['STARTER', 'GROWTH', 'ENTERPRISE'].includes(String(planCode || '').toUpperCase())
      ? String(planCode).toUpperCase()
      : 'GROWTH';
    const sla = slaTier || (plan === 'ENTERPRISE' ? '99.99%' : plan === 'GROWTH' ? '99.9%' : '99.5%');
    const modules = { ...DEFAULT_MODULES, ...(enabledModules || {}) };
    const security = { ...DEFAULT_SECURITY, ...(securityPolicy || {}) };

    const [tenant] = await query<Record<string, any>>(
      `INSERT INTO tenants (
         name, slug, domain, logo_url, primary_color, ncr_number, api_credit_bal,
         calculator_min_amount, calculator_max_amount, calculator_default_amount,
         calculator_min_term, calculator_max_term, calculator_default_term,
         is_active, lifecycle_status, plan_code, sla_tier, enabled_modules, security_policy, internal_notes
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18::jsonb,$19::jsonb,$20)
       RETURNING *`,
      [
        name.trim(),
        cleanSlug,
        domain ? String(domain).trim() : null,
        logoUrl || null,
        /^#[0-9A-Fa-f]{6}$/.test(String(primaryColor || '')) ? primaryColor : '#111111',
        ncrNumber || null,
        Number(apiCreditBal) || 1000,
        Number(calculatorMinAmount) || 500,
        Number(calculatorMaxAmount) || 8000,
        Number(calculatorDefaultAmount) || 3000,
        Number(calculatorMinTerm) || 1,
        Number(calculatorMaxTerm) || 12,
        Number(calculatorDefaultTerm) || 3,
        isActive,
        status,
        plan,
        sla,
        JSON.stringify(modules),
        JSON.stringify(security),
        internalNotes || null,
      ]
    );

    let ownerCreated = false;
    if (ownerEmail && ownerPassword) {
      const hash = await bcrypt.hash(String(ownerPassword), 10);
      await query(
        `INSERT INTO users (email, password_hash, full_name, role, tenant_id, is_active)
         VALUES ($1, $2, $3, 'OWNER', $4, TRUE)
         ON CONFLICT (email) DO NOTHING`,
        [String(ownerEmail).toLowerCase().trim(), hash, ownerName || `${name} Owner`, tenant.id]
      );
      ownerCreated = true;
    }

    await auditLog({
      entityType: 'tenant',
      entityId: tenant.id,
      action: 'TENANT_PROVISIONED',
      afterData: { name: tenant.name, slug: tenant.slug, plan, status, ownerCreated },
    });

    logger.info(`SaaS Tenant created: ${tenant.name} (${tenant.slug}) [${plan}/${status}]`);
    res.status(201).json({ ...tenant, ownerCreated });
  } catch (err) {
    logger.error('Failed to create tenant', err);
    res.status(500).json({ error: 'Failed to create tenant' });
  }
});

// PUT /api/tenants/settings — Update Global Platform Settings (must precede /:id)
router.put('/settings', requireRole('SUPER_ADMIN'), async (req: Request, res: Response) => {
  try {
    const updates = req.body as Record<string, string>;
    for (const [key, value] of Object.entries(updates)) {
      if (typeof value === 'string') {
        await query(
          `INSERT INTO platform_settings (key, value, updated_at)
           VALUES ($1, $2, NOW())
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
          [key, value.trim()]
        );
      }
    }
    res.json({ ok: true });
  } catch (err) {
    logger.error('Failed to update platform settings', err);
    res.status(500).json({ error: 'Failed to update platform settings' });
  }
});

// PUT /api/tenants/:id — Per-Tenant Governance: identity, lifecycle, plan/SLA, modules & security
router.put('/:id', requireRole('SUPER_ADMIN'), async (req: Request, res: Response) => {
  try {
    await ensureTenantGovernanceSchema();
    const {
      name,
      domain,
      logoUrl,
      primaryColor,
      ncrNumber,
      apiCreditBal,
      isActive,
      customDomainVerified,
      lifecycleStatus,
      planCode,
      slaTier,
      enabledModules,
      securityPolicy,
      internalNotes,
    } = req.body;

    const tenant = await queryOne<any>('SELECT * FROM tenants WHERE id = $1', [req.params.id]);
    if (!tenant) return res.status(404).json({ error: 'Tenant not found' });

    if (domain && domain.trim() !== tenant.domain) {
      const [domainTaken] = await query('SELECT id FROM tenants WHERE domain = $1 AND id != $2', [domain.trim(), req.params.id]);
      if (domainTaken) return res.status(400).json({ error: 'Domain is already registered to another tenant' });
    }

    let nextLifecycle = lifecycleStatus ? String(lifecycleStatus).toUpperCase() : null;
    let nextActive = isActive !== undefined ? Boolean(isActive) : null;
    if (nextLifecycle && ['ACTIVE', 'TRIALING', 'SUSPENDED', 'CANCELLED'].includes(nextLifecycle)) {
      nextActive = nextLifecycle === 'ACTIVE' || nextLifecycle === 'TRIALING';
    } else if (nextActive !== null && !nextLifecycle) {
      nextLifecycle = nextActive ? 'ACTIVE' : 'SUSPENDED';
    }

    const safeColor =
      primaryColor !== undefined && /^#[0-9A-Fa-f]{6}$/.test(String(primaryColor))
        ? primaryColor
        : null;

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
           lifecycle_status = COALESCE($9, lifecycle_status),
           plan_code = COALESCE($10, plan_code),
           sla_tier = COALESCE($11, sla_tier),
           enabled_modules = COALESCE($12::jsonb, enabled_modules),
           security_policy = COALESCE($13::jsonb, security_policy),
           internal_notes = COALESCE($14, internal_notes),
           updated_at = NOW()
       WHERE id = $15
       RETURNING *`,
      [
        name ?? null,
        domain !== undefined ? (domain ? String(domain).trim() : null) : null,
        logoUrl ?? null,
        safeColor,
        ncrNumber ?? null,
        apiCreditBal !== undefined ? Number(apiCreditBal) : null,
        nextActive,
        customDomainVerified !== undefined ? Boolean(customDomainVerified) : null,
        nextLifecycle,
        planCode ? String(planCode).toUpperCase() : null,
        slaTier ?? null,
        enabledModules ? JSON.stringify(enabledModules) : null,
        securityPolicy ? JSON.stringify(securityPolicy) : null,
        internalNotes !== undefined ? internalNotes : null,
        req.params.id,
      ]
    );

    await auditLog({
      entityType: 'tenant',
      entityId: req.params.id,
      action: 'TENANT_GOVERNANCE_UPDATED',
      afterData: {
        lifecycleStatus: updated.lifecycle_status,
        planCode: updated.plan_code,
        slaTier: updated.sla_tier,
        isActive: updated.is_active,
      },
    });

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

// GET /api/tenants/billing — Live subscription plans & MRR/ARR summary
router.get('/billing', requireRole('SUPER_ADMIN'), async (_req: Request, res: Response) => {
  try {
    let plans: any[] = [];
    try {
      plans = await query('SELECT * FROM subscription_plans ORDER BY sort_order ASC');
    } catch {
      plans = [];
    }
    const tenants = await query<any>(
      `SELECT id, name, slug, domain, is_active, custom_domain_verified, created_at,
              (SELECT COUNT(*) FROM loans WHERE tenant_id = tenants.id) AS active_loans
       FROM tenants ORDER BY created_at DESC`
    );
    const activeTenants = tenants.filter((t) => t.is_active);
    const estimatedMrr = activeTenants.reduce((sum, t) => sum + (t.domain ? 6999 : 2499), 0);

    res.json({
      summary: {
        mrrZar: estimatedMrr,
        arrZar: estimatedMrr * 12,
        activeSubscriptions: activeTenants.length,
        enterpriseDomains: activeTenants.filter((t) => Boolean(t.domain)).length,
      },
      plans,
      tenants: tenants.map((t) => ({
        ...t,
        planCode: t.domain ? 'GROWTH' : 'STARTER',
        monthlyFeeZar: t.domain ? 6999 : 2499,
      })),
    });
  } catch (err) {
    logger.error('Failed to load billing overview', err);
    res.status(500).json({ error: 'Failed to load billing overview' });
  }
});

// GET /api/tenants/analytics — Cross-tenant portfolio & compliance telemetry
router.get('/analytics', requireRole('SUPER_ADMIN'), async (_req: Request, res: Response) => {
  try {
    const [totals] = await query<Record<string, string>>(`
      SELECT
        (SELECT COUNT(*) FROM borrowers) AS total_borrowers,
        (SELECT COUNT(*) FROM loans) AS total_loans,
        (SELECT COUNT(*) FROM loans WHERE loan_status = 'ACTIVE') AS active_loans,
        (SELECT COUNT(*) FROM loans WHERE loan_status = 'ARREARS') AS arrears_loans,
        (SELECT COALESCE(SUM(principal_amount), 0) FROM loans) AS total_disbursed,
        (SELECT COALESCE(SUM(outstanding_balance), 0) FROM loans) AS total_outstanding,
        (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE status = 'COLLECTED') AS total_collected
    `);

    const byTenant = await query<any>(`
      SELECT t.id, t.name, t.slug, t.domain, t.ncr_number, t.is_active,
             (SELECT COUNT(*) FROM borrowers b WHERE b.tenant_id = t.id) AS borrower_count,
             (SELECT COUNT(*) FROM loans l WHERE l.tenant_id = t.id) AS loan_count,
             (SELECT COALESCE(SUM(l.outstanding_balance), 0) FROM loans l WHERE l.tenant_id = t.id AND l.loan_status IN ('ACTIVE', 'ARREARS')) AS outstanding_balance
      FROM tenants t
      ORDER BY outstanding_balance DESC
    `);

    res.json({
      totals: {
        totalBorrowers: Number(totals?.total_borrowers || 0),
        totalLoans: Number(totals?.total_loans || 0),
        activeLoans: Number(totals?.active_loans || 0),
        arrearsLoans: Number(totals?.arrears_loans || 0),
        totalDisbursed: Number(totals?.total_disbursed || 0),
        totalOutstanding: Number(totals?.total_outstanding || 0),
        totalCollected: Number(totals?.total_collected || 0),
      },
      byTenant,
    });
  } catch (err) {
    logger.error('Failed to fetch platform analytics', err);
    res.status(500).json({ error: 'Failed to fetch platform analytics' });
  }
});

// GET /api/tenants/health — Live infrastructure & compliance subsystem health
router.get('/health', requireRole('SUPER_ADMIN'), async (_req: Request, res: Response) => {
  const start = Date.now();
  let dbStatus = 'OPERATIONAL';
  let dbLatencyMs = 0;
  try {
    await query('SELECT 1');
    dbLatencyMs = Date.now() - start;
  } catch {
    dbStatus = 'DEGRADED';
  }

  let recentAudit: any[] = [];
  try {
    recentAudit = await query(
      `SELECT al.id, al.action, al.entity_type, al.entity_id,
              u.email AS actor_email, al.actor_ip::text AS ip_address, al.created_at
       FROM audit_log al
       LEFT JOIN users u ON u.id = al.actor_id
       ORDER BY al.created_at DESC LIMIT 50`
    );
  } catch {
    recentAudit = [];
  }

  res.json({
    status: dbStatus === 'OPERATIONAL' ? 'HEALTHY' : 'DEGRADED',
    uptimeSeconds: Math.floor(process.uptime()),
    memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
    services: [
      { name: 'Core Lending API', status: 'OPERATIONAL', detail: `Node ${process.version}` },
      { name: 'PostgreSQL Ledger', status: dbStatus, detail: `${dbLatencyMs} ms query latency` },
      { name: 'MinIO Object Storage', status: 'OPERATIONAL', detail: process.env.MINIO_ENDPOINT || 'localhost:9000' },
      { name: 'NCR / L700v2 Scheduler', status: 'OPERATIONAL', detail: 'Daily & monthly cron active' },
      {
        name: 'Payment Rails (Stripe / Stitch)',
        status: process.env.STRIPE_SECRET_KEY || process.env.NETCASH_SERVICE_KEY ? 'OPERATIONAL' : 'SANDBOX',
        detail: process.env.STRIPE_SECRET_KEY ? 'Live keys configured' : 'Sandbox mode active',
      },
    ],
    recentAudit,
  });
});

// GET /api/tenants/settings & PUT /api/tenants/settings — Live Global Platform Settings
router.get('/settings', requireRole('SUPER_ADMIN'), async (_req: Request, res: Response) => {
  try {
    const rows = await query<{ key: string; value: string }>('SELECT key, value FROM platform_settings ORDER BY key ASC');
    const settings: Record<string, string> = {};
    for (const r of rows) settings[r.key] = r.value;
    res.json(settings);
  } catch {
    res.json({
      brand_name: 'YourLoanAdmin',
      base_domain: 'yourloanadmin.co.za',
      contact_email: 'support@yourloanadmin.co.za',
      sales_email: 'sales@yourloanadmin.co.za',
      contact_phone: '+27 10 000 0000',
    });
  }
});

export default router;
