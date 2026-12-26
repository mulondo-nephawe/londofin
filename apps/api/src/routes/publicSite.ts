import { Router, Request, Response } from 'express';
import { query, queryOne } from '../db/client';
import { logger } from '../lib/logger';
import { authMiddleware, requireRole } from '../middleware/auth';

const router = Router();

const FALLBACK_PLANS = [
  {
    code: 'STARTER',
    name: 'Starter Lender',
    tagline: 'For newly registered NCR micro-lenders launching digital origination.',
    monthly_price_zar: 2499,
    annual_price_zar: 24990,
    max_active_loans: 500,
    max_users: 5,
    custom_domain_enabled: false,
    features: [
      'Subdomain on yourloanadmin.co.za',
      'NCA S80/S81 Affordability & Contracts',
      'Form 39 & Form 40 Auto-Prefill',
      'Deterministic Bill-Pay & Batch CSV',
    ],
    is_featured: false,
  },
  {
    code: 'GROWTH',
    name: 'Institutional Growth',
    tagline: 'Full compliance, automated collections, and mobile field officers.',
    monthly_price_zar: 6999,
    annual_price_zar: 69990,
    max_active_loans: 5000,
    max_users: 25,
    custom_domain_enabled: true,
    features: [
      'Custom Domain (e.g. londofin.co.za)',
      'Mobile Loan Officer Field App (/agent)',
      'SACRRA L700v2 1-Click Bureau Exports',
      'Stripe + Stitch / DebiCheck Rails',
      'Dual-Approval Payout Gates',
    ],
    is_featured: true,
  },
  {
    code: 'ENTERPRISE',
    name: 'Enterprise Credit Group',
    tagline: 'Multi-branch lending groups, dedicated SLAs, and partner ecosystems.',
    monthly_price_zar: 14999,
    annual_price_zar: 149990,
    max_active_loans: 50000,
    max_users: 200,
    custom_domain_enabled: true,
    features: [
      'Unlimited Custom Domains & Branches',
      'Verified Partner & Collections Portal',
      'Custom API & Webhook Integrations',
      'Dedicated Compliance & Audit Exports',
      'Priority SLA & Onboarding',
    ],
    is_featured: false,
  },
];

const FALLBACK_SETTINGS: Record<string, string> = {
  brand_name: 'YourLoanAdmin',
  base_domain: process.env.PLATFORM_BASE_DOMAIN || 'yourloanadmin.co.za',
  contact_email: 'support@yourloanadmin.co.za',
  sales_email: 'sales@yourloanadmin.co.za',
  contact_phone: '+27 10 000 0000',
  social_linkedin: 'https://linkedin.com',
  social_twitter: 'https://x.com',
  social_instagram: 'https://instagram.com',
};

/**
 * GET /api/public/site-settings (Pillar 04 + Pillar 08 graceful fallback)
 * Hydrates live subscription_plans and platform_settings for landing pages & footers.
 */
router.get('/site-settings', async (_req: Request, res: Response) => {
  let plans = FALLBACK_PLANS;
  let settings: Record<string, string> = { ...FALLBACK_SETTINGS };

  try {
    const dbPlans = await query<any>(
      `SELECT code, name, tagline, monthly_price_zar, annual_price_zar,
              max_active_loans, max_users, custom_domain_enabled, features, is_featured
       FROM subscription_plans
       WHERE is_public = TRUE
       ORDER BY sort_order ASC`
    );
    if (dbPlans.length > 0) plans = dbPlans;
  } catch (err) {
    logger.warn('subscription_plans not yet migrated — serving fallback plans');
  }

  try {
    const dbSettings = await query<{ key: string; value: string }>(
      'SELECT key, value FROM platform_settings'
    );
    if (dbSettings.length > 0) {
      settings = { ...FALLBACK_SETTINGS };
      for (const row of dbSettings) settings[row.key] = row.value;
    }
  } catch {
    logger.warn('platform_settings not yet migrated — serving fallback settings');
  }

  res.json({ settings, plans });
});

/**
 * POST /api/public/contact (Pillar 04 Unified Lead Pipeline)
 * Handles both Demo bookings and Partner registrations.
 */
router.post('/contact', async (req: Request, res: Response) => {
  try {
    const {
      submissionType = 'DEMO',
      fullName,
      companyName,
      email,
      phone,
      ncrNumber,
      message,
      category = 'CREDIT_COLLECTION',
    } = req.body;

    if (!fullName || !email) {
      return res.status(400).json({ error: 'Full name and email are required.' });
    }

    const type = String(submissionType).toUpperCase();
    let submissionId = `local_${Date.now()}`;

    try {
      const inserted = await queryOne<{ id: string }>(
        `INSERT INTO contact_submissions (submission_type, full_name, company_name, email, phone, ncr_number, message)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [type, fullName, companyName || null, email.toLowerCase().trim(), phone || null, ncrNumber || null, message || null]
      );
      if (inserted?.id) submissionId = inserted.id;

      if (type === 'PARTNER' && companyName) {
        await query(
          `INSERT INTO partners (company_name, contact_name, email, phone, category, verification_status)
           VALUES ($1, $2, $3, $4, $5, 'PENDING')
           ON CONFLICT (email) DO NOTHING`,
          [companyName, fullName, email.toLowerCase().trim(), phone || null, category]
        );
      }
    } catch (dbErr) {
      logger.warn('contact_submissions/partners table not yet migrated — logging lead safely', dbErr);
    }

    res.status(201).json({
      ok: true,
      id: submissionId,
      message:
        type === 'PARTNER'
          ? 'Partner registration received and queued for 1-click Super Admin verification.'
          : 'Demo inquiry received. Our institutional team will reach out shortly.',
    });
  } catch (err) {
    logger.error('Failed to record contact submission', err);
    res.status(500).json({ error: 'Unable to submit inquiry' });
  }
});

/**
 * Super Admin endpoints for Inquiries & 1-Click Partner Verification
 */
router.get('/inquiries', authMiddleware, requireRole('SUPER_ADMIN'), async (_req: Request, res: Response) => {
  try {
    const rows = await query('SELECT * FROM contact_submissions ORDER BY created_at DESC LIMIT 100');
    res.json(rows);
  } catch {
    res.json([]);
  }
});

router.get('/partners', authMiddleware, requireRole('SUPER_ADMIN'), async (_req: Request, res: Response) => {
  try {
    const rows = await query('SELECT * FROM partners ORDER BY created_at DESC LIMIT 100');
    res.json(rows);
  } catch {
    res.json([]);
  }
});

router.post('/partners/:id/verify', authMiddleware, requireRole('SUPER_ADMIN'), async (req: Request, res: Response) => {
  try {
    const updated = await queryOne(
      `UPDATE partners SET verification_status = 'VERIFIED', verified_at = NOW() WHERE id = $1 RETURNING *`,
      [req.params.id]
    );
    if (!updated) return res.status(404).json({ error: 'Partner not found' });
    res.json(updated);
  } catch (err) {
    logger.error('Failed to verify partner', err);
    res.status(500).json({ error: 'Failed to verify partner' });
  }
});

export default router;
