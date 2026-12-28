// One odd address once kept the server busy for ever, so nobody else could open the portal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

// Each run is a server of its own that is stopped after a while, so a freeze fails this test instead of hanging it.
const open = (who, urls) => spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e', `
  const { cadet, visitor } = await import(${JSON.stringify(new URL('./helper.js', import.meta.url).href)});
  const c = cadet();
  const v = await visitor(${JSON.stringify(who)} === 'ano' ? 'sir' : c.reg_no);
  for (const u of ${JSON.stringify(urls)}) console.log((await v.get(u)).status);
  process.exit(0);`], { timeout: 20000, encoding: 'utf8' }).stdout.trim().split('\n');

const months = ['0000-01', '9999-12', '0000-00', '0', '99', '2026-13', '2000-01', '2099-12'];
test('an impossible month in the address shows a normal page', () => {
  for (const [who, page] of [['cadet', '/me/schedule'], ['ano', '/ano/schedule']]) {
    assert.deepEqual(open(who, months.map((m) => `${page}?month=${m}`)), months.map(() => '200'), page);
  }
});
