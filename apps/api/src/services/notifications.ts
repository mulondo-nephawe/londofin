import axios from 'axios';
import { query } from '../db/client';
import { logger } from '../lib/logger';

let notifTableReady = false;
async function ensureNotificationTable() {
  if (notifTableReady) return;
  await query(`
    CREATE TABLE IF NOT EXISTS notification_logs (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      tenant_id UUID,
      borrower_id UUID,
      channel VARCHAR(20) NOT NULL,
      recipient VARCHAR(180) NOT NULL,
      event VARCHAR(80) NOT NULL,
      subject VARCHAR(255),
      provider VARCHAR(40) NOT NULL,
      status VARCHAR(30) NOT NULL,
      error_message TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  notifTableReady = true;
}

export interface NotificationPayload {
  tenantId?: string | null;
  borrowerId?: string | null;
  email?: string | null;
  mobile?: string | null;
  event: string;
  subject: string;
  html: string;
  smsText?: string;
}

/**
 * Unified transactional Email (Resend / SendGrid) & SMS (BulkSMS SA / Clickatell) dispatcher.
 * Always writes an auditable delivery record into `notification_logs`.
 */
export async function sendTransactionalNotification(payload: NotificationPayload) {
  await ensureNotificationTable().catch((err) => logger.warn('notification_logs table check skipped', err));

  const results: { email?: { status: string; provider: string }; sms?: { status: string; provider: string } } = {};
  const fromEmail = process.env.FROM_EMAIL || 'no-reply@yourloanadmin.co.za';

  // 1. Email dispatch
  if (payload.email) {
    let provider = 'LOG_ONLY';
    let status = 'QUEUED_NO_KEY';
    let errorMsg: string | null = null;

    try {
      if (process.env.RESEND_API_KEY) {
        provider = 'RESEND';
        await axios.post(
          'https://api.resend.com/emails',
          {
            from: fromEmail,
            to: [payload.email],
            subject: payload.subject,
            html: payload.html,
          },
          { headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` }, timeout: 10000 }
        );
        status = 'SENT';
      } else if (process.env.SENDGRID_API_KEY) {
        provider = 'SENDGRID';
        await axios.post(
          'https://api.sendgrid.com/v3/mail/send',
          {
            personalizations: [{ to: [{ email: payload.email }] }],
            from: { email: fromEmail },
            subject: payload.subject,
            content: [{ type: 'text/html', value: payload.html }],
          },
          { headers: { Authorization: `Bearer ${process.env.SENDGRID_API_KEY}` }, timeout: 10000 }
        );
        status = 'SENT';
      } else {
        logger.info(`[NOTIFICATION EMAIL - ${payload.event}] To: ${payload.email} | Subject: ${payload.subject}`);
      }
    } catch (err: any) {
      status = 'FAILED';
      errorMsg = err?.message || 'Email dispatch failed';
      logger.error(`Transactional email failed (${payload.event})`, err);
    }

    results.email = { status, provider };
    await query(
      `INSERT INTO notification_logs (tenant_id, borrower_id, channel, recipient, event, subject, provider, status, error_message)
       VALUES ($1,$2,'EMAIL',$3,$4,$5,$6,$7,$8)`,
      [
        payload.tenantId || null,
        payload.borrowerId || null,
        payload.email,
        payload.event,
        payload.subject,
        provider,
        status,
        errorMsg,
      ]
    ).catch(() => {});
  }

  // 2. SMS dispatch (BulkSMS SA or Clickatell)
  if (payload.mobile && payload.smsText) {
    let provider = 'LOG_ONLY';
    let status = 'QUEUED_NO_KEY';
    let errorMsg: string | null = null;

    try {
      if (process.env.BULKSMS_TOKEN_ID && process.env.BULKSMS_TOKEN_SECRET) {
        provider = 'BULKSMS_SA';
        const auth = Buffer.from(`${process.env.BULKSMS_TOKEN_ID}:${process.env.BULKSMS_TOKEN_SECRET}`).toString('base64');
        await axios.post(
          'https://api.bulksms.com/v1/messages',
          { to: payload.mobile, body: payload.smsText },
          { headers: { Authorization: `Basic ${auth}` }, timeout: 10000 }
        );
        status = 'SENT';
      } else if (process.env.CLICKATELL_API_KEY) {
        provider = 'CLICKATELL';
        await axios.post(
          'https://platform.clickatell.com/v1/message',
          { messages: [{ channel: 'sms', to: payload.mobile.replace(/^\+/, ''), content: payload.smsText }] },
          { headers: { Authorization: process.env.CLICKATELL_API_KEY }, timeout: 10000 }
        );
        status = 'SENT';
      } else {
        logger.info(`[NOTIFICATION SMS - ${payload.event}] To: ${payload.mobile} | Body: ${payload.smsText}`);
      }
    } catch (err: any) {
      status = 'FAILED';
      errorMsg = err?.message || 'SMS dispatch failed';
      logger.error(`Transactional SMS failed (${payload.event})`, err);
    }

    results.sms = { status, provider };
    await query(
      `INSERT INTO notification_logs (tenant_id, borrower_id, channel, recipient, event, subject, provider, status, error_message)
       VALUES ($1,$2,'SMS',$3,$4,$5,$6,$7,$8)`,
      [
        payload.tenantId || null,
        payload.borrowerId || null,
        payload.mobile,
        payload.event,
        payload.subject,
        provider,
        status,
        errorMsg,
      ]
    ).catch(() => {});
  }

  return results;
}
