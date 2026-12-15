// Realtime hub: forwards every bus event to the right Socket.IO rooms.
// Rooms: user:<id>, role:<role>, pharmacy:<pharmacyId>. Admins receive everything
// plus a compact "system.event" stream for the live service map.
import { Server } from 'socket.io';
import { bus } from './core/bus.js';
import { verifyToken } from './core/auth.js';
import { careTeam } from './services/doses.js';

const clients = new Map(); // socket.id -> { userId, role, name, since }
const teamCache = new Map(); // patientId -> { at, ids }

function team(patientId) {
  const hit = teamCache.get(patientId);
  if (hit && Date.now() - hit.at < 10000) return hit.ids;
  const ids = careTeam(patientId);
  teamCache.set(patientId, { at: Date.now(), ids });
  return ids;
}

export function clientStats() {
  const byRole = {};
  for (const c of clients.values()) byRole[c.role] = (byRole[c.role] || 0) + 1;
  return { total: clients.size, byRole };
}

export function attachRealtime(httpServer) {
  const io = new Server(httpServer, { cors: { origin: true, credentials: true }, serveClient: false });

  io.use((socket, next) => {
    try {
      socket.user = verifyToken(socket.handshake.auth?.token);
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const u = socket.user;
    socket.join([`user:${u.id}`, `role:${u.role}`]);
    if (u.pharmacyId) socket.join(`pharmacy:${u.pharmacyId}`);
    clients.set(socket.id, { userId: u.id, role: u.role, name: u.name, since: Date.now() });
    socket.emit('hello', { serverTime: Date.now(), user: u });
    socket.on('disconnect', () => clients.delete(socket.id));
  });

  bus.on('*', (evt) => {
    const rooms = new Set(['role:admin', ...roomsFor(evt)]);
    io.to([...rooms]).emit(evt.type, evt);
    io.to('role:admin').emit('system.event', { id: evt.id, type: evt.type, at: evt.at, source: evt.source, summary: summarize(evt) });
  });

  return io;
}

function roomsFor({ type, payload: p }) {
  const r = [];
  const patientAndTeam = () => {
    if (!p.patientId) return;
    r.push(`user:${p.patientId}`);
    for (const d of team(p.patientId)) r.push(`user:${d}`);
  };
  switch (type) {
    case 'review.requested':
    case 'review.replied':
    case 'review.claimed':
    case 'review.decided':
      r.push('role:doctor');
      if (p.patientId) r.push(`user:${p.patientId}`);
      break;
    case 'credits.awarded':
      r.push('role:doctor'); // every doctor's leaderboard updates live
      break;
    case 'refill.created':
    case 'refill.updated':
      if (p.pharmacyId) r.push(`pharmacy:${p.pharmacyId}`);
      if (p.patientId) r.push(`user:${p.patientId}`);
      break;
    case 'notification.created':
      r.push(`user:${p.userId}`);
      break;
    case 'scan.progress':
      if (p.userId) r.push(`user:${p.userId}`);
      break;
    case 'scan.completed':
      if (p.userId) r.push(`user:${p.userId}`);
      break;
    case 'price.updated':
    case 'evidence.updated':
      r.push('role:patient', 'role:doctor', 'role:pharmacy');
      break;
    case 'dose.due':
    case 'dose.snoozed':
    case 'dose.taken':
    case 'dose.skipped':
    case 'dose.missed':
    case 'plan.updated':
    case 'adherence.updated':
      patientAndTeam();
      break;
    default:
      break;
  }
  return r;
}

export function summarize({ type, payload: p }) {
  try {
    switch (type) {
      case 'scan.progress': return `Scan ${p.scanId?.slice(-4)}: ${p.label}`;
      case 'scan.completed': return `${p.userName || 'User'} scanned ${p.medicine || 'a pack'} (${p.level}, ${Math.round((p.confidence || 0) * 100)}%, ${p.engine}, ${p.ms} ms)${p.flags ? ` - ${p.flags} alert` : ''}`;
      case 'comparison.created': return `Compared ${p.a} with ${p.b}`;
      case 'ai.explained': return `AI explained a report in ${p.lang} (${p.source})`;
      case 'dose.due': return `${p.patientName}: time for ${p.medicine} (${p.slot})`;
      case 'dose.taken': return `${p.patientName} took ${p.medicine} (${p.slot})`;
      case 'dose.snoozed': return `${p.patientName} snoozed ${p.medicine}`;
      case 'dose.skipped': return `${p.patientName} skipped ${p.medicine}`;
      case 'dose.missed': return `${p.patientName} missed ${p.medicine} (${p.slot})`;
      case 'plan.updated': return p.removed ? 'A dose plan was removed' : `Dose plan updated: ${p.plan?.name}${p.byDoctor ? ' (by a doctor)' : ''}`;
      case 'plan.stock_low': return `${p.medicine}: only ${p.remaining} left`;
      case 'adherence.updated': return `Adherence ${p.stats.adherencePct ?? '-'}%, streak ${p.stats.streak}`;
      case 'review.requested': return `${p.patientName} asked a doctor: ${p.item?.title}`;
      case 'review.claimed': return `${p.doctorName} opened a request`;
      case 'review.decided': return `${p.doctorName}: ${p.outcomeLabel} for ${p.patientName}`;
      case 'review.replied': return `${p.patientName} answered the doctor`;
      case 'credits.awarded': return `${p.doctorName}: ${p.points > 0 ? '+' : ''}${p.points} credits (balance ${p.balance})`;
      case 'refill.created': return `Refill ${p.refill.medicine} -> ${p.refill.pharmacyName} (${p.refill.origin === 'auto_stock_low' ? 'automatic' : 'by patient'})`;
      case 'refill.updated': return `Refill ${p.refill.medicine}: ${p.refill.status}`;
      case 'notification.created': return `Alert: ${p.notification.title}`;
      case 'admin.broadcast': return `${p.by} sent "${p.title}" to ${p.recipients} users`;
      case 'price.updated': return `Price updated: ${p.medicine} Rs ${p.price}`;
      case 'evidence.updated': return `Evidence ${p.docType} for ${p.owner}: ${p.status}`;
      default: return type;
    }
  } catch {
    return type;
  }
}
