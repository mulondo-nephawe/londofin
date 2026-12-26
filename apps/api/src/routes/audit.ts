import { Router, Request, Response } from 'express';
import { query } from '../db/client';

const router = Router();

router.get('/export', async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  const isSuperAdmin = (req as any).user?.role === 'SUPER_ADMIN';
  try {
    const logs = await query(`
      SELECT al.created_at, u.full_name AS actor_name, al.action, al.entity_type, al.entity_id, al.actor_ip, al.hash
      FROM audit_log al
      LEFT JOIN users u ON u.id = al.actor_id
      ${isSuperAdmin ? '' : 'WHERE al.tenant_id = $1'}
      ORDER BY al.created_at DESC
    `, isSuperAdmin ? [] : [tenantId]);

    // Generate CSV content
    let csv = 'Timestamp (SAST),Actor,Action,Entity Type,Entity ID,IP Address,SHA-256 Hash\n';
    for (const log of (logs as any[])) {
      const date = new Date(log.created_at).toISOString();
      const actor = (log.actor_name || 'System Auto-Job').replace(/"/g, '""');
      const action = (log.action || '').replace(/"/g, '""');
      const entityType = (log.entity_type || '').replace(/"/g, '""');
      const entityId = log.entity_id || 'N/A';
      const ip = log.actor_ip || 'N/A';
      const hash = log.hash || 'N/A';

      csv += `"${date}","${actor}","${action}","${entityType}","${entityId}","${ip}","${hash}"\n`;
    }

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=audit-trail.csv');
    res.status(200).send(csv);
  } catch (err) {
    res.status(500).json({ error: 'Failed to export audit logs' });
  }
});

router.get('/', async (req: Request, res: Response) => {
  const tenantId = (req as any).tenantId;
  const isSuperAdmin = (req as any).user?.role === 'SUPER_ADMIN';
  try {
    const logs = await query(`
      SELECT al.*, u.full_name AS actor_name, t.name as tenant_name
      FROM audit_log al
      LEFT JOIN users u ON u.id = al.actor_id
      LEFT JOIN tenants t ON t.id = al.tenant_id
      ${isSuperAdmin ? '' : 'WHERE al.tenant_id = $1'}
      ORDER BY al.created_at DESC
      LIMIT 100
    `, isSuperAdmin ? [] : [tenantId]);
    res.json(logs);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch audit logs' });
  }
});

export default router;
