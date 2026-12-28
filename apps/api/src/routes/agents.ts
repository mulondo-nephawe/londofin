import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import { query, queryOne } from '../db/client';
import { requireRole } from '../middleware/auth';
import { TenantRequest } from '../middleware/tenant';
import { logger } from '../lib/logger';

const router = Router();

const ALLOWED_STAFF_ROLES = new Set([
  'OWNER',
  'ADMIN',
  'MANAGER',
  'FINANCE_OFFICER',
  'OPERATIONS_SPECIALIST',
  'OFFICE_CLERK',
  'HR_OFFICER',
  'FIELD_AGENT',
  'LOAN_OFFICER',
  'PARTNER',
]);

async function ensureAgentTable() {
  await query(`
    CREATE TABLE IF NOT EXISTS agent_profiles (
      user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      tenant_id UUID,
      mobile VARCHAR(40),
      territory VARCHAR(120),
      base_salary_zar NUMERIC(12,2) NOT NULL DEFAULT 0,
      commission_rate_pct NUMERIC(5,2) NOT NULL DEFAULT 3.50,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

// GET /api/agents — List field agents (default) or ALL tenant staff (?scope=all)
router.get('/', async (req: TenantRequest, res: Response) => {
  try {
    await ensureAgentTable();
    const tenantId = req.tenantId;
    const includeAll = String(req.query.scope || '').toLowerCase() === 'all';

    const roleClause = includeAll
      ? `u.role != 'SUPER_ADMIN'`
      : `u.role IN ('LOAN_OFFICER', 'FIELD_AGENT')`;

    const rows = await query<any>(
      `SELECT u.id, u.full_name, u.email, u.role, u.is_active, u.last_login, u.created_at,
              COALESCE(ap.mobile, '') AS mobile,
              COALESCE(ap.territory, 'Head Office') AS territory,
              COALESCE(ap.base_salary_zar, 0) AS base_salary_zar,
              COALESCE(ap.commission_rate_pct, 3.5) AS commission_rate_pct
       FROM users u
       LEFT JOIN agent_profiles ap ON ap.user_id = u.id
       WHERE ${roleClause}
         AND ($1::uuid IS NULL OR u.tenant_id = $1::uuid)
       ORDER BY u.created_at DESC`,
      [tenantId || null]
    );
    res.json(rows);
  } catch (err) {
    logger.error('Failed to list tenant staff', err);
    res.status(500).json({ error: 'Failed to load staff directory' });
  }
});

// POST /api/agents — Register a staff member or field agent with any institutional role
router.post('/', requireRole('ADMIN', 'MANAGER', 'OWNER', 'HR_OFFICER', 'SUPER_ADMIN'), async (req: TenantRequest, res: Response) => {
  try {
    await ensureAgentTable();
    const tenantId = req.tenantId || null;
    const {
      fullName,
      email,
      password,
      role = 'FIELD_AGENT',
      mobile = '',
      territory = 'Head Office',
      baseSalaryZar = 0,
      commissionRatePct = 3.5,
    } = req.body;

    if (!fullName || !email || !password) {
      return res.status(400).json({ error: 'Full name, email, and initial password are required.' });
    }

    const cleanRole = String(role).trim().toUpperCase();
    if (!ALLOWED_STAFF_ROLES.has(cleanRole)) {
      return res.status(400).json({ error: `Invalid role: ${cleanRole}` });
    }

    const cleanEmail = String(email).toLowerCase().trim();
    const existing = await queryOne('SELECT id FROM users WHERE email = $1', [cleanEmail]);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(String(password), 10);
    const created = await queryOne<any>(
      `INSERT INTO users (email, password_hash, full_name, role, tenant_id, is_active)
       VALUES ($1, $2, $3, $4, $5, TRUE)
       RETURNING id, email, full_name, role, is_active, created_at`,
      [cleanEmail, passwordHash, String(fullName).trim(), cleanRole, tenantId]
    );

    if (created?.id) {
      await query(
        `INSERT INTO agent_profiles (user_id, tenant_id, mobile, territory, base_salary_zar, commission_rate_pct)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (user_id) DO UPDATE
         SET mobile = EXCLUDED.mobile,
             territory = EXCLUDED.territory,
             base_salary_zar = EXCLUDED.base_salary_zar,
             commission_rate_pct = EXCLUDED.commission_rate_pct`,
        [created.id, tenantId, mobile, territory, Number(baseSalaryZar) || 0, Number(commissionRatePct) || 0]
      );
    }

    res.status(201).json({
      ...created,
      mobile,
      territory,
      base_salary_zar: Number(baseSalaryZar) || 0,
      commission_rate_pct: Number(commissionRatePct) || 0,
    });
  } catch (err) {
    logger.error('Failed to register staff member', err);
    res.status(500).json({ error: 'Failed to register staff member' });
  }
});

// PATCH /api/agents/:id/role — Update a staff member's institutional RBAC role
router.patch('/:id/role', requireRole('ADMIN', 'OWNER', 'MANAGER', 'HR_OFFICER', 'SUPER_ADMIN'), async (req: TenantRequest, res: Response) => {
  try {
    const cleanRole = String(req.body.role || '').trim().toUpperCase();
    if (!ALLOWED_STAFF_ROLES.has(cleanRole)) {
      return res.status(400).json({ error: `Invalid role: ${cleanRole}` });
    }
    const tenantId = req.tenantId;
    const updated = tenantId
      ? await queryOne(
          'UPDATE users SET role = $1 WHERE id = $2 AND tenant_id = $3 RETURNING id, email, full_name, role, is_active',
          [cleanRole, req.params.id, tenantId]
        )
      : await queryOne(
          'UPDATE users SET role = $1 WHERE id = $2 RETURNING id, email, full_name, role, is_active',
          [cleanRole, req.params.id]
        );
    if (!updated) return res.status(404).json({ error: 'Staff member not found' });
    res.json(updated);
  } catch (err) {
    logger.error('Failed to update staff role', err);
    res.status(500).json({ error: 'Failed to update role' });
  }
});

// PATCH /api/agents/:id/status — Activate or suspend a staff member
router.patch('/:id/status', requireRole('ADMIN', 'MANAGER', 'OWNER', 'HR_OFFICER', 'SUPER_ADMIN'), async (req: TenantRequest, res: Response) => {
  try {
    const { isActive } = req.body;
    const tenantId = req.tenantId;
    const updated = tenantId
      ? await queryOne(
          'UPDATE users SET is_active = $1 WHERE id = $2 AND tenant_id = $3 RETURNING id, email, full_name, role, is_active',
          [Boolean(isActive), req.params.id, tenantId]
        )
      : await queryOne(
          'UPDATE users SET is_active = $1 WHERE id = $2 RETURNING id, email, full_name, role, is_active',
          [Boolean(isActive), req.params.id]
        );
    if (!updated) return res.status(404).json({ error: 'Staff member not found' });
    res.json(updated);
  } catch (err) {
    logger.error('Failed to toggle staff status', err);
    res.status(500).json({ error: 'Failed to update status' });
  }
});

export default router;
