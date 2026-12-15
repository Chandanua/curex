import { startServer } from './app.js';
import { flush } from './db/db.js';

startServer().catch((e) => {
  if (e.code === 'EADDRINUSE') console.error(`\nPort is already in use. Close the other server or set PORT in .env\n`);
  else console.error(e);
  process.exit(1);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    flush();
    process.exit(0);
  });
}
