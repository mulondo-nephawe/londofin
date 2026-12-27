import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { queryOne } from '../db/client';
import { hasPermission, normalizeRole, Permission, Role } from '../lib/rbac';

export interface AuthRequest extends Request {
  user?: {
    id: string;
    email: string;
    role: string;
    normalizedRole?: Role;
    creditorId?: string;
    tenantId?: string;
  };
}

export async function authMiddleware(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'No token provided' });
  }
  const token = authHeader.substring(7);
  try {
    const payload = jwt.verify(token, (process.env.JWT_SECRET || process.env.SUPABASE_JWT_SECRET)!) as {
      id: string;
      email: string;
      role: string;
      creditorId?: string;
      tenantId?: string;
    };

    // Verify staff user is still active in PostgreSQL (prevents suspended accounts using live JWTs)
    if (payload.role !== 'BORROWER') {
      try {
        const dbUser = await queryOne<{ is_active: boolean; role: string }>(
          'SELECT is_active, role FROM users WHERE id = $1',
          [payload.id]
        );
        if (!dbUser || !dbUser.is_active) {
          return res.status(401).json({ error: 'Account is suspended or inactive' });
        }
        payload.role = dbUser.role || payload.role;
      } catch {
        // Gracefully fall back if DB table is migrating/unseeded
      }
    }

    (req as AuthRequest).user = {
      ...payload,
      normalizedRole: normalizeRole(payload.role),
    };
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

export function requireRole(...roles: string[]) {
  const allowedNormalized = new Set(roles.map((r) => normalizeRole(r)));
  const allowedRaw = new Set(roles.map((r) => r.toUpperCase()));

  return (req: Request, res: Response, next: NextFunction) => {
    const user = (req as AuthRequest).user;
    if (!user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const userNorm = user.normalizedRole || normalizeRole(user.role);
    if (
      userNorm === 'superadmin' ||
      allowedRaw.has(user.role.toUpperCase()) ||
      allowedNormalized.has(userNorm)
    ) {
      return next();
    }
    return res.status(403).json({ error: `Requires role: ${roles.join(' or ')}` });
  };
}

export function requirePermission(permission: Permission) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = (req as AuthRequest).user;
    if (!user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!hasPermission(user.role, permission)) {
      return res.status(403).json({ error: `Missing permission: ${permission}` });
    }
    next();
  };
}
