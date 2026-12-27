import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import { query, queryOne } from '../db/client';
import { requireRole } from '../middleware/auth';
import { TenantRequest } from '../middleware/tenant';
import { logger } from '../lib/logger';

const router = Router();

// Ensure agent_profiles table exists cleanly on first use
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

// GET /api/agents — List all field agents & consultants for the current tenant
router.get('/', async (req: TenantRequest, res: Response) => {
  try {
    await ensureAgentTable();
    const tenantId = req.tenantId;
    const rows = await query<any>(
      `SELECT u.id, u.full_name, u.email, u.role, u.is_active, u.last_login, u.created_at,
              COALESCE(ap.mobile, '') AS mobile,
              COALESCE(ap.territory, 'General') AS territory,
              COALESCE(ap.base_salary_zar, 0) AS base_salary_zar,
              COALESCE(ap.commission_rate_pct, 3.5) AS commission_rate_pct
       FROM users u
       LEFT JOIN agent_profiles ap ON ap.user_id = u.id
       WHERE u.role IN ('LOAN_OFFICER', 'FIELD_AGENT')
         AND ($1::uuid IS NULL OR u.tenant_id = $1::uuid)
       ORDER BY u.created_at DESC`,
      [tenantId || null]
    );
    res.json(rows);
  } catch (err) {
    logger.error('Failed to list field agents', err);
    res.status(500).json({ error: 'Failed to load field agents' });
  }
});

// POST /api/agents — Register a new Field Agent with login credentials, base salary & commission rate
router.post('/', requireRole('ADMIN', 'MANAGER', 'OWNER', 'SUPER_ADMIN'), async (req: TenantRequest, res: Response) => {
  try {
    await ensureAgentTable();
    const tenantId = req.tenantId || null;
    const { fullName, email, password, mobile, territory, baseSalaryZar = 0, commissionRatePct = 3.5 } = req.body;

    if (!fullName || !email || !password) {
      return res.status(400).json({ error: 'Full name, email, and initial password are required.' });
    }

    const cleanEmail = String(email).toLowerCase().trim();
    const existing = await queryOne('SELECT id FROM users WHERE email = $1', [cleanEmail]);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(String(password), 10);
    const created = await queryOne<any>(
      `INSERT INTO users (email, password_hash, full_name, role, tenant_id, is_active)
       VALUES ($1, $2, $3, 'LOAN_OFFICER', $4, TRUE)
       RETURNING id, email, full_name, role, is_active, created_at`,
      [cleanEmail, passwordHash, String(fullName).trim(), tenantId]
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
        [created.id, tenantId, mobile || '', territory || 'General', Number(baseSalaryZar) || 0, Number(commissionRatePct) || 3.5]
      );
    }

    res.status(201).json({
      ...created,
      mobile: mobile || '',
      territory: territory || 'General',
      base_salary_zar: Number(baseSalaryZar) || 0,
      commission_rate_pct: Number(commissionRatePct) || 3.5,
    });
  } catch (err) {
    logger.error('Failed to register field agent', err);
    res.status(500).json({ error: 'Failed to register field agent' });
  }
});

// PATCH /api/agents/:id/status — Activate or suspend a Field Agent
router.patch('/:id/status', requireRole('ADMIN', 'MANAGER', 'OWNER', 'SUPER_ADMIN'), async (req: TenantRequest, res: Response) => {
  try {
    const { isActive } = req.body;
    const updated = await queryOne(
      'UPDATE users SET is_active = $1 WHERE id = $2 RETURNING id, email, full_name, is_active',
      [Boolean(isActive), req.params.id]
    );
    if (!updated) return res.status(404).json({ error: 'Agent not found' });
    res.json(updated);
  } catch (err) {
    logger.error('Failed to toggle agent status', err);
    res.status(500).json({ error: 'Failed to update agent status' });
  }
});

export default router;
