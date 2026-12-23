import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { db, dates, cadet, visitor, stop } from './helper.js';

after(stop);
const now = dates.today();
const act = (title, date, over = {}) => Number(db.run('INSERT INTO activities (kind, title, date, start, end, units, batches) VALUES (?,?,?,?,?,?,?)', 'parade', title, date, '16:00', '18:00', 1, over.batches || '').lastInsertRowid);
const a = cadet({ name: 'Asha One' });
const b = cadet({ name: 'Bala Two', batch: 2025 });
const sir = await visitor('sir');
const va = await visitor(a.reg_no);

test('on a quiet day Home says so, and points to the next parade', async () => {
  let h = await sir.text('/ano');
  assert.ok(h.includes('<h1>Home</h1>') && h.includes('No parade today') && h.includes('Nothing is on the schedule yet'));
  assert.ok(h.includes(`/ano/schedule/new?from=${now}`));
  act('Parade', dates.addDays(now, 20));
  h = await sir.text('/ano');
  assert.ok(h.includes(`Next is a parade on ${dates.fDay(dates.addDays(now, 20))}`), 'even when it is weeks away');
  assert.match(await va.text('/me'), /No parade today/);
});

test('on a parade day attendance is taken from Home and comes back to it', async () => {
  const id = act('Parade', now);
  const url = `/ano/schedule/${id}/attendance`;
  assert.ok((await sir.text('/ano')).includes(`class="btn primary" href="${url}"`));
  const mine = await va.text('/me');
  assert.ok(mine.includes('4 to 6 pm') && !mine.includes('Take attendance'), 'cadets only see it');

  const res = await sir.post(url, { [`c${a.id}`]: 'P', [`c${b.id}`]: 'A' });
  assert.equal(res.headers.get('location'), '/ano');
  const h = await sir.text('/ano');
  assert.ok(/<strong>1<\/strong> of 2 came/.test(h) && h.includes('Edit attendance'));
  assert.match(await va.text('/me'), /You were present/);
});

test('todays parade can be cancelled and put back from Home', async () => {
  const id = act('Wet Ground', now);
  assert.equal((await sir.post(`/ano/schedule/${id}/cancel`, { home: '1' })).headers.get('location'), '/ano');
  assert.ok((await sir.text('/ano')).includes('Put it back'));
  assert.match(await va.text('/me'), /Cancelled/);
  await sir.post(`/ano/schedule/${id}/cancel`, { home: '1' });
  assert.equal(db.get('SELECT cancelled c FROM activities WHERE id = ?', id).c, 0);
});

test('a helper who takes attendance gets the button, for every batch', async () => {
  const id = act('For Juniors', now, { batches: '2025' });
  assert.ok(!(await va.text('/me')).includes('For Juniors'));
  db.run('INSERT INTO helpers (cadet_id, tasks, until) VALUES (?,?,?)', a.id, 'attendance', now);
  const h = await va.text('/me');
  assert.ok(h.includes('For Juniors') && h.includes(`/ano/schedule/${id}/attendance`) && !h.includes('Cancel it'));
  assert.equal((await va.post(`/ano/schedule/${id}/attendance`, { [`c${b.id}`]: 'P' })).headers.get('location'), '/me');
});

test('things to do lists what is waiting, each with its button', async () => {
  const ids = [3, 4, 5, 6, 7].map((n) => act('Parade', dates.addDays(now, -n)));
  const type = db.get('SELECT id FROM camp_types LIMIT 1').id;
  const camp = Number(db.run('INSERT INTO camps (type_id, name, start, end, reply_by) VALUES (?,?,?,?,?)', type, 'Old Camp', dates.addDays(now, -9), dates.addDays(now, -2), dates.addDays(now, -12)).lastInsertRowid);
  const h = await sir.text('/ano');
  assert.equal(h.split('Attendance not taken:').length - 1, 3);
  assert.ok(h.includes('2 more without attendance') && h.includes('Old Camp has ended') && h.includes(`/ano/camps/${camp}/complete`));
  db.run(`UPDATE activities SET marked_at = ? WHERE id IN (${ids.join(',')})`, now);
  assert.ok(!(await sir.text('/ano')).includes('Attendance not taken:'));
});
