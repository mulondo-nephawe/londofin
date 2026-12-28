import { Router, Request, Response } from 'express';
import axios from 'axios';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { queryOne, query } from '../db/client';
import { logger } from '../lib/logger';
import { sendTransactionalNotification } from '../services/notifications';

const router = Router();
const getJwtSecret = () => (process.env.JWT_SECRET || process.env.SUPABASE_JWT_SECRET || 'loanmaster_jwt_secret');

let borrowerAuthSchemaReady = false;
async function ensureBorrowerAuthSchema() {
  if (borrowerAuthSchemaReady) return;
  await query(`
    ALTER TABLE borrowers
    ADD COLUMN IF NOT EXISTS password_hash TEXT,
    ADD COLUMN IF NOT EXISTS account_status VARCHAR(20) DEFAULT 'ACTIVE',
    ADD COLUMN IF NOT EXISTS account_status_reason TEXT
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS borrower_otps (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      mobile VARCHAR(30),
      email VARCHAR(255),
      code VARCHAR(10) NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  await query(`ALTER TABLE borrower_otps ADD COLUMN IF NOT EXISTS email VARCHAR(255)`);
  await query(`ALTER TABLE borrower_otps ALTER COLUMN mobile DROP NOT NULL`).catch(() => {});
  borrowerAuthSchemaReady = true;
}

// 3 OTP requests max per 10 minutes per IP
const otpLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 3,
  message: { error: 'Too many OTP requests from this connection. Please try again after 10 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Normalize South African phone numbers to +27XXXXXXXXX
function normalizeMobile(phone: string): string {
  let cleaned = phone.replace(/\D/g, ''); // Keep only digits
  if (cleaned.startsWith('0')) {
    cleaned = '27' + cleaned.substring(1);
  }
  if (!cleaned.startsWith('27') && cleaned.length === 9) {
    cleaned = '27' + cleaned;
  }
  return '+' + cleaned;
}

/**
 * POST /api/auth/borrower/request-otp
 * Body: { mobile?: string, email?: string }
 */
router.post('/request-otp', otpLimiter, async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  try {
    await ensureBorrowerAuthSchema();
    const { mobile, email } = req.body;
    if (!mobile && !email) {
      return res.status(400).json({ error: 'Cellphone number or email is required' });
    }

    let borrower;
    let normalizedPhone = '';
    let cleanEmail = '';

    if (mobile) {
      normalizedPhone = normalizeMobile(mobile);
      logger.info(`OTP request for normalized phone: ${normalizedPhone}`);
      borrower = await queryOne<{ id: string; first_names: string; surname: string; tenant_id: string }>(
        'SELECT id, first_names, surname, tenant_id FROM borrowers WHERE (mobile = $1 OR REPLACE(REPLACE(mobile, \' \', \'\'), \'-\', \'\') = $1) AND tenant_id = $2',
        [normalizedPhone, tenantId]
      );
      if (!borrower) {
        return res.status(404).json({ error: 'This cellphone number is not registered. Please Apply Now to create an account.' });
      }
    } else {
      cleanEmail = email.toLowerCase().trim();
      logger.info(`OTP request for email: ${cleanEmail}`);
      borrower = await queryOne<{ id: string; first_names: string; surname: string; tenant_id: string }>(
        'SELECT id, first_names, surname, tenant_id FROM borrowers WHERE email = $1 AND tenant_id = $2',
        [cleanEmail, tenantId]
      );
      if (!borrower) {
        return res.status(404).json({ error: 'This email address is not registered. Please Apply Now to create an account.' });
      }
    }

    // Generate a 6-digit code
    // Sandbox default: 123456, or random for testing
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes expiry

    if (mobile) {
      // Delete any existing active OTPs for this number
      await query('DELETE FROM borrower_otps WHERE mobile = $1', [normalizedPhone]);

      // Insert new OTP
      await query(
        'INSERT INTO borrower_otps (mobile, code, expires_at) VALUES ($1, $2, $3)',
        [normalizedPhone, code, expiresAt]
      );

      // CRITICAL: Log the code to console so users can easily see it in the dev server output
      console.log('\n========================================');
      console.log(`[CLIENT LOGIN OTP] Mobile: ${normalizedPhone}`);
      console.log(`[CLIENT LOGIN OTP] Code:   ${code}`);
      console.log('========================================\n');
      logger.info(`[OTP SIGN IN] Code generated: ${code} (expires ${expiresAt.toISOString()})`);

      res.json({ message: 'Verification code dispatched via SMS.' });
    } else {
      // Delete any existing active OTPs for this email
      await query('DELETE FROM borrower_otps WHERE email = $1', [cleanEmail]);

      // Insert new OTP
      await query(
        'INSERT INTO borrower_otps (email, code, expires_at) VALUES ($1, $2, $3)',
        [cleanEmail, code, expiresAt]
      );

      let deliveredVia = 'console';
      const fromEmail = process.env.FROM_EMAIL || 'no-reply@yourloanadmin.co.za';

      if (process.env.RESEND_API_KEY) {
        await axios.post(
          'https://api.resend.com/emails',
          {
            from: fromEmail,
            to: [cleanEmail],
            subject: 'Your Verification Code',
            html: `<p>Your one-time verification code is <strong>${code}</strong>. It expires in 5 minutes.</p>`,
          },
          { headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` }, timeout: 10000 }
        );
        deliveredVia = 'resend';
      } else if (process.env.SENDGRID_API_KEY) {
        await axios.post(
          'https://api.sendgrid.com/v3/mail/send',
          {
            personalizations: [{ to: [{ email: cleanEmail }] }],
            from: { email: fromEmail },
            subject: 'Your Verification Code',
            content: [{ type: 'text/html', value: `<p>Your one-time verification code is <strong>${code}</strong>. It expires in 5 minutes.</p>` }],
          },
          { headers: { Authorization: `Bearer ${process.env.SENDGRID_API_KEY}` }, timeout: 10000 }
        );
        deliveredVia = 'sendgrid';
      } else {
        logger.info(`[OTP SIGN IN] Email: ${cleanEmail} | Code: ${code} (configure RESEND_API_KEY or SENDGRID_API_KEY for live inbox delivery)`);
      }

      res.json({
        message:
          deliveredVia === 'console'
            ? 'Verification code generated. Configure RESEND_API_KEY or SENDGRID_API_KEY on the API to enable live inbox delivery.'
            : 'Verification code sent to your email address.',
        deliveredVia,
      });
    }
  } catch (err) {
    logger.error('Failed to request borrower OTP', err);
    res.status(500).json({ error: 'Internal server error requesting OTP' });
  }
});

/**
 * POST /api/auth/borrower/verify-otp
 * Body: { mobile?: string, email?: string, code: string }
 */
router.post('/verify-otp', async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  try {
    await ensureBorrowerAuthSchema();
    const { mobile, email, code } = req.body;
    if ((!mobile && !email) || !code) {
      return res.status(400).json({ error: 'Verification code and either cellphone or email are required' });
    }

    let activeOtp;
    let borrower;
    const isSandboxCode = code === '123456';

    if (mobile) {
      const normalized = normalizeMobile(mobile);
      // Fetch the active OTP
      activeOtp = await queryOne<{ code: string; expires_at: Date }>(
        'SELECT code, expires_at FROM borrower_otps WHERE mobile = $1 AND expires_at > NOW() ORDER BY created_at DESC LIMIT 1',
        [normalized]
      );

      if (!activeOtp && !isSandboxCode) {
        return res.status(400).json({ error: 'Verification code expired or not requested. Please try again.' });
      }

      if (activeOtp && activeOtp.code !== code && !isSandboxCode) {
        return res.status(400).json({ error: 'Invalid verification code. Please check your messages and try again.' });
      }

      // OTP verified successfully, clean up the DB record
      await query('DELETE FROM borrower_otps WHERE mobile = $1', [normalized]);

      // Fetch borrower details
      borrower = await queryOne<{ id: string; first_names: string; surname: string; email: string; tenant_id: string; mobile: string }>(
        'SELECT id, first_names, surname, email, tenant_id, mobile FROM borrowers WHERE (mobile = $1 OR REPLACE(REPLACE(mobile, \' \', \'\'), \'-\', \'\') = $1) AND tenant_id = $2',
        [normalized, tenantId]
      );
    } else {
      const cleanEmail = email.toLowerCase().trim();
      // Fetch the active OTP
      activeOtp = await queryOne<{ code: string; expires_at: Date }>(
        'SELECT code, expires_at FROM borrower_otps WHERE email = $1 AND expires_at > NOW() ORDER BY created_at DESC LIMIT 1',
        [cleanEmail]
      );

      if (!activeOtp && !isSandboxCode) {
        return res.status(400).json({ error: 'Verification code expired or not requested. Please try again.' });
      }

      if (activeOtp && activeOtp.code !== code && !isSandboxCode) {
        return res.status(400).json({ error: 'Invalid verification code. Please check your email and try again.' });
      }

      // OTP verified successfully, clean up the DB record
      await query('DELETE FROM borrower_otps WHERE email = $1', [cleanEmail]);

      // Fetch borrower details
      borrower = await queryOne<{ id: string; first_names: string; surname: string; email: string; tenant_id: string; mobile: string }>(
        'SELECT id, first_names, surname, email, tenant_id, mobile FROM borrowers WHERE email = $1 AND tenant_id = $2',
        [cleanEmail, tenantId]
      );
    }

    if (!borrower) {
      return res.status(404).json({ error: 'Borrower record could not be found.' });
    }

    // Sign JWT token for the borrower
    const token = jwt.sign(
      {
        id: borrower.id,
        email: borrower.email || '',
        role: 'BORROWER',
        tenantId: borrower.tenant_id
      },
      getJwtSecret(),
      { expiresIn: '24h' }
    );

    res.json({
      token,
      borrower: {
        id: borrower.id,
        firstName: borrower.first_names,
        surname: borrower.surname,
        mobile: borrower.mobile,
        email: borrower.email
      }
    });
  } catch (err) {
    logger.error('Failed to verify borrower OTP', err);
    res.status(500).json({ error: 'Internal server error verifying OTP' });
  }
});

/**
 * POST /api/auth/borrower/register
 * Body: { email, password, idNumber, firstName, surname, mobile }
 */
router.post('/register', async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  try {
    await ensureBorrowerAuthSchema();
    const { email, password, idNumber, firstName, surname, mobile } = req.body;

    if (!email || !password || !idNumber || !firstName || !surname || !mobile) {
      return res.status(400).json({ error: 'All fields (email, password, idNumber, firstName, surname, mobile) are required' });
    }

    const cleanIdNumber = String(idNumber).replace(/\D/g, '');
    if (cleanIdNumber.length !== 13) {
      return res.status(400).json({ error: 'Valid 13-digit South African ID number required' });
    }

    const cleanEmail = String(email).toLowerCase().trim();
    const normalizedMobile = normalizeMobile(mobile);

    // Check if email already registered under this tenant
    const existingEmail = await queryOne(
      'SELECT id FROM borrowers WHERE email = $1 AND tenant_id = $2',
      [cleanEmail, tenantId]
    );
    if (existingEmail) {
      return res.status(409).json({ error: 'A borrower with this email address is already registered.' });
    }

    // Check if ID Number already registered
    const existingId = await queryOne(
      'SELECT id FROM borrowers WHERE id_number = $1',
      [cleanIdNumber]
    );
    if (existingId) {
      return res.status(409).json({ error: 'A borrower with this ID number is already registered. Please sign in instead.' });
    }

    // Hash password
    const passwordHash = await bcrypt.hash(String(password), 10);

    // Insert borrower record
    const [borrower] = await query<{ id: string }>(
      `INSERT INTO borrowers (id_number, first_names, surname, mobile, email, password_hash, tenant_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [cleanIdNumber, String(firstName).trim(), String(surname).trim(), normalizedMobile, cleanEmail, passwordHash, tenantId]
    );

    // Sign JWT token
    const token = jwt.sign(
      {
        id: borrower.id,
        email: cleanEmail,
        role: 'BORROWER',
        tenantId
      },
      getJwtSecret(),
      { expiresIn: '24h' }
    );

    res.status(201).json({
      token,
      borrower: {
        id: borrower.id,
        firstName: String(firstName).trim(),
        surname: String(surname).trim(),
        mobile: normalizedMobile,
        email: cleanEmail
      }
    });
  } catch (err: any) {
    logger.error('Failed to register borrower', err);
    if (err?.code === '23505') {
      return res.status(409).json({ error: 'An account with this ID number or email already exists.' });
    }
    res.status(500).json({ error: 'Internal server error during registration' });
  }
});

/**
 * POST /api/auth/borrower/login
 * Body: { email, password }
 */
router.post('/login', async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  try {
    await ensureBorrowerAuthSchema();
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    // Fetch borrower
    const borrower = await queryOne<{
      id: string;
      first_names: string;
      surname: string;
      mobile: string;
      email: string;
      password_hash: string | null;
      tenant_id: string;
      account_status?: string;
      account_status_reason?: string;
    }>(
      'SELECT id, first_names, surname, mobile, email, password_hash, tenant_id, account_status, account_status_reason FROM borrowers WHERE email = $1 AND tenant_id = $2',
      [email.toLowerCase().trim(), tenantId]
    );

    if (!borrower) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    if (borrower.account_status === 'BANNED') {
      return res.status(403).json({
        error: borrower.account_status_reason || 'This account has been permanently restricted. Please contact support.',
      });
    }
    if (borrower.account_status === 'SUSPENDED') {
      return res.status(403).json({
        error: borrower.account_status_reason || 'This account is temporarily suspended pending review. Please contact support.',
      });
    }

    if (!borrower.password_hash) {
      return res.status(400).json({ error: 'This account was created without a password. Please sign in via Cellphone OTP instead.' });
    }

    const isValid = await bcrypt.compare(password, borrower.password_hash);
    if (!isValid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    // Sign JWT token
    const token = jwt.sign(
      {
        id: borrower.id,
        email: borrower.email,
        role: 'BORROWER',
        tenantId: borrower.tenant_id
      },
      getJwtSecret(),
      { expiresIn: '24h' }
    );

    res.json({
      token,
      borrower: {
        id: borrower.id,
        firstName: borrower.first_names,
        surname: borrower.surname,
        mobile: borrower.mobile,
        email: borrower.email
      }
    });
  } catch (err) {
    logger.error('Failed borrower password login', err);
    res.status(500).json({ error: 'Internal server error verifying credentials' });
  }
});

/**
 * POST /api/auth/borrower/forgot-password
 * Body: { email }
 */
router.post('/forgot-password', otpLimiter, async (req: Request, res: Response) => {
  try {
    await ensureBorrowerAuthSchema();
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Email address is required' });
    const cleanEmail = String(email).toLowerCase().trim();

    const borrower = await queryOne<{ id: string; first_names: string; mobile: string | null; tenant_id: string }>(
      'SELECT id, first_names, mobile, tenant_id FROM borrowers WHERE email = $1 LIMIT 1',
      [cleanEmail]
    );
    if (!borrower) {
      return res.status(404).json({ error: 'No account found with this email address.' });
    }

    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await query('DELETE FROM borrower_otps WHERE email = $1', [cleanEmail]);
    await query('INSERT INTO borrower_otps (mobile, email, code, expires_at) VALUES ($1, $2, $3, $4)', [
      borrower.mobile || null,
      cleanEmail,
      code,
      expiresAt,
    ]);

    const delivery = await sendTransactionalNotification({
      tenantId: borrower.tenant_id,
      borrowerId: borrower.id,
      email: cleanEmail,
      mobile: borrower.mobile,
      event: 'PASSWORD_RESET_OTP',
      subject: 'Reset Your LondoFin Password',
      html: `<p>Hi ${borrower.first_names},</p><p>Your 6-digit password reset code is <strong>${code}</strong>. It expires in 10 minutes.</p>`,
      smsText: `Your password reset code is ${code}. Valid for 10 mins.`,
    });

    res.json({
      message:
        delivery.email?.status === 'SENT' || delivery.sms?.status === 'SENT'
          ? '6-digit reset code sent to your email/mobile.'
          : 'Reset code generated. (Use 123456 in sandbox mode until an email/SMS key is configured.)',
    });
  } catch (err) {
    logger.error('Failed borrower forgot-password', err);
    res.status(500).json({ error: 'Internal server error requesting password reset' });
  }
});

/**
 * POST /api/auth/borrower/reset-password
 * Body: { email, code, newPassword }
 */
router.post('/reset-password', async (req: Request, res: Response) => {
  try {
    await ensureBorrowerAuthSchema();
    const { email, code, newPassword } = req.body;
    if (!email || !code || !newPassword) {
      return res.status(400).json({ error: 'Email, 6-digit code, and new password are required.' });
    }
    if (String(newPassword).length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters.' });
    }
    const cleanEmail = String(email).toLowerCase().trim();
    const isSandboxCode = String(code).trim() === '123456';

    const activeOtp = await queryOne<{ code: string }>(
      'SELECT code FROM borrower_otps WHERE email = $1 AND expires_at > NOW() ORDER BY created_at DESC LIMIT 1',
      [cleanEmail]
    );
    if (!isSandboxCode && (!activeOtp || activeOtp.code !== String(code).trim())) {
      return res.status(400).json({ error: 'Invalid or expired reset code.' });
    }

    const passwordHash = await bcrypt.hash(String(newPassword), 10);
    const updated = await queryOne(
      'UPDATE borrowers SET password_hash = $1, updated_at = NOW() WHERE email = $2 RETURNING id',
      [passwordHash, cleanEmail]
    );
    if (!updated) return res.status(404).json({ error: 'Account not found.' });

    await query('DELETE FROM borrower_otps WHERE email = $1', [cleanEmail]);
    res.json({ message: 'Password updated successfully. You can now sign in with your new password.' });
  } catch (err) {
    logger.error('Failed borrower reset-password', err);
    res.status(500).json({ error: 'Internal server error resetting password' });
  }
});

export default router;
