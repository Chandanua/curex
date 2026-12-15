import { Router } from 'express';
import { requireAuth } from '../core/auth.js';
import { createReviewRequest, listReviews, reviewDetail, claimReview, decideReview, replyToReview } from '../services/reviews.js';

export const reviewsRouter = Router();

reviewsRouter.get('/', requireAuth(), (req, res) => res.json({ reviews: listReviews(req.user, req.query) }));
reviewsRouter.post('/', requireAuth('patient'), (req, res) => res.status(201).json({ review: createReviewRequest(req.user, req.body || {}) }));
reviewsRouter.get('/:id', requireAuth(), (req, res) => res.json({ review: reviewDetail(req.user, req.params.id) }));
reviewsRouter.post('/:id/claim', requireAuth('doctor'), (req, res) => res.json({ review: claimReview(req.user, req.params.id) }));
reviewsRouter.post('/:id/decision', requireAuth('doctor'), (req, res) => res.json({ review: decideReview(req.user, req.params.id, req.body || {}) }));
reviewsRouter.post('/:id/reply', requireAuth('patient'), (req, res) => res.json({ review: replyToReview(req.user, req.params.id, req.body || {}) }));
