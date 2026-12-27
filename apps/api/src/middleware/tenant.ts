import { Request, Response, NextFunction } from 'express';
import { queryOne } from '../db/client';
import { logger } from '../lib/logger';

const PLATFORM_DOMAIN = process.env.PLATFORM_DOMAIN || 'yourloanadmin.co.za';

export interface TenantRequest extends Request {
  tenantId?: string;
  user?: {
    id: string;
    email: string;
    role: string;
    tenantId?: string;
  };
}

/**
 * Extract a tenant slug from the hostname if it's a subdomain of the platform domain.
 * e.g., "lendgo.yourloanadmin.co.za" → "lendgo"
 * e.g., "app.yourloanadmin.co.za" → null (reserved)
 * e.g., "lendgo.africa" → null (custom domain, needs DB lookup)
 */
export function resolveTenantSlugFromHost(host: string): string | null {
  const hostname = host.split(':')[0]; // Strip port for dev
  
  // Reserved subdomains that are NOT tenant slugs
  const reserved = ['app', 'www', 'admin', 'api', 'mail', 'smtp'];
  
  if (hostname.endsWith(`.${PLATFORM_DOMAIN}`)) {
    const subdomain = hostname.replace(`.${PLATFORM_DOMAIN}`, '');
    if (subdomain && !reserved.includes(subdomain)) {
      return subdomain;
    }
  }
  
  // localhost dev: treat "lendgo.localhost" as slug "lendgo"
  if (hostname.endsWith('.localhost') || hostname.endsWith('.127.0.0.1')) {
    const subdomain = hostname.split('.')[0];
    if (subdomain && !reserved.includes(subdomain)) {
      return subdomain;
    }
  }
  
  return null; // Not a platform subdomain — might be a custom domain
}

export async function tenantMiddleware(req: Request, res: Response, next: NextFunction) {
  const tenantReq = req as TenantRequest;
  
  try {
    // 1. If user is authenticated and is a SUPER_ADMIN, bypass tenant filter
    if (tenantReq.user && tenantReq.user.role === 'SUPER_ADMIN') {
      return next();
    }

    // 2. If authenticated user has tenantId from JWT, use it (staff dashboard flow)
    if (tenantReq.user && tenantReq.user.tenantId) {
      tenantReq.tenantId = tenantReq.user.tenantId;
      return next();
    }

    // 3. Explicit header override (client portal sends x-tenant-slug)
    const tenantSlug = req.headers['x-tenant-slug'] || req.headers['x-tenant-id'];
    if (tenantSlug) {
      const tenant = await queryOne<{ id: string }>(
        'SELECT id FROM tenants WHERE slug = $1 OR id::text = $1',
        [String(tenantSlug)]
      );
      if (tenant) {
        tenantReq.tenantId = tenant.id;
        return next();
      }
    }

    // 4. Resolve by hostname — subdomain or custom domain
    const originHost = req.headers.host || '';
    if (originHost) {
      const hostname = originHost.split(':')[0];
      
      // 4a. Try subdomain of platform domain (e.g., lendgo.yourloanadmin.co.za)
      const slug = resolveTenantSlugFromHost(originHost);
      if (slug) {
        const tenant = await queryOne<{ id: string }>(
          'SELECT id FROM tenants WHERE slug = $1 AND is_active = true',
          [slug]
        );
        if (tenant) {
          tenantReq.tenantId = tenant.id;
          return next();
        }
      }
      
      // 4b. Try custom domain lookup (e.g., lendgo.africa or www.lendgo.africa)
      const bareHost = hostname.toLowerCase().replace(/^www\./, '');
      const tenantByDomain = await queryOne<{ id: string }>(
        'SELECT id FROM tenants WHERE domain = $1 AND is_active = true',
        [bareHost]
      );
      if (tenantByDomain) {
        tenantReq.tenantId = tenantByDomain.id;
        return next();
      }
    }

    // 5. Default fallback: first seeded tenant (dev convenience)
    const defaultTenant = await queryOne<{ id: string }>(
      "SELECT id FROM tenants ORDER BY created_at ASC LIMIT 1"
    );
    if (defaultTenant) {
      tenantReq.tenantId = defaultTenant.id;
      return next();
    }

    return res.status(400).json({ error: 'Tenant context could not be resolved.' });
  } catch (err) {
    logger.error('Error resolving tenant context:', err);
    return res.status(500).json({ error: 'Internal server error resolving tenant.' });
  }
}
