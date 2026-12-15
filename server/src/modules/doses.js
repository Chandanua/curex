import { Router } from 'express';
import { requireAuth } from '../core/auth.js';
import { listPlans, createPlan, updatePlan, removePlan, todayView, adherenceStats, actOnDose, triggerTest } from '../services/doses.js';
import { config } from '../config.js';

export const dosesRouter = Router();

dosesRouter.get('/doses/today', requireAuth('patient'), (req, res) => {
  res.json({ ...todayView(req.user.id), stats: adherenceStats(req.user.id), plans: listPlans(req.user.id), timing: config.timing });
});
dosesRouter.post('/doses/test', requireAuth('patient'), (req, res) => res.status(201).json({ dose: triggerTest(req.user.id, req.body?.planId) }));
dosesRouter.post('/doses/:id/act', requireAuth('patient'), (req, res) => res.json({ dose: actOnDose(req.user, req.params.id, req.body?.action) }));

dosesRouter.get('/plans', requireAuth('patient'), (req, res) => res.json({ plans: listPlans(req.user.id) }));
dosesRouter.post('/plans', requireAuth('patient'), (req, res) => res.status(201).json({ plan: createPlan(req.user.id, req.body || {}) }));
dosesRouter.patch('/plans/:id', requireAuth('patient'), (req, res) => res.json({ plan: updatePlan(req.user, req.params.id, req.body || {}) }));
dosesRouter.delete('/plans/:id', requireAuth('patient'), (req, res) => res.json(removePlan(req.user, req.params.id)));
