import { Router, Response } from 'express';
import { query, queryOne } from '../db/client';
import { logger } from '../lib/logger';
import { requireRole } from '../middleware/auth';
import { TenantRequest } from '../middleware/tenant';
import multer from 'multer';
import { storage } from '../services/storage';

const router = Router();

const upload = multer({
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit
  },
});

// GET /api/tenant-settings — Fetch current tenant settings
router.get('/', async (req: TenantRequest, res: Response) => {
  try {
    const tenantId = req.tenantId;
    if (!tenantId) return res.status(400).json({ error: 'Tenant context required' });

    const tenant = await queryOne<Record<string, any>>(
      `SELECT id, name, slug, domain, logo_url, primary_color, ncr_number,
              landing_page_config,
              calculator_min_amount, calculator_max_amount, calculator_default_amount,
              calculator_min_term, calculator_max_term, calculator_default_term
       FROM tenants WHERE id = $1`,
      [tenantId]
    );

    if (!tenant) return res.status(404).json({ error: 'Tenant not found' });
    res.json(tenant);
  } catch (err) {
    logger.error('Failed to fetch tenant settings', err);
    res.status(500).json({ error: 'Failed to fetch settings' });
  }
});

// PUT /api/tenant-settings — Update branding & landing page configuration (Tenant Admin only)
router.put('/', requireRole('ADMIN'), async (req: TenantRequest, res: Response) => {
  try {
    const tenantId = req.tenantId;
    if (!tenantId) return res.status(400).json({ error: 'Tenant context required' });

    const { logoUrl, primaryColor, landingPageConfig } = req.body;

    const [updated] = await query<Record<string, any>>(
      `UPDATE tenants
       SET logo_url = COALESCE($1, logo_url),
           primary_color = COALESCE($2, primary_color),
           landing_page_config = COALESCE($3, landing_page_config),
           updated_at = NOW()
       WHERE id = $4
       RETURNING id, name, slug, domain, logo_url, primary_color, ncr_number, landing_page_config`,
      [
        logoUrl,
        primaryColor,
        landingPageConfig ? JSON.stringify(landingPageConfig) : null,
        tenantId
      ]
    );

    res.json(updated);
  } catch (err) {
    logger.error('Failed to update tenant settings', err);
    res.status(500).json({ error: 'Failed to update settings' });
  }
});

// POST /api/tenant-settings/upload — Upload branding image (Logo / Hero)
router.post('/upload', requireRole('ADMIN'), upload.single('file'), async (req: TenantRequest, res: Response) => {
  try {
    const tenantId = req.tenantId;
    if (!tenantId) return res.status(400).json({ error: 'Tenant context required' });

    const file = req.file;
    if (!file) return res.status(400).json({ error: 'No file uploaded' });

    if (!file.mimetype.startsWith('image/')) {
      return res.status(400).json({ error: 'Only image files are allowed' });
    }

    const fileExt = file.originalname.split('.').pop() || 'png';
    const s3Key = `${tenantId}/${Date.now()}.${fileExt}`;

    await storage.putObject('branding', s3Key, file.buffer, file.size, {
      'Content-Type': file.mimetype,
      'x-tenant-id': tenantId,
    });

    const useSSL = process.env.MINIO_USE_SSL === 'true';
    const protocol = useSSL ? 'https' : 'http';
    const host = process.env.MINIO_ENDPOINT || 'localhost';
    const port = Number(process.env.MINIO_PORT) || 9000;
    const portStr = (port === 80 || port === 443) ? '' : `:${port}`;
    
    const publicUrl = `${protocol}://${host}${portStr}/branding/${s3Key}`;

    res.json({ url: publicUrl });
  } catch (err) {
    logger.error('Failed to upload branding image', err);
    res.status(500).json({ error: 'Failed to upload image' });
  }
});

export default router;
