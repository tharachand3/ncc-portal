// Two people at the same time: a save must never undo what someone else saved while the page was open.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { db, dates, cadet, visitor, filled, stop } from './helper.js';

after(stop);
const now = dates.today();
const parade = (d = now) => Number(db.run("INSERT INTO activities (kind, title, date, start, end, units) VALUES ('parade','Parade',?,'16:00','18:00',1)", d).lastInsertRowid);
const marks = (id) => Object.fromEntries(db.all('SELECT cadet_id, status FROM attendance WHERE activity_id = ?', id).map((x) => [x.cadet_id, x.status]));

const [asha, bala, charu] = ['Asha', 'Bala', 'Charu'].map((name, i) => cadet({ name, division: i === 2 ? 'SW' : 'SD' }));
const sir = await visitor('sir');
const other = await visitor('sir');

test('two people take the same attendance, one for SD and one for SW', async () => {
  const id = parade();
  const url = `/ano/schedule/${id}/attendance`;
  const [first, second] = [await sir.text(url), await other.text(url)];
  await sir.post(url, filled(first, 'Save attendance', { [`c${asha.id}`]: 'A' }));
  const res = await other.post(url, filled(second, 'Save attendance', { [`c${charu.id}`]: 'A' }));
  assert.deepEqual(marks(id), { [asha.id]: 'A', [bala.id]: 'P', [charu.id]: 'A' });
  assert.match(decodeURIComponent(res.headers.get('set-cookie')), /SD: 1 of 2 present, SW: 0 of 1 present\. 1 mark saved by someone else while this page was open was kept/);
});
test('a correction from an older page changes only the mark that was touched', async () => {
  const id = parade();
  const url = `/ano/schedule/${id}/attendance`;
  await sir.post(url, filled(await sir.text(url), 'Save attendance'));
  const [first, second] = [await sir.text(url), await other.text(url)];
  await sir.post(url, filled(first, 'Save attendance', { [`c${asha.id}`]: 'OD' }));
  await other.post(url, filled(second, 'Save attendance', { [`c${bala.id}`]: 'A' }));
  assert.deepEqual(marks(id), { [asha.id]: 'OD', [bala.id]: 'A', [charu.id]: 'P' });
  // The one who touches the same cadet later has the last word.
  await other.post(url, filled(second, 'Save attendance', { [`c${asha.id}`]: 'A' }));
  assert.equal(marks(id)[asha.id], 'A');
});
