import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const start = (env) => new Promise((done) => {
  const p = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', new URL('../src/server.js', import.meta.url).pathname],
    { env: { ...process.env, DEMO: '', DATA_DIR: '', PORT: '0', RAILWAY_ENVIRONMENT_ID: '', RAILWAY_VOLUME_MOUNT_PATH: '', ...env } });
  let out = '';
  const see = (b) => { out += b; if (out.includes('is running')) p.kill('SIGTERM'); };
  p.stdout.on('data', see);
  p.stderr.on('data', see);
  p.on('exit', (code) => done({ code, out }));
});
const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ncc-server-'));

test('on Railway the portal starts only when its records are on lasting storage', async () => {
  const [volume, other] = [folder(), folder()];
  const none = await start({ RAILWAY_ENVIRONMENT_ID: 'x', DATA_DIR: other });
  assert.equal(none.code, 1);
  assert.match(none.out, /No lasting storage/);
  const outside = await start({ RAILWAY_ENVIRONMENT_ID: 'x', RAILWAY_VOLUME_MOUNT_PATH: volume, DATA_DIR: other });
  assert.equal(outside.code, 1);
  const good = await start({ RAILWAY_ENVIRONMENT_ID: 'x', RAILWAY_VOLUME_MOUNT_PATH: volume });
  assert.match(good.out, /is running/);
  assert.equal(good.code, 0); // it also stops cleanly when the host asks
  assert.ok(fs.existsSync(path.join(volume, 'ncc.db')));
});
