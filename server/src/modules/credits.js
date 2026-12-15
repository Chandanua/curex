import { Router } from 'express';
import { requireAuth } from '../core/auth.js';
import { wallet, leaderboard, redeem, CREDIT_RULES, TIERS } from '../services/credits.js';
import { config } from '../config.js';

export const creditsRouter = Router();

creditsRouter.get('/me', requireAuth('doctor'), (req, res) => res.json(wallet(req.user.id)));
creditsRouter.get('/leaderboard', requireAuth(), (_req, res) => res.json({ leaderboard: leaderboard() }));
creditsRouter.get('/rules', (_req, res) => res.json({ rules: CREDIT_RULES, tiers: TIERS, quickReviewMin: config.quickReviewMin }));
creditsRouter.post('/redeem', requireAuth('doctor'), (req, res) => res.json(redeem(req.user.id, req.body?.itemId)));
