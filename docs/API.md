# API (all under `/api`, JSON, `Authorization: Bearer <token>` except login/register/health)

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/login`, `POST /auth/register`, `GET/PATCH /auth/me`, `GET /auth/demo-accounts`, `GET /health` |
| Scan | `GET /samples`, `POST /scans` (raw image body), `POST /scans/text` `{text}`, `GET /scans`, `GET /scans/:id/report?alt&dpd`, `POST /scans/:id/explain` `{lang,altId,dosesPerDay}`, `POST /scans/:id/relink` `{medicineId}`, `GET /scans/:id/image?t=token` |
| Catalog | `GET /medicines`, `GET /medicines/:id`, `GET /medicines/:id/alternatives`, `GET /manufacturers/:id`, `GET /pharmacies`, `POST /compare`, `GET /comparisons[/:id]`, `POST /ai/explain`, `GET /ai/status` |
| Doctor review | `GET/POST /reviews`, `GET /reviews/:id`, `POST /reviews/:id/claim`, `POST /reviews/:id/decision`, `POST /reviews/:id/reply` |
| Doses | `GET /doses/today`, `POST /doses/test`, `POST /doses/:id/act` `{action: taken|snooze|skip}`, `GET/POST /plans`, `PATCH/DELETE /plans/:id` |
| Credits | `GET /credits/me`, `/credits/leaderboard`, `/credits/rules`, `POST /credits/redeem` |
| Pharmacy | `GET/POST /refills`, `PATCH /refills/:id`, `GET /pharmacy/me`, `PUT /pharmacy/prices/:id` |
| Admin | `GET /admin/overview`, `/admin/audit`, `/admin/users`, `/admin/evidence`; `POST /admin/broadcast`, `/admin/test-dose`, `/admin/medicines`; `PATCH /admin/evidence/:id`, `/admin/prices/:id` |
| Notifications | `GET /notifications`, `POST /notifications/read` |

**Socket.IO** (same origin, `auth: {token}`): `hello` (server time), `scan.progress`, `review.created|claimed|decided|replied`, `credits.awarded`, `dose.due|taken|missed|skipped|snoozed`, `plan.updated`, `refill.*`, `notification.created`, `comparison.created`, `system.event` (admin).
