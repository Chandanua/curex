# Architecture (v2, software only)

```
Browser (React SPA, role dashboards)  ⇄  REST /api  +  Socket.IO
                                          │
                        Express 5 server (Node 22, ES modules)
   ┌──────────────┬───────────────┬──────────────┬───────────────┐
   │ Scanner      │ Evidence/     │ AI/Compare   │ Review/Output │
   │ OCR, parser  │ Catalog/Price │ Explainer,   │ Doctor gate,  │
   │ identify     │ Manufacturer  │ Comparison   │ Credits, Doses│
   └──────────────┴───────────────┴──────────────┴───────────────┘
                     SQLite (sql.js, file persisted)
```

The four layers match the project plan: **Input → Data & Evidence → AI & Comparison → Output & Review**. The admin "Live pipeline" lights each box as events pass through it.

## Scan pipeline (`server/src/services/scan.js`)
1. `ocr.js` – PaddleOCR via ONNX (offline, optional dependency) reads the photo, then again turned 90°/270° or enlarged if the medicine is not found yet. Tesseract.js is the fallback.
2. `packparse.js` – brand, strengths, form, batch, expiry (state: ok / soon / expired), maker, MRP, prescription mark.
3. `identify.js` – level **product** (exact brand in the database), **molecule** (medicine recognised by name or common brand, 58 summaries) or **none**. Common pack words are never evidence.
4. `buildChecks` – expiry, batch alert list, maker licence, price against reference, prescription flag.
5. `buildReport` – evidence (Verified / Unverified / Unavailable), manufacturer profile, cheaper options with savings, comparison table, where to buy, clinician gate, traceability.
6. `ai.js` – `explainReport` in English/Kannada/Hindi (Gemini if configured, otherwise offline templates).

## Real-time
`core/bus.js` is an in-process event bus; every service publishes with a `source`. `realtime.js` maps events to Socket.IO rooms (`user:<id>`, `role:<role>`, `pharmacy:<id>`); admin receives everything plus `system.event` summaries.

## Dose engine (replaces the dispenser)
`doses.js` creates today's doses from each plan, ticks every 5 s, emits `dose.due`; the browser shows a pop-up, plays a sound and uses the Notification API. Actions: taken / snooze / skip. Demo mode misses a dose after 3 minutes with 1-minute snoozes (max 2). Low stock raises an automatic refill request.

## Credits (doctor rewards)
Review +10, evidence checked +2, clear note (60+ characters) +3, quick response +5, buy guidance +2, patient adherence streak +5. Points are identical whatever the decision, so credits never reward approving.

## Data
Tables: users, manufacturers, evidence, medicines, molecules, prices, pharmacies, scans, reviews, med_plans, dose_logs, refills, credits, notifications, audit, batch_alerts. Database file `server/data/trustmed2.db` (created and seeded on first start).
