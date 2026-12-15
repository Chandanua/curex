import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { config } from './config.js';
import { openDb, closeDb } from './db/db.js';
import { seedIfEmpty } from './db/seed.js';
import { initRefills } from './services/refills.js';
import { startDoseEngine, stopDoseEngine } from './services/doses.js';
import { warmUpOcr, stopOcr } from './services/ocr.js';
import { attachRealtime } from './realtime.js';
import { authRouter, notificationsRouter } from './modules/auth.js';
import { catalogRouter } from './modules/catalog.js';
import { scansRouter } from './modules/scans.js';
import { reviewsRouter } from './modules/reviews.js';
import { dosesRouter } from './modules/doses.js';
import { creditsRouter } from './modules/credits.js';
import { pharmacyRouter } from './modules/pharmacy.js';
import { adminRouter } from './modules/admin.js';

let servicesStarted = false;

export function lanAddresses() {
  return Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
}

export async function startServer({ port = config.port, host = config.host, dbFile = config.dbFile, quiet = false, warmOcr = true } = {}) {
  await openDb(dbFile);
  seedIfEmpty();
  if (!servicesStarted) {
    initRefills();
    servicesStarted = true;
  }
  startDoseEngine();
  if (warmOcr) warmUpOcr(); // load the OCR engine in the background so the first scan is quick

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // The browser uses this to show a clock that is synced to the server (India time).
  app.get('/api/health', (_req, res) => res.json({ ok: true, time: Date.now(), demoMode: config.demoMode }));
  app.use('/samples', express.static(config.samplesDir, { maxAge: '1h' }));
  app.use('/api/auth', authRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/reviews', reviewsRouter);
  app.use('/api/credits', creditsRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api', scansRouter);
  app.use('/api', dosesRouter);
  app.use('/api', catalogRouter);
  app.use('/api', pharmacyRouter);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

  // Serve the built web app (npm run build) from the same port
  const indexHtml = path.join(config.clientDist, 'index.html');
  if (fs.existsSync(indexHtml)) {
    app.use(express.static(config.clientDist));
    app.use((req, res, next) => (req.method === 'GET' ? res.sendFile(indexHtml) : next()));
  } else {
    app.get('/', (_req, res) => res.type('text').send('TRUSTMED API is running. For the web app run "npm run dev" and open http://localhost:5173, or "npm run demo" to build and serve it here.'));
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    const status = err.status || err.statusCode || 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'Something went wrong on the server' : err.type === 'entity.too.large' ? 'Photo is too large' : err.message });
  });

  const server = http.createServer(app);
  const io = attachRealtime(server);

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });
  const actual = server.address().port;

  if (!quiet) {
    console.log('\n  TRUSTMED server ready');
    console.log(`  Open the app:    http://localhost:${actual}   (dev mode: http://localhost:5173)`);
    for (const ip of lanAddresses()) console.log(`  On your Wi-Fi:   http://${ip}:${actual}`);
    console.log(`  Photo reading:   ${config.geminiKey ? 'Gemini vision, with offline OCR as backup' : 'offline OCR (PaddleOCR, Tesseract as backup). Set GEMINI_API_KEY for AI vision'}`);
    console.log(`  AI explanations: ${config.geminiKey ? 'Gemini (' + config.geminiModel + ')' : 'offline explainer (English, Kannada, Hindi)'}`);
    console.log(`  Demo mode:       ${config.demoMode ? `on (dose counted missed after ${config.timing.missAfterMin} min, snooze ${config.timing.snoozeMin} min)` : 'off'}\n`);
  }

  return {
    server, io, port: actual,
    async close() {
      stopDoseEngine();
      await stopOcr();
      io.close();
      await new Promise((r) => server.close(() => r()));
      closeDb();
    },
  };
}
