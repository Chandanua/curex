import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import { get, parseJson } from '../db/db.js';

export function publicUser(u) {
  if (!u) return null;
  const meta = parseJson(u.meta, {});
  return { id: u.id, name: u.name, email: u.email, role: u.role, phone: u.phone, language: u.language, city: u.city, meta };
}

export function signToken(u) {
  const meta = parseJson(u.meta, {});
  return jwt.sign({ id: u.id, role: u.role, name: u.name, pharmacyId: meta.pharmacyId || null }, config.jwtSecret, { expiresIn: '7d' });
}

export function verifyToken(token) {
  return jwt.verify(token, config.jwtSecret);
}

export function checkPassword(user, password) {
  return bcrypt.compareSync(password, user.password_hash);
}

export function hashPassword(pw) {
  return bcrypt.hashSync(pw, 8);
}

// Express middleware: requireAuth() or requireAuth('doctor', 'admin')
export function requireAuth(...roles) {
  return (req, res, next) => {
    const h = req.headers.authorization || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Please log in' });
    try {
      req.user = verifyToken(token);
    } catch {
      return res.status(401).json({ error: 'Session expired, please log in again' });
    }
    if (roles.length && !roles.includes(req.user.role)) return res.status(403).json({ error: 'Not allowed for your role' });
    next();
  };
}

// Optional auth: attaches req.user when a valid token is present.
export function optionalAuth(req, _res, next) {
  const h = req.headers.authorization || '';
  if (h.startsWith('Bearer ')) {
    try { req.user = verifyToken(h.slice(7)); } catch { /* ignore */ }
  }
  next();
}

// Who may see a patient's data: the patient, admins, doctors involved in their reviews,
// and pharmacies handling their refills.
export function canAccessPatient(user, patientId) {
  if (!user || !patientId) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'patient') return user.id === patientId;
  if (user.role === 'doctor') return !!get('SELECT 1 AS ok FROM review_requests WHERE patient_id = ? LIMIT 1', [patientId]);
  if (user.role === 'pharmacy') return !!get('SELECT 1 AS ok FROM refill_requests WHERE patient_id = ? AND pharmacy_id = ? LIMIT 1', [patientId, user.pharmacyId]);
  return false;
}

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
