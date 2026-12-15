import { Router } from 'express';
import { get, all, run } from '../db/db.js';
import { requireAuth, signToken, publicUser, checkPassword, hashPassword, HttpError } from '../core/auth.js';
import { newId, nowIso } from '../core/bus.js';
import { audit } from '../core/audit.js';
import { DEMO_USERS, DEMO_PASSWORD } from '../db/seed.js';

export const authRouter = Router();

authRouter.post('/login', (req, res) => {
  const { email = '', password = '' } = req.body || {};
  const u = get('SELECT * FROM users WHERE email = ?', [String(email).toLowerCase().trim()]);
  if (!u || !checkPassword(u, String(password))) throw new HttpError(401, 'Wrong email or password');
  audit('user', u.id, 'auth.login');
  res.json({ token: signToken(u), user: publicUser(u) });
});

authRouter.post('/register', (req, res) => {
  const { name = '', email = '', password = '', city = '', language = 'en' } = req.body || {};
  const mail = String(email).toLowerCase().trim();
  if (name.trim().length < 2) throw new HttpError(400, 'Please enter your name');
  if (!/^\S+@\S+\.\S+$/.test(mail)) throw new HttpError(400, 'Please enter a valid email');
  if (String(password).length < 6) throw new HttpError(400, 'Password must be at least 6 characters');
  if (get('SELECT 1 AS x FROM users WHERE email = ?', [mail])) throw new HttpError(409, 'This email is already registered');
  const id = newId('u');
  run('INSERT INTO users (id, name, email, password_hash, role, language, city, meta, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    [id, name.trim(), mail, hashPassword(String(password)), 'patient', ['en', 'kn', 'hi'].includes(language) ? language : 'en', city.trim() || null, '{}', nowIso()]);
  const u = get('SELECT * FROM users WHERE id = ?', [id]);
  audit('user', id, 'auth.register');
  res.status(201).json({ token: signToken(u), user: publicUser(u) });
});

authRouter.get('/me', requireAuth(), (req, res) => {
  res.json({ user: publicUser(get('SELECT * FROM users WHERE id = ?', [req.user.id])) });
});

authRouter.patch('/me', requireAuth(), (req, res) => {
  const { language } = req.body || {};
  if (language && ['en', 'kn', 'hi'].includes(language)) run('UPDATE users SET language = ? WHERE id = ?', [language, req.user.id]);
  res.json({ user: publicUser(get('SELECT * FROM users WHERE id = ?', [req.user.id])) });
});

authRouter.get('/demo-accounts', (_req, res) => {
  const hints = {
    patient: 'Scan a medicine, get reminders',
    doctor: 'Reviews requests, earns credits',
    pharmacy: 'Receives refill requests',
    admin: 'Live system monitor',
  };
  res.json({
    password: DEMO_PASSWORD,
    accounts: DEMO_USERS.filter((u) => !['u_doctor2', 'u_doctor3'].includes(u.id)).map((u) => ({
      email: u.email, name: u.name, role: u.role, hint: u.id === 'u_patient2' ? 'Fresh start, one request waiting' : hints[u.role],
    })),
  });
});

export const notificationsRouter = Router();

notificationsRouter.get('/', requireAuth(), (req, res) => {
  const items = all('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 40', [req.user.id]);
  res.json({ notifications: items, unread: items.filter((n) => !n.is_read).length });
});

notificationsRouter.post('/read', requireAuth(), (req, res) => {
  run('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [req.user.id]);
  res.json({ ok: true });
});
