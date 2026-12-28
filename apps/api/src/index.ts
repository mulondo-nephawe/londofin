import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { createServer } from 'http';

import { db } from './db/client';
import { ensureBuckets } from './services/storage';
import { logger } from './lib/logger';
import { errorHandler } from './middleware/errorHandler';
import { authMiddleware, requireRole, requireStaff } from './middleware/auth';
import { tenantMiddleware } from './middleware/tenant';

// Routes
import authRoutes from './routes/auth';
import borrowerRoutes from './routes/borrowers';
import loanRoutes from './routes/loans';
import contractRoutes from './routes/contracts';
import paymentRoutes from './routes/payments';
import mandateRoutes from './routes/mandates';
import creditorRoutes from './routes/creditors';
import complianceRoutes from './routes/compliance';
import l700Routes from './routes/l700';
import fraudRoutes from './routes/fraud';
import webhookRoutes from './routes/webhooks';
import dashboardRoutes from './routes/dashboard';
import auditRoutes from './routes/audit';
import tenantRoutes from './routes/tenants';
import tenantsPublicRoutes from './routes/tenantsPublic';
import tenantSettingsRoutes from './routes/tenantSettings';
import borrowerAuthRoutes from './routes/borrowerAuth';
import borrowerPortalRoutes from './routes/borrowerPortal';
import publicSiteRoutes from './routes/publicSite';
import agentRoutes from './routes/agents';

// Jobs
import { startScheduledJobs } from './jobs';

const app = express();
app.set('trust proxy', 1);
const PORT = process.env.PORT || 3001;

// ─── Security & Middleware ───────────────────────────────────
app.use(helmet());
app.use(compression());
app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    const allowed = (process.env.ALLOWED_ORIGINS || 'http://localhost:3000,http://localhost:3002').split(',');
    const isAllowed =
      allowed.includes(origin) ||
      /^https:\/\/([a-z0-9-]+\.)?yourloanadmin\.co\.za$/i.test(origin) ||
      /^https:\/\/([a-z0-9-]+\.)?londofin\.co\.za$/i.test(origin) ||
      /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin);
    callback(null, isAllowed);
  },
  credentials: true,
}));
app.use(morgan('combined', { stream: { write: (msg) => logger.info(msg.trim()) } }));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Rate limiting
const limiter = rateLimit({
  windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_MAX) || 100,
  message: { error: 'Too many requests, please try again later.' },
});
app.use('/api/', limiter);

// ─── Health Check ────────────────────────────────────────────
app.get('/health', async (_req, res) => {
  try {
    await db.query('SELECT 1');
    res.json({ status: 'ok', service: 'LoanMaster Pro API', version: '1.0.0', ts: new Date().toISOString() });
  } catch {
    res.status(503).json({ status: 'error', message: 'Database unavailable' });
  }
});

// ─── Public Routes ───────────────────────────────────────────
app.use('/api/auth', authRoutes);
app.use('/api/auth/borrower', tenantMiddleware, borrowerAuthRoutes);
app.use('/api/webhooks', webhookRoutes); // Netcash webhook — no auth
app.use('/api/tenants/resolve', tenantsPublicRoutes); // Public: tenant config resolution by hostname
app.use('/api/public', publicSiteRoutes); // Public: live pricing, platform settings, demo & partner leads

// ─── Protected Routes ────────────────────────────────────────
app.use('/api/dashboard', authMiddleware, requireStaff, tenantMiddleware, dashboardRoutes);
app.use('/api/borrowers', authMiddleware, requireStaff, tenantMiddleware, borrowerRoutes);
app.use('/api/loans', authMiddleware, requireStaff, tenantMiddleware, loanRoutes);
app.use('/api/contracts', authMiddleware, requireStaff, tenantMiddleware, contractRoutes);
app.use('/api/payments', authMiddleware, requireStaff, tenantMiddleware, paymentRoutes);
app.use('/api/mandates', authMiddleware, requireStaff, tenantMiddleware, mandateRoutes);
app.use('/api/creditors', authMiddleware, requireStaff, tenantMiddleware, creditorRoutes);
app.use('/api/compliance', authMiddleware, requireStaff, tenantMiddleware, complianceRoutes);
app.use('/api/l700', authMiddleware, requireStaff, tenantMiddleware, l700Routes);
app.use('/api/fraud', authMiddleware, requireStaff, tenantMiddleware, fraudRoutes);
app.use('/api/audit', authMiddleware, requireStaff, tenantMiddleware, auditRoutes);
app.use('/api/tenant-settings', authMiddleware, requireStaff, tenantMiddleware, tenantSettingsRoutes);
app.use('/api/tenants', authMiddleware, requireRole('SUPER_ADMIN'), tenantRoutes);
app.use('/api/borrower', authMiddleware, tenantMiddleware, borrowerPortalRoutes);
app.use('/api/borrower/portal', authMiddleware, tenantMiddleware, borrowerPortalRoutes);
app.use('/api/agents', authMiddleware, requireStaff, tenantMiddleware, agentRoutes);

// ─── Error Handler ───────────────────────────────────────────
app.use(errorHandler);

// ─── Start (local/VPS only; Vercel invokes exported app directly) ───
if (!process.env.VERCEL) {
  const server = createServer(app);

  server.listen(PORT, async () => {
    logger.info(`LoanMaster Pro API running on port ${PORT}`);
    logger.info(`NCR Registration: ${process.env.NCR_REGISTRATION_NO}`);
    logger.info(`Environment: ${process.env.NODE_ENV}`);

    try {
      await ensureBuckets();
      logger.info('S3 storage buckets verified/created');
    } catch (err) {
      logger.error('Failed to initialize storage buckets', err);
    }

    await startScheduledJobs();
    logger.info('Scheduled jobs started');
  });

  process.on('SIGTERM', () => {
    logger.info('SIGTERM received — shutting down gracefully');
    server.close(() => {
      logger.info('Server closed');
      process.exit(0);
    });
  });
}

export default app;
