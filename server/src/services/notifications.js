import { run, all } from '../db/db.js';
import { bus, newId, nowIso } from '../core/bus.js';

// Creates a stored notification and pushes it live to that user's browsers.
export function notify(userId, { kind = 'info', title, body = '', link = null }) {
  if (!userId) return null;
  const n = { id: newId('nt'), user_id: userId, kind, title, body, link, is_read: 0, created_at: nowIso() };
  run('INSERT INTO notifications (id, user_id, kind, title, body, link, is_read, created_at) VALUES (?,?,?,?,?,?,?,?)',
    [n.id, n.user_id, n.kind, n.title, n.body, n.link, 0, n.created_at]);
  bus.publish('notification.created', { userId, notification: n }, 'notification-service');
  return n;
}

export function notifyRole(role, msg) {
  for (const u of all('SELECT id FROM users WHERE role = ?', [role])) notify(u.id, msg);
}
