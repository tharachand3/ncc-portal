// Steps that no other test takes: taking things back, files that are too much, and the last resort when even the page for faults breaks.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { db, dates, rules, cadet, visitor, stop, PW } from './helper.js';
import { FILES_DIR, SUPPORT } from '../src/config.js';
import { sniff, docAllowed, cleanName } from '../src/files.js';
import { lookAhead } from '../src/forecast.js';

after(stop);
const now = dates.today();
const day = (n) => dates.addDays(now, n);
const sir = await visitor('sir');
const camp = (start, end) => Number(db.run("INSERT INTO camps (type_id, name, start, end, reply_by) VALUES (1,'CATC',?,?,?)", day(start), day(end), day(start - 1)).lastInsertRowid);
const upload = (files, field = 'files') => { const f = new FormData(); f.set('title', 'Papers'); for (const [name, body] of files) f.append(field, new Blob([body]), name); return f; };
const PDF = '%PDF-1.4 made up';

test('a camp is removed from a record together with its photos', async () => {
  const c = cadet();
  const rec = Number(db.run("INSERT INTO camp_records (cadet_id, type_id, name, start, end) VALUES (?,1,'Old camp','2026-01-01','2026-01-10')", c.id).lastInsertRowid);
  fs.writeFileSync(path.join(FILES_DIR, 'a-photo'), 'x');
  db.run("INSERT INTO photos (record_id, stored, mime) VALUES (?,'a-photo','image/jpeg')", rec);
  const other = cadet();
  assert.equal((await sir.post(`/ano/cadets/${other.id}/camps/${rec}/delete`)).status, 404, 'not through another cadet’s page');
  assert.match(await sir.next(await sir.post(`/ano/cadets/${c.id}/camps/${rec}/delete`)), /Camp removed\./);
  assert.ok(!fs.existsSync(path.join(FILES_DIR, 'a-photo')));
  assert.equal((await sir.post(`/ano/cadets/${c.id}/camps/${rec}/delete`)).status, 404, 'pressed on another phone too');
});
test('achievements and extra details are taken back, only on their own cadet', async () => {
  const [c, other] = [cadet(), cadet()];
  const award = Number(db.run("INSERT INTO achievements (cadet_id, title) VALUES (?,'Best cadet')", c.id).lastInsertRowid);
  const extra = Number(db.run("INSERT INTO cadet_extras (cadet_id, label, value) VALUES (?,'Size','M')", c.id).lastInsertRowid);
  for (const [kind, id] of [['achievements', award], ['extras', extra]]) {
    await sir.post(`/ano/cadets/${other.id}/${kind}/${id}/delete`);
    const count = () => db.get(`SELECT COUNT(*) n FROM ${kind === 'extras' ? 'cadet_extras' : kind} WHERE id = ?`, id).n;
    assert.equal(count(), 1);
    assert.match(await sir.next(await sir.post(`/ano/cadets/${c.id}/${kind}/${id}/delete`)), /removed\./);
    assert.equal(count(), 0);
  }
});
test('a new password from the ANO ends the old one everywhere, and a cadet without a login gets one', async () => {
  const c = cadet();
  const own = await visitor(c.reg_no);
  assert.equal((await own.get('/me')).status, 200);
  const sheet = await sir.next(await sir.post(`/ano/cadets/${c.id}/password`));
  const password = sheet.match(/<code>([^<]+)<\/code>/)[1];
  assert.equal((await own.get('/me')).status, 302, 'the phone that was logged in is out');
  assert.equal((await visitor(c.reg_no, PW)).login.status, 401);
  assert.equal((await visitor(c.reg_no, password)).login.status, 303);
  const late = Number(db.run("INSERT INTO cadets (temp_id, name, division, batch) VALUES ('NCC2024-999','Late Cadet','SD',2024)").lastInsertRowid);
  const first = await sir.next(await sir.post(`/ano/cadets/${late}/password`));
  assert.match(first, /NCC2024-999/);
  assert.equal((await visitor('NCC2024-999', first.match(/<code>([^<]+)<\/code>/)[1])).login.status, 303);
});
test('a camp is closed only after it ended, with someone ticked, and only once', async () => {
  const c = cadet({ batch: rules.joiningBatch() }); // in training whatever the year
  const ahead = camp(3, 9);
  assert.match(await (await sir.get(`/ano/camps/${ahead}/complete`)).text(), /once the camp has ended/);
  const over = camp(-9, -2);
  assert.match(await sir.text(`/ano/camps/${over}/complete`), /Who attended CATC\?/);
  assert.match(await (await sir.post(`/ano/camps/${over}/complete`)).text(), /If no one went, cancel the camp instead/);
  assert.match(await sir.next(await sir.post(`/ano/camps/${over}/complete`, { cadets: c.id })), /Camp closed\. 1 cadet now has it/);
  assert.match(await (await sir.post(`/ano/camps/${over}/complete`, { cadets: c.id })).text(), /This camp is closed/);
  assert.equal(db.all('SELECT 1 FROM camp_records WHERE camp_id = ?', over).length, 1);
});
test('a cancelled camp takes no more answers, and cannot be cancelled or changed again', async () => {
  const c = cadet();
  const own = await visitor(c.reg_no);
  const id = camp(5, 9);
  assert.match(await sir.next(await sir.post(`/ano/camps/${id}/cancel`)), /CATC is cancelled\./);
  assert.ok((await own.post(`/me/camps/${id}`, { answer: 'yes' })).status >= 400);
  for (const url of [`/ano/camps/${id}/cancel`, `/ano/camps/${id}/mark`, `/ano/camps/${id}/edit`]) assert.match(await (await sir.post(url, { cadets: c.id, do: 'selected' })).text(), /This camp is closed/, url);
  assert.equal(db.all('SELECT 1 FROM camp_replies WHERE camp_id = ?', id).length, 0);
});
test('work given to a helper is stopped at once', async () => {
  const c = cadet();
  const own = await visitor(c.reg_no);
  db.run('INSERT INTO helpers VALUES (?,?,?)', c.id, 'names', now);
  assert.equal((await own.get('/ano/cadets/sheet')).status, 200);
  assert.match(await sir.next(await sir.post(`/ano/helpers/${c.id}/stop`)), /They can no longer add or change anything/);
  assert.equal((await own.get('/ano/cadets/sheet')).status, 302);
});
test('announcements are listed, pinned first, and deleted', async () => {
  assert.match(await sir.text('/ano/announcements'), /No announcements yet/);
  const add = (title, pinned) => Number(db.run('INSERT INTO announcements (title, body, pinned, created_at) VALUES (?,?,?,?)', title, 'x', pinned, now).lastInsertRowid);
  const [top, plain] = [add('On top', 1), add('Newer', 0)];
  const page = await sir.text('/ano/announcements');
  assert.ok(page.indexOf('On top') < page.indexOf('Newer'));
  await sir.post(`/ano/announcements/${plain}/delete`);
  await sir.post(`/ano/announcements/${top}/delete`);
  assert.match(await sir.text('/ano/announcements'), /No announcements yet/);
});
test('a parade with attendance cannot be deleted, one without can', async () => {
  const add = (marked) => Number(db.run("INSERT INTO activities (kind, title, date, start, end, units, marked_at) VALUES ('parade','Parade',?,'16:00','18:00',1,?)", now, marked).lastInsertRowid);
  const [kept, free] = [add(now), add(null)];
  assert.match(await (await sir.post(`/ano/schedule/${kept}/delete`)).text(), /Cancel it instead, so the record is kept/);
  assert.match(await sir.next(await sir.post(`/ano/schedule/${free}/delete`)), /Parade deleted\./);
  assert.ok(db.get('SELECT 1 FROM activities WHERE id = ?', kept));
  db.run('DELETE FROM activities');
});

test('files: too large, too many, too much text, and a name that lies', async () => {
  const c = cadet();
  const url = `/ano/cadets/${c.id}/documents`;
  const says = async (res, status, text) => { assert.equal(res.status, status); const page = await res.text(); assert.match(page, text); assert.doesNotMatch(page, /Something went wrong/); };
  await says(await sir.post(url, upload([['big.pdf', `${PDF}${'x'.repeat(11 * 1024 * 1024)}`]])), 400, /That file is too large/);
  await says(await sir.post(url, upload(Array.from({ length: 6 }, (_, i) => [`${i}.pdf`, PDF]))), 400, /Too many files at once/);
  await says(await sir.post(url, upload([['photo.pdf', 'GIF89a not a pdf']])), 400, /photo\.pdf is not a PDF/);
  await says(await sir.post(url, upload([])), 400, /Choose at least one file/);
  await says(await sir.post('/ano/announcements/new', { title: 'Long', body: 'x'.repeat(1100 * 1024) }), 413, /too much for one save/);
  assert.equal(db.all('SELECT 1 FROM documents').length, 0);
  assert.match(await sir.next(await sir.post(url, upload([['one.PDF', PDF]]))), /Papers uploaded\./);
});
test('a file is known by what is in it', () => {
  const b = (...x) => Buffer.concat([Buffer.from(x), Buffer.alloc(12)]);
  assert.equal(sniff(b(0xff, 0xd8, 0xff)), 'image/jpeg');
  assert.equal(sniff(b(137, 80, 78, 71, 13, 10, 26, 10)), 'image/png');
  assert.equal(sniff(Buffer.from('RIFFxxxxWEBPxxxx')), 'image/webp');
  assert.equal(sniff(b(0x50, 0x4b, 3)), 'office');
  assert.equal(sniff(Buffer.from('<svg onload=alert(1)>')), null);
  assert.equal(sniff(Buffer.from('%PDF')), null, 'too short to be anything');
  assert.ok(docAllowed({ originalname: 'A.DOCX', buffer: b(0x50, 0x4b, 3) }));
  assert.ok(!docAllowed({ originalname: 'page.html', buffer: Buffer.from('%PDF-1.4 xxxxxxxx') }));
  assert.ok(!docAllowed({ originalname: 'no-ending', buffer: Buffer.from('%PDF-1.4 xxxxxxxx') }));
});
test('a file name is made harmless and stays readable', () => {
  assert.equal(cleanName('../../etc/passwd'), '_.._etc_passwd');
  assert.equal(cleanName('தமிழ் படம் (1).jpg'), 'தமிழ் படம் (1).jpg');
  assert.equal(cleanName('a"b\r\nc.pdf'), 'a_b__c.pdf');
  assert.equal(cleanName('...'), 'file');
  assert.equal(cleanName(`${'x'.repeat(300)}.pdf`).length, 120);
});

test('attendance ahead: who is safe, who has to come to all, and who cannot reach it', () => {
  db.run('DELETE FROM activities');
  const batch = 2024;
  const [good, bad] = [cadet({ batch }), cadet({ batch })];
  const parade = (n, marked) => Number(db.run("INSERT INTO activities (kind, title, date, start, end, units, marked_at) VALUES ('parade','Parade',?,'16:00','18:00',1,?)", day(n), marked).lastInsertRowid);
  for (const n of [-20, -15, -10, -5]) { const id = parade(n, now); db.run("INSERT INTO attendance VALUES (?,?,'P')", id, good.id); db.run("INSERT INTO attendance VALUES (?,?,'A')", id, bad.id); }
  const of = (c) => lookAhead({ to: day(60), batch, division: '', extra: 0 }).find((x) => x.id === c.id);
  assert.equal(of(good).coming, 0, 'nothing is planned');
  for (const n of [5, 10]) parade(n, null);
  assert.equal(of(good).must, 1, '4 of 6 is below 75%, 5 of 6 is not');
  assert.equal(of(good).spare, 1);
  assert.equal(of(bad).must, null, 'both parades are not enough');
  assert.equal(of(bad).more, 10, '12 of 16 is 75%');
});
test('the page with attendance ahead says it in words', async () => {
  const page = await sir.text('/ano/register/ahead?batch=2024');
  assert.match(page, /Must attend 1 of 2/);
  assert.match(page, /Needs 10 more parades/);
  for (const q of ['batch=1999', 'to=2020-01-01', 'to=9999-01-01', 'extra=-4', 'extra=100000', 'extra=abc', 'division=XX']) assert.equal((await sir.get(`/ano/register/ahead?${q}`)).status, 200, q);
});

test('when even the page for faults breaks, there is still a line with a code', async (t) => {
  const said = [];
  t.mock.method(console, 'error', (x) => said.push(JSON.parse(x)));
  const real = Object.getOwnPropertyDescriptor(SUPPORT, 'phone');
  Object.defineProperty(SUPPORT, 'phone', { configurable: true, get() { throw new TypeError('the page for faults is broken too'); } });
  db.run('ALTER TABLE announcements RENAME TO gone');
  let res;
  try { res = await sir.get('/ano/announcements'); } finally { db.run('ALTER TABLE gone RENAME TO announcements'); Object.defineProperty(SUPPORT, 'phone', real); }
  assert.equal(res.status, 500);
  assert.match(res.headers.get('content-type'), /text\/plain/);
  const text = await res.text();
  assert.match(text, /The portal is not working just now/);
  assert.equal(said.length, 2);
  assert.ok(text.includes(said[0].ref));
  assert.equal(said[1].page, 'the page for faults');
  assert.equal((await sir.get('/ano/announcements')).status, 200, 'and the next page works again');
});
