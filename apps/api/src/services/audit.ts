// ============================================================
// audit.ts — Immutable audit log (hash-chained)
// ============================================================
import crypto from 'crypto';
import { db } from '../db/client';

interface AuditEntry {
  entityType: string;
  entityId: string;
  action: string;
  actorId?: string;
  actorIp?: string;
  beforeData?: Record<string, unknown>;
  afterData?: Record<string, unknown>;
  tenantId?: string;
}

let lastHash = '0'.repeat(64); // Genesis hash

export async function auditLog(entry: AuditEntry): Promise<void> {
  const payload = JSON.stringify({ ...entry, ts: new Date().toISOString() });
  const hash = crypto.createHash('sha256').update(lastHash + payload).digest('hex');
  lastHash = hash;

  await db.query(
    `INSERT INTO audit_log (entity_type, entity_id, action, actor_id, actor_ip, before_data, after_data, hash, tenant_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [
      entry.entityType, entry.entityId, entry.action,
      entry.actorId || null, entry.actorIp || null,
      entry.beforeData ? JSON.stringify(entry.beforeData) : null,
      entry.afterData ? JSON.stringify(entry.afterData) : null,
      hash,
      entry.tenantId || null
    ]
  );
}
