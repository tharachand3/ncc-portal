// Small bugs found by asking "what if": two parades on a day, a wrong address, a cadet who has left, a short year.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { db, dates, cadet, visitor, filled, stop } from './helper.js';

after(stop);
const sir = await visitor('sir');
const parade = (d, start, units, batches = '') => Number(db.run("INSERT INTO activities (kind, title, date, start, end, units, batches) VALUES ('parade','Parade',?,?,'18:00',?,?)", d, start, units, batches).lastInsertRowid);

test('the planner counts every parade of a day, not only the last one', async () => {
  const [a] = [parade('2031-08-08', '14:00', 2, '2024'), parade('2031-08-08', '16:00', 1, '2025')];
  const page = await sir.text('/ano/schedule/plan?sem=2031-7');
  assert.match(page, /August 2031 <span data-had="3">3 parades/);
  assert.match(page, /data-already="3"/);
  assert.match(page, new RegExp(`month=2031-08#a${a}" aria-label="[^"]*2 parades on the schedule">8<i>2-6</i><em>\\+1</em>`));
});
