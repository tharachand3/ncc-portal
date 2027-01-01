// Announcing a camp: dates typed in short, and a new camp type made on the spot.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { db, dates, cadet, visitor, stop } from './helper.js';
import { readCampDay, readCampDays } from '../public/typed-dates.js';

after(stop);
const now = '2026-12-28';

test('a camp date without a year is the coming one', () => {
  const first = (s) => readCampDay('start', s, now);
  assert.equal(first('18 aug'), '2027-08-18', 'not last August');
  for (const s of ['5 jan', 'jan 5', '5/1', '05.01', '5th January', 'Tue, 5 Jan 2027']) assert.equal(first(s), '2027-01-05', s);
  assert.equal(first('20 dec'), '2026-12-20', 'a camp that has just begun can still be written down');
  assert.equal(first('today'), now);
  assert.equal(first('8 aug 2026'), '2026-08-08', 'a typed year is kept');
  for (const s of ['hello', '31 feb', '8 xyz', '45', '8/13']) assert.equal(first(s), null, s);
});
test('the last day follows the first day, and the reply date comes before it', () => {
  assert.equal(readCampDay('end', '6 jan', now, '2026-12-28'), '2027-01-06');
  assert.equal(readCampDay('end', '18 aug', now, '2027-05-08'), '2027-08-18');
  assert.equal(readCampDay('end', '19', now, '2027-01-10'), '2027-01-19');
  assert.equal(readCampDay('reply', '30 dec', now, '2027-01-10'), '2026-12-30');
  assert.equal(readCampDay('reply', '1 aug', now, '2027-08-10'), '2027-08-01');
  assert.equal(readCampDay('reply', '2 jan', now), '2027-01-02');
});
test('a last day before the first day is not read as next year, nor a late reply date as last year', () => {
  assert.equal(readCampDay('end', '19 jan', now, '2027-01-21'), '2027-01-19', 'not a camp of a year');
  assert.equal(readCampDay('reply', '26 jan', now, '2027-01-21'), '2027-01-26', 'not a year ago');
  assert.equal(readCampDay('end', '2 jan', now, '2026-12-28'), '2027-01-02');
});
test('both days of a camp can be typed together', () => {
  for (const [s, want] of [['10 to 19 jan', '2027-01-10 2027-01-19'], ['10-19 jan', '2027-01-10 2027-01-19'], ['28 dec to 6 jan', '2026-12-28 2027-01-06'], ['28 dec - 6 jan', '2026-12-28 2027-01-06'],
    ['10/1 to 19/1', '2027-01-10 2027-01-19'], ['8 to 17 aug', '2027-08-08 2027-08-17'], ['28 dec to 6 jan 2027', '2026-12-28 2027-01-06']]) assert.equal(readCampDays(s, now)?.join(' '), want, s);
  for (const s of ['19 to 10 jan', '10 to 19', '10 jan', 'x to y', '30 to 31 feb', '1 - 2 - 3 jan']) assert.equal(readCampDays(s, now), null, s);
});

const day = (n) => dates.addDays(dates.today(), n);
const camp = (over) => ({ name: 'Camp', type_id: 1, place: 'Trichy', start: day(10), end: day(19), reply_by: day(5), seats_sd: 2, seats_sw: 2, details: '', ...over });
const types = () => db.campTypes().map((t) => `${t.name}|${t.points}`);
test('a new camp type is typed in the camp form and stays in the list', async () => {
  const sir = await visitor('sir');
  assert.match(await sir.text('/ano/camps/new'), /<option value="new" >\+ Type a new name<\/option>/);
  const before = types();
  const res = await sir.post('/ano/camps/new', camp({ name: 'Attachment 2027', type_id: 'new', type_name: ' Army  attachment ', type_points: '12' }));
  assert.equal(res.status, 303);
  assert.deepEqual(types(), [...before, 'Army attachment|12']);
  const made = db.get("SELECT t.name, t.points FROM camps k JOIN camp_types t ON t.id = k.type_id WHERE k.name = 'Attachment 2027'");
  assert.deepEqual({ ...made }, { name: 'Army attachment', points: 12 });
  assert.match(await sir.text('/ano/camps/new'), /Army attachment \(12 points\)/);
  assert.match(await sir.text('/ano/settings'), /Army attachment/, 'and Settings can change it');
});
test('a camp of more than two months is a slip, also when it is added to one cadet', async () => {
  const sir = await visitor('sir');
  const long = await sir.post('/ano/camps/new', camp({ name: 'A year', end: day(374) }));
  assert.equal(long.status, 400);
  assert.match(await long.text(), /This camp would last 365 days\. Check the last day\./);
  assert.equal((await sir.post('/ano/camps/new', camp({ name: 'Two months', end: day(71) }))).status, 303);
  const c = cadet();
  const past = await sir.post(`/ano/cadets/${c.id}/camps`, { type_id: 1, name: 'Old', place: '', start: day(-400), end: day(-2) });
  assert.match(await past.text(), /would last 399 days/);
  assert.equal(db.all('SELECT 1 FROM camp_records').length, 0);
});
test('a name that is already there is not added twice, and a mistake adds nothing', async () => {
  const sir = await visitor('sir');
  const before = types();
  assert.equal((await sir.post('/ano/camps/new', camp({ name: 'Same Type', type_id: 'new', type_name: 'catc', type_points: '3' }))).status, 303);
  assert.equal(db.get("SELECT type_id t FROM camps WHERE name = 'Same Type'").t, 1);
  for (const bad of [{ type_name: '', type_points: 5 }, { type_name: 'No points', type_points: '' }, { type_name: 'Too many', type_points: 900 }, { type_name: 'Bad dates', type_points: 5, end: day(1) }, { type_name: 'No name', type_points: 5, name: '' }]) {
    assert.equal((await sir.post('/ano/camps/new', camp({ type_id: 'new', ...bad }))).status, 400, JSON.stringify(bad));
  }
  assert.equal((await sir.post('/ano/camps/new', camp({ type_id: '999' }))).status, 400);
  assert.deepEqual(types(), before);
});
