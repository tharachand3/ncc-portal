// What the ANO meets on the first day, when the portal is still empty.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { db, rules, visitor, stop } from './helper.js';

after(stop);
const first = rules.joiningBatch();
const tabs = (page) => [...page.matchAll(/\/ano\/cadets\/sheet\?batch=(\d+)"[^>]*>([^<]*)</g)].map((m) => m[2]);

test('names of all three years can be typed from the first day', async () => {
  const v = await visitor('sir');
  assert.deepEqual(tabs(await v.text('/ano/cadets/sheet')), [`Batch ${first} (first years)`, `Batch ${first - 1} (second years)`, `Batch ${first - 2} (third years)`]);
  const res = await v.post('/ano/cadets/sheet', { batch: first - 2, name_SD0: 'Senior One', course_SD0: 'CSE' });
  assert.equal(res.status, 303);
  assert.equal(db.get('SELECT batch FROM cadets WHERE name = ?', 'Senior One').batch, first - 2);
  assert.match(await v.text('/ano/cadets'), /Senior One/);
});
test('a batch that has finished is not offered again', async () => {
  db.run('UPDATE cadets SET active = 0 WHERE batch = ?', first - 2);
  assert.deepEqual(tabs(await (await visitor('sir')).text('/ano/cadets/sheet')), [`Batch ${first} (first years)`, `Batch ${first - 1} (second years)`]);
});
test('every page of the menu opens on an empty portal', async () => {
  db.run('DELETE FROM cadets');
  const v = await visitor('sir');
  const helpers = await v.text('/ano/helpers');
  assert.match(helpers, /Add the names of your cadets first/);
  assert.ok(!helpers.includes('Give this work'), 'no form without anyone to choose');
  const home = await v.text('/ano');
  const links = [...new Set([...home.matchAll(/href="(\/[^"#]+)"/g)].map((m) => m[1]).filter((u) => !u.startsWith('/static')))];
  assert.ok(links.length > 10);
  for (const u of [...links, '/ano/backups', '/ano/handover', '/ano/username', '/ano/previous/complete', '/ano/previous/add', '/ano/cadets/import', '/ano/cadets/new', '/ano/camps/new', '/ano/announcements/new']) assert.equal((await v.get(u)).status, 200, u);
});
