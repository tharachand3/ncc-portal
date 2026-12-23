// The online demo on Vercel. Its disk starts empty, so the made-up cadets are created first.
// What visitors change is forgotten as soon as Vercel starts a fresh copy.
import os from 'node:os';
import path from 'node:path';

process.env.DEMO = '1';
process.env.DEMO_DIR ||= path.join(os.tmpdir(), 'ncc-demo');
process.env.HTTPS = '1';
process.env.TRUST_PROXY = '1';
await import('../scripts/demo.js');
const { app } = await import('../src/app.js');
export default app;
