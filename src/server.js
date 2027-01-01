import path from 'node:path';
import { watchProcess } from './errors.js';
import { PORT, DEMO, DATA_DIR, LASTING_DIR, ON_RAILWAY } from './config.js';

let server;
watchProcess(() => Boolean(server?.listening));
// Without lasting storage the portal would look fine and then lose every record at the next update. Better not to start.
const lasting = LASTING_DIR && !path.relative(path.resolve(LASTING_DIR), DATA_DIR).startsWith('..');
if (ON_RAILWAY && !lasting && !DEMO) {
  console.error('No lasting storage. Attach a volume to this service, and keep DATA_DIR inside it.');
  process.exit(1);
}

const { app } = await import('./app.js');
const { hasAno } = await import('./auth.js');
server = app.listen(PORT, () => {
  console.log(`NCC portal is running at http://localhost:${server.address().port}`);
  if (!hasAno()) console.log(DEMO ? 'No demo data yet. Run: npm run demo:reset' : 'No ANO account yet. Set SETUP_KEY and open /setup, or run: npm run create-ano');
});

// When the host stops this copy to start a newer one, finish the pages that are being saved first.
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    server.closeIdleConnections();
    setTimeout(() => process.exit(0), 5000).unref();
  });
}
