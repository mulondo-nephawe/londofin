import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { queryOne } from '../db/client';

const router = Router();

router.post('/login', async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password required' });

    const user = await queryOne<{ id: string; email: string; password_hash: string; role: string; full_name: string; creditor_id?: string; tenant_id?: string; is_active: boolean }>(
      'SELECT id, email, password_hash, role, full_name, creditor_id, tenant_id, is_active FROM users WHERE email = $1',
      [email.toLowerCase().trim()]
    );

    if (!user || !user.is_active) return res.status(401).json({ error: 'Invalid credentials' });

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) return res.status(401).json({ error: 'Invalid credentials' });

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role, creditorId: user.creditor_id, tenantId: user.tenant_id },
      (process.env.JWT_SECRET || process.env.SUPABASE_JWT_SECRET)!,
      { expiresIn: (process.env.JWT_EXPIRES_IN || '8h') as any }
    );

    await queryOne('UPDATE users SET last_login = NOW() WHERE id = $1', [user.id]);

    res.json({ token, user: { id: user.id, email: user.email, role: user.role, name: user.full_name, tenantId: user.tenant_id } });
  } catch (err) {
    res.status(500).json({ error: 'Login failed' });
  }
});

export default router;
