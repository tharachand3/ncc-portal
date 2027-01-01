// After a release every browser must fetch the new files together, never one new and one old.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { visitor, stop } from './helper.js';

after(stop);
const read = (f) => fs.readFileSync(new URL(`../public/${f}`, import.meta.url));
test('the version of the browser script covers the files it loads', async () => {
  const page = await (await visitor()).text('/login');
  const hash = createHash('sha1').update(read('app.js')).update(read('typed-dates.js')).update(read('phone-app.js')).digest('hex').slice(0, 10);
  assert.ok(page.includes(`/static/app.js?v=${hash}"`));
  const script = read('app.js').toString();
  assert.ok(!/^import .* from/m.test(script), 'a plain import has no version, so an old copy could be used');
  assert.match(script, /const version = new URL\(import\.meta\.url\)\.search;/);
  assert.deepEqual(script.match(/\bimport\(.*?\)/g), ['import(`./${name}${version}`)'], 'every other script is fetched in one place, with the version');
  for (const f of ['typed-dates.js', 'phone-app.js']) assert.ok(script.includes(`await more('${f}')`), f);
});
