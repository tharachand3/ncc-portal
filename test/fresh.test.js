// After a release every browser must fetch the new files together, never one new and one old.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { visitor, stop } from './helper.js';

after(stop);
const read = (f) => fs.readFileSync(new URL(`../public/${f}`, import.meta.url));
test('the version of the browser script covers the file it loads', async () => {
  const page = await (await visitor()).text('/login');
  const hash = createHash('sha1').update(read('app.js')).update(read('typed-dates.js')).digest('hex').slice(0, 10);
  assert.ok(page.includes(`/static/app.js?v=${hash}"`));
  const script = read('app.js').toString();
  assert.ok(!/^import .* from/m.test(script), 'a plain import has no version, so an old copy could be used');
  assert.ok(script.includes('import(`./typed-dates.js${new URL(import.meta.url).search}`)'));
});
