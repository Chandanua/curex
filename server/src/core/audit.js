import { run, toJson } from '../db/db.js';
import { nowIso } from './bus.js';

// Append-only audit trail (who did what, when). Shown in the admin dashboard.
export function audit(actorType, actorId, event, entity = null, entityId = null, detail = null) {
  try {
    run('INSERT INTO audit_logs (actor_type, actor_id, event, entity, entity_id, detail, created_at) VALUES (?,?,?,?,?,?,?)',
      [actorType, actorId, event, entity, entityId, detail ? toJson(detail) : null, nowIso()]);
  } catch (e) {
    console.error('[audit] failed', e.message);
  }
}
