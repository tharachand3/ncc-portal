// Lives through a first day on an EMPTY portal with made-up cadets, to prove a new server before real records go in.
// Usage: node scripts/day-one.js <address> <auto|first|check|restore> <setup key>
// `auto` does the first day once, and after each restart checks that everything is still there.
// It stops by itself if the portal already has an ANO. Empty the data folder afterwards.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const [base, want, key] = process.argv.slice(2);
const STATE = path.join(process.env.RAILWAY_VOLUME_MOUNT_PATH || process.env.DATA_DIR || '.', 'day-one.json');
const phase = want === 'auto' ? (fs.existsSync(STATE) ? 'check' : 'first') : want;
const rand = () => 'Test-' + crypto.randomUUID().slice(0, 12);
const ist = (n = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(Date.now() + n * 864e5));
let n = 0; const ok = (name, cond) => { assert.ok(cond, name); n++; console.log(`ok ${name}`); };
class V {
  cookie = '';
  async go(url, o = {}) {
    const res = await fetch(base + url, { redirect: 'manual', ...o, headers: { cookie: this.cookie, origin: base, ...o.headers } });
    for (const c of res.headers.getSetCookie()) if (c.startsWith('ncc_session=')) { this.cookie = c.split(';')[0]; this.flags = c; }
    return res;
  }
  async text(url) { return (await this.go(url)).text(); }
  post(url, data = {}) {
    if (data instanceof FormData) return this.go(url, { method: 'POST', body: data });
    const b = new URLSearchParams(); for (const [k, x] of Object.entries(data)) for (const y of [x].flat()) b.append(k, y);
    return this.go(url, { method: 'POST', body: b });
  }
}
const login = async (u, p) => { const v = new V(); v.res = await v.post('/login', { username: u, password: p }); return v; };
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2000, 9)]);
const file = (o, name) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.append(k, v); f.append('files', new Blob([JPG]), name); return f; };

if (phase === 'first') {
  const s = { ano: 'testsir', pw: rand() };
  const anon = new V();
  ok('login page opens and says it is new', /No one has a login yet/.test(await anon.text('/login')));
  ok('pages need a login', (await anon.go('/ano')).headers.get('location') === '/login');
  ok('wrong setup key is refused', (await anon.post('/setup', { key: 'not-the-real-key', username: 'x12', next: s.pw, again: s.pw })).status === 401);
  const sir = new V();
  ok('ANO makes the first login', (await sir.post('/setup', { key, username: s.ano, next: s.pw, again: s.pw })).status === 303);
  if (process.env.HTTPS === '1' || base.startsWith('https')) ok('login cookie is https only', /Secure/i.test(sir.flags) && /HttpOnly/i.test(sir.flags));
  ok('setup is closed afterwards', (await anon.go('/setup')).status === 404);
  const pw2 = rand();
  ok('ANO changes the password', (await sir.post('/password', { current: s.pw, next: pw2, again: pw2 })).status === 303);
  s.pw = pw2;
  ok('and the username', (await sir.post('/ano/username', { username: 'testsir2', password: s.pw })).status === 303);
  ok('the old username stops working', (await login(s.ano, s.pw)).res.status === 401);
  s.ano = 'testsir2';
  ok('Home shows the start steps', /Start here/.test(await sir.text('/ano')));
  const batch = Number(ist().slice(0, 4)) - (Number(ist().slice(5, 7)) >= 6 ? 0 : 1);
  const names = { batch };
  for (let i = 0; i < 6; i++) { names[`name_SD${i}`] = `Madeup Boy ${'ABCDEF'[i]}`; names[`course_SD${i}`] = 'CSE'; names[`name_SW${i}`] = `Madeup Girl ${'ABCDEF'[i]}`; names[`course_SW${i}`] = 'ECE'; }
  ok('12 names added on the sheet', (await sir.post('/ano/cadets/sheet', names)).status === 303);
  const made = await sir.text((await sir.post('/ano/cadets/logins')).headers.get('location'));
  const rows = [...made.matchAll(/<tr><td>([^<]+)<\/td><td><small[^>]*>[^<]*<\/small>([^<]+)<\/td><td><small[^>]*>[^<]*<\/small><code>([^<]+)<\/code>/g)].map((m) => ({ name: m[1], login: m[2], pw: m[3] }));
  ok('12 temporary logins made', rows.length === 12 && rows.every((r) => /^NCC\d{4}-\d{3}$/.test(r.login)));
  const list = await sir.text('/ano/cadets');
  const id = (name) => Number(list.match(new RegExp(`/ano/cadets/(\\d+)">${name}<`))[1]);
  const a = rows.find((r) => r.name === 'Madeup Boy A'); a.id = id(a.name);
  const w = rows.find((r) => r.name === 'Madeup Girl A'); w.id = id(w.name);
  const cv = await login(a.login, a.pw);
  ok('cadet logs in with the temporary ID', cv.res.status === 303);
  ok('and must choose a password first', (await cv.go('/me')).headers.get('location') === '/password');
  s.cpw = rand();
  ok('cadet chooses a password', (await cv.post('/password', { current: a.pw, next: s.cpw, again: s.cpw })).status === 303);
  ok('cadet sees own Home only', (await cv.go('/me')).status === 200 && (await cv.go('/ano/cadets')).headers.get('location') === '/');
  // schedule: yesterday 4-6, today 2-6, next week 4-6, all planned in one go
  const [d1, d0, d7] = [ist(-1), ist(0), ist(7)];
  const plan = await sir.post('/ano/schedule', { kind: 'parade', title: 'Parade', days: [d1, d0, d7], selected_only: 0, division: '', venue: 'Main ground', [`start_${d1}`]: '16:00', [`end_${d1}`]: '18:00', [`start_${d0}`]: '14:00', [`end_${d0}`]: '18:00', [`start_${d7}`]: '16:00', [`end_${d7}`]: '18:00' });
  ok('parades planned', plan.status === 303);
  const month = (await sir.text(`/ano/schedule?month=${d1.slice(0, 7)}`)) + (await sir.text(`/ano/schedule?month=${d0.slice(0, 7)}`));
  const acts = [...new Set([...month.matchAll(/\/ano\/schedule\/(\d+)\/attendance/g)].map((m) => Number(m[1])))].sort((x, y) => x - y);
  ok('schedule lists them with attendance buttons', acts.length >= 2);
  const marks = (over = {}) => Object.fromEntries(rows.map((r) => [`c${id(r.name)}`, over[r.name] || 'P']));
  ok('attendance saved', (await sir.post(`/ano/schedule/${acts[0]}/attendance`, marks({ 'Madeup Girl A': 'A', 'Madeup Boy B': 'OD' }))).status === 303);
  ok('second attendance saved', (await sir.post(`/ano/schedule/${acts[1]}/attendance`, marks())).status === 303);
  ok('cadet sees the attendance', /2 of 2|3 of 3/.test(await cv.text('/me/attendance')));
  // own points for an event
  const set = await sir.text('/ano/settings');
  const fields = Object.fromEntries([...set.matchAll(/<input name="([^"]+)" value="([^"]*)"/g)].map((m) => [m[1], m[2]]).filter(([k]) => /^(parade|event|min|classes|camp_|kind_)/.test(k)));
  ok('named points added in Settings', (await sir.post('/ano/settings', { ...fields, year_start_month: 6, kind_name_new: 'Blood donation', kind_points_new: 3 })).status === 303);
  // camps
  const camp = await sir.post('/ano/camps/new', { type_id: 1, name: 'Test CATC', place: 'Testville', start: ist(10), end: ist(19), reply_by: ist(5), seats_sd: 2, seats_sw: 2, details: 'Made up' });
  const cid = camp.headers.get('location').split('/').pop();
  ok('camp opened', camp.status === 303);
  ok('cadet says willing', (await cv.post(`/me/camps/${cid}`, { answer: 'yes' })).status === 303);
  await sir.post(`/ano/camps/${cid}/mark`, { cadets: a.id, do: 'selected' });
  ok('ANO selects, cadet sees it', /You are selected/.test(await cv.text('/me/camps')));
  ok('past camp added with points', (await sir.post(`/ano/cadets/${a.id}/camps`, { name: 'Old CATC', type_id: 1, place: 'X', start: ist(-60), end: ist(-51) })).status === 303);
  const rec = (await cv.text('/me/camps')).match(/\/me\/camps\/(\d+)\/photos/)[1];
  ok('cadet adds a camp photo', (await cv.post(`/me/camps/${rec}/photos`, file({}, 'p.jpg'))).status === 303);
  // documents
  ok('ANO uploads a document', (await sir.post(`/ano/cadets/${a.id}/documents`, file({ title: 'Medical certificate' }, 'm.jpg'))).status === 303);
  s.doc = (await sir.text(`/ano/cadets/${a.id}`)).match(new RegExp(`/ano/cadets/${a.id}/documents/(\\d+)"`))[1];
  ok('document downloads unchanged', Buffer.from(await (await sir.go(`/ano/cadets/${a.id}/documents/${s.doc}`)).arrayBuffer()).equals(JPG));
  ok('cadet cannot open it', (await cv.go(`/ano/cadets/${a.id}/documents/${s.doc}`)).status === 302);
  // number arrives later
  s.reg = `TN${batch}SDIA9001`;
  const sheet = await sir.text(`/ano/cadets/sheet?batch=${batch}`);
  const all = Object.fromEntries([...sheet.matchAll(/name="((?:id|name|course|section|reg_no)_S[DW]\d+)" value="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  const k = Object.keys(all).find((x) => x.startsWith('name_') && all[x] === a.name).slice(5);
  ok('regimental number added', (await sir.post('/ano/cadets/sheet', { ...all, batch, [`reg_no_${k}`]: s.reg })).status === 303);
  ok('cadet logs in with the number', (await login(s.reg, s.cpw)).res.status === 303);
  ok('and still with the temporary ID', (await login(a.login, s.cpw)).res.status === 303);
  // ranks
  ok('points and ranks page', /Madeup Boy A/.test(await sir.text(`/ano/ranks?batch=${batch}`)));
  const picks = Object.fromEntries([...(await sir.text(`/ano/ranks?batch=${batch}`)).matchAll(/<select name="(r\d+)"/g)].map((m) => [m[1], '']));
  const issued = await sir.post('/ano/ranks', { ...picks, batch, as_of: ist(0), [`r${a.id}`]: 'LCPL' });
  ok('rank list issued', issued.status === 303);
  s.list = issued.headers.get('location');
  ok('rank sheet as Excel', (await sir.go(`/ano/ranks?batch=${batch}&format=xlsx`)).status === 200);
  ok('register as Excel', (await sir.go('/ano/register?format=xlsx')).status === 200);
  ok('announcement', (await sir.post('/ano/announcements/new', { title: 'Test notice', body: 'Made up', selected_only: 0, division: '' })).status === 303 && /Test notice/.test(await cv.text('/me')));
  // helper
  await sir.post('/ano/helpers', { cadet: a.id, tasks: 'attendance', days: 0 });
  ok('helper can take attendance', (await cv.go(`/ano/schedule/${acts[1]}/attendance`)).status === 200);
  await sir.post(`/ano/helpers/${a.id}/stop`);
  ok('and cannot after it is stopped', (await cv.go(`/ano/schedule/${acts[1]}/attendance`)).status === 302);
  for (const u of ['/ano', '/ano/schedule/plan', '/ano/register', '/ano/previous', '/ano/camps', '/ano/handover', '/ano/username', '/ano/backups', '/ano/cadets/import', '/ano/cadets/template.xlsx']) ok(`opens ${u}`, (await sir.go(u)).status === 200);
  const v = await login(s.ano, 'wrong-password'); ok('wrong password refused', v.res.status === 401);
  Object.assign(s, { a, batch, points: (await cv.text('/me/attendance')).match(/<dd>(\d+)<\/dd>/)[1] });
  fs.writeFileSync(STATE, JSON.stringify(s));
}
if (phase === 'check') {
  const s = JSON.parse(fs.readFileSync(STATE));
  const sir = await login(s.ano, s.pw); ok('ANO login still works', sir.res.status === 303);
  const list = await sir.text('/ano/cadets');
  ok('all 12 cadets are there', (list.match(/Madeup (Boy|Girl) [A-F]/g) || []).length === 12);
  const cv = await login(s.reg, s.cpw); ok('cadet login still works', cv.res.status === 303);
  ok('points are the same', (await cv.text('/me/attendance')).match(/<dd>(\d+)<\/dd>/)[1] === s.points);
  ok('document is the same', Buffer.from(await (await sir.go(`/ano/cadets/${s.a.id}/documents/${s.doc}`)).arrayBuffer()).equals(JPG));
  ok('rank list is the same', /Madeup Boy A/.test(await sir.text(s.list)));
  ok('camp and photo are there', /Test CATC/.test(await cv.text('/me/camps')) && /\/me\/photos\/\d+/.test(await cv.text('/me/camps')));
}
if (phase === 'restore') { // make a copy, spoil something, go back to the copy
  const s = JSON.parse(fs.readFileSync(STATE));
  const sir = await login(s.ano, s.pw);
  await sir.post('/ano/backups');
  const id = (await sir.text('/ano/backups')).match(/\/ano\/backups\/([^/"]+-asked)\/restore/)[1];
  await sir.post(`/ano/cadets/${s.a.id}/documents/${s.doc}/delete`);
  await sir.post(`/ano/cadets/${s.a.id}/end`, { why: 'left', on: ist(0) });
  ok('a mistake is made: cadet moved out, document deleted', !/Madeup Boy A/.test(await sir.text('/ano/cadets')) && (await sir.go(`/ano/cadets/${s.a.id}/documents/${s.doc}`)).status === 404);
  ok('going back starts', (await sir.post(`/ano/backups/${id}/restore`, { password: s.pw })).status === 200);
  const t = Date.now();
  await new Promise((r) => setTimeout(r, 3000));
  for (;;) { try { if ((await fetch(base + '/health')).status === 200) break; } catch { /* starting */ } if (Date.now() - t > 150000) throw new Error('did not come back'); await new Promise((r) => setTimeout(r, 2000)); }
  console.log(`back after ${Math.round((Date.now() - t) / 1000)} s`);
}
console.log(`${phase}: ${n} checks passed`);
