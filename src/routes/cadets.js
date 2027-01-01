import { Router } from 'express';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import fs from 'node:fs/promises';
import path from 'node:path';
import { all, get, run, tx, campChoices, pointKinds, settings } from '../db.js';
import { html } from '../html.js';
import { page, field, input, select, tag, empty, ribbons, figures, plural, Oops } from '../layout.js';
import { str, need, int, date, oneOf } from '../forms.js';
import { pointsFor, pointsOf, batches, joiningBatch, RANKS, num, newTempId } from '../rules.js';
import { today, addDays, fDate, fDay, fSpan, fRange, daysInclusive } from '../dates.js';
import { hashPassword, tempPassword, setPassword } from '../auth.js';
import { uploadDocs, uploadSheet, docAllowed, store, removeFiles, openFile, cleanName, sniff } from '../files.js';
import { CERTS, CERT_CHOICES, OUTCOMES, readCert, endTraining, bringBack, achievements, extrasOf, addExtra, CAMPS } from '../past.js';
import { sendBook, readRows } from '../excel.js';
import { once, opened, savedOnce, showOnce, untouched } from '../saves.js';

const r = Router();
export default r;

const TEXT = [['roll_no', 'College roll number'], ['course', 'Department'], ['section', 'Class'], ['phone', 'Phone'], ['email', 'Email'], ['blood_group', 'Blood group'],
  ['guardian_name', 'Parent or guardian'], ['guardian_phone', 'Guardian phone']];
const COLS = ['reg_no', 'name', 'division', 'batch', 'rank', 'dob', ...TEXT.map((t) => t[0]), 'address', 'notes'];
export const records = (id) => all(`SELECT r.*, t.name type_name, t.points FROM camp_records r JOIN camp_types t ON t.id = r.type_id
  WHERE r.cadet_id = ? ORDER BY r.start`, id);

/** A regimental number, or null when it has not been issued yet. */
export function readNumber(v, division) {
  const reg = str(v, 40).toUpperCase().replace(/\s+/g, '');
  if (!reg) return null;
  if (!/^[A-Z0-9/-]{6,30}$/.test(reg) || /^NCC\d{4}-/.test(reg)) throw new Oops(`${reg} does not look like a regimental number.`);
  const of = reg.match(/^[A-Z]{2}\d{4}(SD|SW)/);
  if (division && of && of[1] !== division) throw new Oops(`${reg} is an ${of[1]} number, but this cadet is in ${division}.`);
  return reg;
}
function readCadet(b) {
  const guess = (readNumber(b.reg_no) || '').match(/^[A-Z]{2}(\d{4})(SD|SW)/) || [];
  const dob = str(b.dob) ? date(str(b.dob), 'Date of birth') : null;
  if (dob && dob > addDays(today(), -12 * 365)) throw new Oops('Date of birth: check the year. This would be a child.');
  const batch = int(str(b.batch) || guess[1] || '', 'The batch year', 2000, 2100);
  if (batch > joiningBatch() + 1) throw new Oops(`Batch ${batch} has not begun yet. Check the batch year.`);
  const division = oneOf(str(b.division).toUpperCase() || guess[2] || '', ['SD', 'SW'], 'division (SD or SW)');
  return {
    reg_no: readNumber(b.reg_no, division), name: need(b.name, 'The name', 100), division,
    batch,
    rank: oneOf((str(b.rank) || 'CDT').toUpperCase().replace(/\.$/, ''), RANKS, `rank (${RANKS.join(', ')})`),
    dob,
    ...Object.fromEntries(TEXT.map(([k]) => [k, str(b[k], 120)])),
    address: str(b.address, 500), notes: str(b.notes, 2000),
  };
}
/** Stop two people from having the same number. */
export function freeNumber(reg, id = 0) {
  if (get('SELECT 1 FROM cadets WHERE reg_no = ? AND id <> ?', reg, id) || get('SELECT 1 FROM users WHERE username = ? AND cadet_id IS NOT ?', reg, id)) {
    throw new Oops(`${reg} already belongs to another cadet.`);
  }
}
/** The same name twice in a batch is almost always the same person entered again. Two different numbers show that they are two. */
export function newName(c) {
  if (get(`SELECT 1 FROM cadets WHERE batch = ? AND division = ? AND active = 1 AND lower(name) = lower(?) AND lower(COALESCE(course, '')) = lower(?) AND (? IS NULL OR reg_no IS NULL)`, c.batch, c.division, c.name, c.course || '', c.reg_no ?? null)) {
    throw new Oops(`${c.name} is already in batch ${c.batch}. If this is another person, add an initial or the department.`);
  }
}
/** Save the number and make it the login. The temporary ID keeps working too. */
export function setNumber(id, reg) {
  if (reg) freeNumber(reg, id);
  run('UPDATE cadets SET reg_no = ? WHERE id = ?', reg, id);
  run('UPDATE users SET username = COALESCE(?, (SELECT temp_id FROM cadets WHERE id = ?)) WHERE cadet_id = ?', reg, id, id);
}
function insertCadet(c, hash) {
  c.temp_id = newTempId(c.batch);
  c.login = c.reg_no || c.temp_id;
  if (c.reg_no) freeNumber(c.reg_no);
  const id = run(`INSERT INTO cadets (temp_id, ${COLS.join(',')}) VALUES (?,${COLS.map(() => '?').join(',')})`, c.temp_id, ...COLS.map((k) => c[k])).lastInsertRowid;
  if (hash) run("INSERT INTO users (username, password_hash, role, cadet_id) VALUES (?,?,'cadet',?)", c.login, hash, id);
  return id;
}
/** Achievements are written one after another with a semicolon between them. */
const splitAwards = (v) => str(v, 1000).split(/[;\n]/).map((x) => x.trim().slice(0, 150)).filter(Boolean);
/** Save cadets who passed out before the portal. Returns what is wrong; then nothing is saved. */
export function addOldCadets(list, on) {
  const errors = [];
  const STOP = Symbol('stop');
  try {
    tx(() => {
      for (const c of list) {
        try {
          if (get('SELECT 1 FROM cadets WHERE batch = ? AND division = ? AND lower(name) = lower(?) AND (? IS NULL OR reg_no IS NULL)', c.batch, c.division, c.name, c.reg_no)) throw new Oops(`${c.name} is already in batch ${c.batch}. If this is another person, add an initial.`);
          const row = Object.fromEntries(COLS.map((k) => [k, c[k] ?? null]));
          const id = insertCadet(row, null);
          for (const a of splitAwards(c.awards)) run('INSERT INTO achievements (cadet_id, title) VALUES (?,?)', id, a);
          for (const [label, value] of c.extras || []) addExtra(id, /^camps?$/i.test(label) ? CAMPS : label, value);
          (c.earlier || []).forEach(([p, e], i) => { if (p || e) run('INSERT INTO earlier_totals VALUES (?,?,?,?)', id, i + 1, p, e); });
          endTraining(id, { why: 'completed', on, certificate: c.certificate });
        } catch (e) {
          if (!(e instanceof Oops)) throw e;
          errors.push({ key: c.key, text: `${c.where}${e.message}` });
        }
      }
      if (errors.length) throw STOP;
    });
  } catch (e) { if (e !== STOP) throw e; }
  return errors;
}
export const loginSheet = (req, res, rows) => showOnce(req, res, page(req, {
  title: rows.length === 1 ? 'New login' : `${rows.length} new logins`,
  actions: html`<button type="button" class="btn primary js" data-print>Print</button>`,
  body: html`<p class="error">Print or copy this now. The passwords are not shown again. Each cadet chooses their own at first login.</p>
  <p>Cadets log in at <strong>${req.headers.host}</strong> with the username and temporary password below.</p>
  <table class="stackable logins"><thead><tr><th>Name</th><th>Username</th><th>Temporary password</th></tr></thead>
  <tbody>${rows.map((x) => html`<tr><td>${x.name}</td><td><small class="small-only">Username</small>${x.login}</td><td><small class="small-only">Temporary password</small><code>${x.password}</code></td></tr>`)}</tbody></table>
  <p class="no-print"><a class="btn" href="/ano/cadets">Go to cadets</a></p>`,
}));

const find = (req) => {
  const c = pointsOf(Number(req.params.id));
  if (!c) throw new Oops('That cadet was not found.', 404);
  return c;
};

r.get('/', (req, res) => {
  const { show = '', division = '' } = req.query;
  const batch = Number(req.query.batch) || '';
  const min = settings().min_attendance;
  const noLogin = get('SELECT COUNT(*) n FROM cadets c WHERE active = 1 AND NOT EXISTS (SELECT 1 FROM users u WHERE u.cadet_id = c.id)').n;
  const list = pointsFor({ batch: batch || undefined }).filter((c) => c.active
    && (!['SD', 'SW'].includes(division) || c.division === division)
    && (show !== 'awaited' || !c.reg_no) && (show !== 'need' || c.noCamp) && (show !== 'low' || (c.percent !== null && c.percent < min)));
  res.send(page(req, {
    title: 'Cadets',
    actions: html`<a class="btn primary" href="/ano/cadets/sheet">Add or edit names</a><a class="btn" href="/ano/cadets/new">Add one with full details</a>`,
    body: html`<form class="row filters" data-autosubmit>${select('batch', [['', 'All batches'], ...batches().map((b) => [b, `Batch ${b}`])], batch, 'aria-label="Batch"')}
    ${select('division', [['', 'SD and SW'], 'SD', 'SW'], division, 'aria-label="Division"')}
    ${select('show', [['', 'All current cadets'], ['need', 'No camp yet'], ['low', `Attendance below ${min}%`], ['awaited', 'Number awaited']], show, 'aria-label="Show"')}
    <button class="btn nojs">Show</button><input type="search" data-tablefilter="#cadets" placeholder="Find by name or number" aria-label="Find by name or number"></form>
    ${noLogin > 0 && html`<form method="post" action="/ano/cadets/logins" class="tip" data-confirm="${noLogin === 1 ? 'Make a login for 1 cadet' : `Make logins for ${noLogin} cadets`}? You get one page to print with ${noLogin === 1 ? 'the temporary password' : 'their temporary passwords'}.">${once()}<span>${noLogin === 1 ? '1 cadet has' : `${noLogin} cadets have`} no login yet.</span><button class="btn small">${noLogin === 1 ? 'Make the login' : 'Make their logins'}</button></form>`}
    ${list.length ? html`<div class="scroll"><table id="cadets"><thead><tr><th class="name">Name</th><th>Regimental number</th><th>Batch</th><th>Rank</th><th class="n">Attendance</th><th class="n">Points</th><th>Camps</th></tr></thead>
    ${[['SD', 'Senior Division'], ['SW', 'Senior Wing']].map(([d, t]) => { const g = list.filter((c) => c.division === d); return g.length > 0 && html`<tbody><tr class="group"><th colspan="7">${t} (${d}), ${g.length}</th></tr>${g.map((c) => html`<tr><td class="name"><a href="/ano/cadets/${c.id}">${c.name}</a></td><td>${c.reg_no || html`<span class="muted">Awaited</span>`}</td><td>${c.batch}</td><td>${c.rank}</td>
    <td class="n ${c.percent !== null && c.percent < min ? 'low' : ''}">${c.percent === null ? '' : `${c.percent}%`}</td><td class="n">${c.total}</td><td>${c.noCamp ? tag('No camp yet', 'warn') : c.campCount}</td></tr>`)}</tbody>`; })}</table></div>
    <p class="muted">${plural(list.length, 'cadet')} in total. Those who passed out or left are in <a href="/ano/previous">Previous cadets</a>.</p>` : empty('No cadets match. Change the filters, or add cadets.')}`,
  }));
});

const boxes = (c) => Object.fromEntries(COLS.map((k) => [k, c[k]]));
const cadetForm = (c, button, back) => html`<form method="post" class="stack">${c.id ? opened(boxes(c)) : once()}
  <div class="row">${field('Name', input('name', c.name, 'required maxlength="100"'))}${field('Regimental number', input('reg_no', c.reg_no, 'maxlength="30"'), 'Leave empty until it is issued.')}</div>
  <div class="row">${field('Division', select('division', ['SD', 'SW'], c.division))}${field('Batch year', input('batch', c.batch || today().slice(0, 4), 'type="number" min="2000" max="2100" required'))}
  ${field('Rank', select('rank', RANKS, c.rank || 'CDT'))}${field('Date of birth', input('dob', c.dob, 'type="date"'))}</div>
  <div class="row">${TEXT.map(([k, t]) => field(t, input(k, c[k], 'maxlength="120"')))}</div>
  ${field('Address', html`<textarea name="address" rows="2" maxlength="500">${c.address}</textarea>`)}
  ${field('Private notes', html`<textarea name="notes" rows="2" maxlength="2000">${c.notes}</textarea>`, 'Only the ANO sees these.')}
  <div class="actions"><button class="btn primary">${button}</button><a class="btn" href="${back}">Discard</a></div></form>`;

r.post('/logins', async (req, res) => {
  const list = all('SELECT id, name, COALESCE(reg_no, temp_id) login FROM cadets c WHERE active = 1 AND NOT EXISTS (SELECT 1 FROM users u WHERE u.cadet_id = c.id) ORDER BY division, batch DESC, name LIMIT 200');
  if (!list.length) return res.done('/ano/cadets', 'Every cadet already has a login.');
  await Promise.all(list.map(async (c) => { c.password = tempPassword(); c.hash = await hashPassword(c.password); }));
  // Making the passwords takes a few seconds. By then a cadet may have a new number, or already a login.
  const made = tx(() => list.filter((c) => {
    const now = get('SELECT COALESCE(reg_no, temp_id) login FROM cadets c WHERE id = ? AND active = 1 AND NOT EXISTS (SELECT 1 FROM users u WHERE u.cadet_id = c.id)', c.id);
    if (now) run("INSERT INTO users (username, password_hash, role, cadet_id) VALUES (?,?,'cadet',?)", c.login = now.login, c.hash, c.id);
    return now;
  }));
  loginSheet(req, res, made);
});
r.get('/new', (req, res) => res.send(page(req, { title: 'Add cadet', body: cadetForm({}, 'Add cadet', '/ano/cadets') })));
r.post('/new', async (req, res) => {
  const c = readCadet(req.body);
  newName(c);
  const password = tempPassword();
  const hash = await hashPassword(password);
  tx(() => insertCadet(c, hash));
  loginSheet(req, res, [{ ...c, password }]);
});

// Excel headings, in template order. The year columns bring in totals from paper records.
const SHEET = [['reg_no', 'Regimental Number', ['Regimental No', 'Reg No', 'Reg Number']], ['name', 'Cadet Name', ['Name', 'Name of the cadet']], ['division', 'Division'], ['batch', 'Batch'], ['rank', 'Rank'],
  ['dob', 'Date of birth'], ...TEXT, ['address', 'Address'], ['certificate', 'Certificate'], ['achievements', 'Achievements'],
  ...[1, 2, 3].flatMap((y) => [[`e${y}`, `Events year ${y}`], [`p${y}`, `Parades year ${y}`]])];
// For old batches: what is a must comes first and is dark, the rest is optional.
const OLD = ['name', 'division', 'batch', 'reg_no', 'rank', 'certificate', 'achievements', 'course', 'phone', 'email'].map((k) => SHEET.find((x) => x[0] === k));
r.get('/template-old.xlsx', async (_req, res) => {
  const book = new ExcelJS.Workbook();
  const ws = book.addWorksheet('Old batches', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = [...OLD.map(([key, header]) => ({ key, header, width: 22, style: { numFmt: '@' } })), { key: 'camps', header: CAMPS, width: 26, style: { numFmt: '@' } }];
  ws.getRow(1).eachCell((c, n) => {
    c.font = { bold: true, color: { argb: n <= 3 ? 'FFFFFFFF' : 'FF1C2A22' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: n <= 3 ? 'FF1F3329' : 'FFE6EAE4' } };
  });
  await sendBook(res, book, 'ncc-old-batches.xlsx');
});
r.get('/template.xlsx', async (_req, res) => {
  const book = new ExcelJS.Workbook();
  const ws = book.addWorksheet('Cadets');
  ws.columns = SHEET.map(([key, header]) => ({ key, header, width: 20, style: { numFmt: '@' } }));
  ws.getRow(1).font = { bold: true };
  await sendBook(res, book, 'ncc-cadets-template.xlsx');
});
r.get('/import', (req, res) => { const past = req.query.past === '1'; res.send(page(req, {
  title: past ? 'Add old batches' : 'Import cadets from Excel', at: past ? '/ano/previous' : undefined,
  body: html`${past ? html`<p class="lead">Bring in cadets who passed out before this portal was used. They go straight to Previous cadets and get no login.</p>` : html`<p class="lead">Use this if you already have an Excel file. To type or paste names, the <a href="/ano/cadets/sheet">names sheet</a> is quicker.</p>`}
  ${past ? html`<p><a class="btn" href="/ano/cadets/template-old.xlsx">Download a simple template</a> <a class="btn" href="/ano/previous/add">Type the names instead</a></p>
  <dl class="needs"><div><dt>Must</dt><dd>Name, Division (SD or SW) and Batch. The batch can also be filled in below for the whole file.</dd></div>
  <div><dt>Optional</dt><dd>Regimental number, rank, certificate, achievements, department, phone and email. Leave empty, or delete the column, if you do not have it.</dd></div>
  <div><dt>Extra</dt><dd>Add any column with your own heading, such as Job or Blood donor. It is kept on each cadet's page under that heading.</dd></div></dl>` : html`<p><a class="btn" href="/ano/cadets/template.xlsx">Download the template</a></p>
  <ul><li>Only the name is always required. Division and batch are read from numbers like TN2024SDIA0001. If a cadet has no number yet, fill in division and batch.</li>
  <li>Use the last six columns to bring in parade and event totals from paper records.</li>
  <li>Certificate can be written like C grade A, B or None. Separate several achievements with a semicolon (;).</li>
  <li>If any row has a problem, nothing is imported and you see what to fix.</li>
  <li>A column with any other heading is kept on the cadet's page as an extra detail.</li></ul>`}
  <form method="post" enctype="multipart/form-data" class="stack narrow">${once()}${field('Excel file (.xlsx)', html`<input type="file" name="file" accept=".xlsx" required>`)}
  ${past && html`<input type="hidden" name="past" value="1">${field('Certificate for everyone', select('all', CERT_CHOICES, 'C certificate'), 'Used where the file has no certificate for a cadet.')}${field('Batch year (optional)', input('batch', '', 'type="number" min="2000" max="2100"'), 'Used where the file has no batch.')}${field('Completed on (optional)', input('on', '', `type="date" max="${today()}"`), 'Leave empty if you are not sure, or if the file has several batches.')}`}
  <button class="btn primary">${past ? 'Add to Previous cadets' : 'Import cadets'}</button></form>`,
})); });
r.post('/import', uploadSheet, savedOnce, async (req, res) => {
  if (!req.file || sniff(req.file.buffer) !== 'office') throw new Oops('Choose an Excel file ending in .xlsx.');
  const rows = await readRows(req.file.buffer, SHEET);
  if (!rows.length) throw new Oops('No cadets were found. Keep the heading row from the template and add cadets below it.');
  if (rows.length > 500) throw new Oops('Import at most 500 cadets at a time.');
  const past = req.body.past === '1';
  const on = past && str(req.body.on) ? date(req.body.on, 'The date they completed') : null;
  const all = past ? oneOf(req.body.all || '', ['', ...CERTS], 'certificate') : '';
  const problems = [];
  const seen = new Set();
  const good = [];
  for (const { row, data, extras } of rows) {
    try {
      if (past && !data.batch) data.batch = str(req.body.batch);
      const c = readCadet(data);
      if (c.reg_no && seen.has(c.reg_no)) throw new Oops(`${c.reg_no} appears twice in the file.`);
      if (c.reg_no) freeNumber(c.reg_no);
      seen.add(c.reg_no);
      const who = [c.name, c.division, c.batch, c.course].join('|').toLowerCase();
      if (!past && !c.reg_no && seen.has(who)) throw new Oops(`${c.name} appears twice in the file. If this is another person, add an initial or the department.`);
      seen.add(who);
      if (!past) newName(c);
      c.earlier = [1, 2, 3].map((y) => ['p', 'e'].map((k) => (str(data[k + y]) ? int(data[k + y], 'Each total', 0, 500) : 0)));
      c.certificate = readCert(data.certificate) || all || null;
      Object.assign(c, { awards: str(data.achievements, 1000), extras, where: `Row ${row}: ` });
      good.push(c);
    } catch (e) {
      if (!(e instanceof Oops)) throw e;
      problems.push(`Row ${row}: ${e.message}`);
    }
  }
  if (past && !problems.length) problems.push(...addOldCadets(good, on).map((e) => e.text));
  if (problems.length) {
    return res.status(400).send(page(req, {
      title: 'Nothing was imported',
      body: html`<p class="lead">Fix these in Excel, then upload the file again.</p><ul>${problems.slice(0, 50).map((p) => html`<li>${p}</li>`)}</ul><p><a class="btn primary" href="/ano/cadets/import${past ? '?past=1' : ''}">Upload again</a></p>`,
    }));
  }
  if (past) return res.done('/ano/previous', `${good.length} previous ${good.length === 1 ? 'cadet' : 'cadets'} added.`);
  await Promise.all(good.map(async (c) => { c.password = tempPassword(); c.hash = await hashPassword(c.password); }));
  tx(() => {
    for (const c of good) {
      const id = insertCadet(c, c.hash);
      c.earlier.forEach(([p, e], i) => { if (p || e) run('INSERT INTO earlier_totals VALUES (?,?,?,?)', id, i + 1, p, e); });
      for (const a of splitAwards(c.awards)) run('INSERT INTO achievements (cadet_id, title) VALUES (?,?)', id, a);
      for (const [label, value] of c.extras) addExtra(id, label, value);
      if (c.certificate) run('UPDATE cadets SET certificate = ? WHERE id = ?', c.certificate, id);
    }
  });
  loginSheet(req, res, good);
});

export const keyFigures = (c) => figures([[c.total, 'Points'], [c.percent === null ? '–' : `${c.percent}%`, 'Parade attendance', c.percent !== null && c.percent < settings().min_attendance ? 'low' : ''], [c.campCount, 'Camps attended', c.noCamp ? 'low' : ''], [c.rank, 'Rank']]);
export const pointsTable = (c, s = c.rules) => html`<div class="scroll" tabindex="0" role="region" aria-label="Points of each year"><table class="points"><thead><tr><th><span class="sr">Points for</span></th><th class="n">Year 1</th><th class="n">Year 2</th><th class="n">Year 3</th><th class="n">Points</th></tr></thead><tbody>
  <tr><th>Parades</th>${c.years.map((y) => html`<td class="n">${y.parades}</td>`)}<td class="n">${c.years.reduce((n, y) => n + y.parades, 0) * s.parade_points}</td></tr>
  <tr><th>Events and duties</th>${c.years.map((y) => html`<td class="n">${y.events}</td>`)}<td class="n">${c.years.reduce((n, y) => n + y.events, 0) * s.event_points}</td></tr>
  ${pointKinds().filter((k) => k.active || c.extra[k.id].some(Boolean)).map((k) => html`<tr><th>${k.name}</th>${c.extra[k.id].map((n) => html`<td class="n">${n}</td>`)}<td class="n">${c.extra[k.id].reduce((a, b) => a + b, 0) * s.kinds[k.id]}</td></tr>`)}
  <tr><th colspan="4">Camps</th><td class="n">${c.campPoints}</td></tr></tbody><tfoot><tr><th colspan="4">Total</th><td class="n">${c.total}</td></tr></tfoot></table></div>`;
export const history = (id) => all(`SELECT a.*, t.status FROM attendance t JOIN activities a ON a.id = t.activity_id WHERE t.cadet_id = ? AND a.cancelled = 0 ORDER BY a.date DESC, a.start DESC`, id);
export const historyTable = (rows) => (rows.length ? html`<div class="scroll" tabindex="0" role="region" aria-label="Attendance"><table><thead><tr><th>Date</th><th>Activity</th><th>Marked</th><th class="n">Counts as</th></tr></thead><tbody>${rows.map((a) => html`<tr><td class="dated"><strong>${fDay(a.date)}</strong> <span class="muted">${a.date.slice(0, 4)}</span></td><td>${a.title}, ${fSpan(a.start, a.end)}</td>
  <td>${a.status === 'P' ? tag('Present', 'good') : a.status === 'A' ? tag('Absent', 'bad') : tag('On duty (OD)')}</td><td class="n">${a.units}</td></tr>`)}</tbody></table></div>` : empty('No attendance has been taken yet.'));
export const detailsList = (c, notes) => html`<dl class="details">${[['Regimental number', num(c)], ['Temporary ID', !c.reg_no && c.temp_id], ['Division', c.division], ['Batch', c.batch], ['Rank', c.rank], ['Date of birth', c.dob && fDate(c.dob)],
  ...TEXT.map(([k, t]) => [t, c[k]]), ['Address', c.address], ...(notes ? [['Private notes', c.notes]] : [])].filter(([, v]) => v !== false).map(([t, v]) => html`<div><dt>${t}</dt><dd>${v || html`<span class="muted">Not given</span>`}</dd></div>`)}</dl>`;

/** Totals from paper records, as the boxes p1, e1, p2 and so on. */
function paperTotals(id) {
  const rows = all('SELECT * FROM earlier_totals WHERE cadet_id = ?', id);
  return Object.fromEntries([1, 2, 3].flatMap((y) => { const x = rows.find((e) => e.year === y); return [[`p${y}`, x?.parades || 0], [`e${y}`, x?.events || 0]]; }));
}
r.get('/:id', (req, res) => {
  const c = find(req);
  const recs = records(c.id);
  const docs = all('SELECT * FROM documents WHERE cadet_id = ? ORDER BY title', c.id);
  const base = `/ano/cadets/${c.id}`;
  const earlier = paperTotals(c.id);
  const hist = history(c.id);
  const awards = achievements(c.id);
  const extras = extrasOf(c.id);
  res.send(page(req, {
    title: c.name, at: c.active ? undefined : '/ano/previous', actions: html`${!c.active && html`<a class="btn" href="/ano/previous?batch=${c.batch}">Batch ${c.batch}</a>`}<a class="btn" href="${base}/edit">Edit details</a>`,
    body: html`<p class="lead">${c.rank}, ${c.division}, batch ${c.batch}. ${num(c)}</p>
    ${!c.active && html`<section class="tally"><p class="sum"><strong>${c.left_why === 'completed' ? 'Completed' : 'Left early'}</strong> ${c.left_on && fDate(c.left_on)}</p><p>Certificate: <strong>${c.certificate || 'Not recorded'}</strong></p><p class="rest">New point rules do not change this total.</p></section>`}
    ${keyFigures(c)}
    <div class="cols"><section><h2>Points and attendance</h2>${pointsTable(c)}
      <p>${c.percent === null ? 'No parades marked yet.' : `Present for ${c.attended} of ${c.held} parades (${c.percent}%).`} ${c.onDuty > 0 && `This includes ${c.onDuty} on duty (OD).`}</p>
      <details><summary>Totals from paper records</summary><form method="post" action="${base}/earlier" class="stack">${opened(earlier)}<p class="muted">Counts from before this portal was used. They are added to the counts above.</p>
      <table><thead><tr><th><span class="sr">Year</span></th><th>Parades</th><th>Events</th></tr></thead><tbody>${[1, 2, 3].map((y) => html`<tr><th>Year ${y}</th><td>${input(`p${y}`, earlier[`p${y}`], `type="number" min="0" max="500" aria-label="Parades year ${y}"`)}</td><td>${input(`e${y}`, earlier[`e${y}`], `type="number" min="0" max="500" aria-label="Events year ${y}"`)}</td></tr>`)}</tbody></table>
      <button class="btn">Save totals</button></form></details></section>
    <section><h2>Camps</h2>${ribbons(recs)}${c.noCamp && html`<p>${tag('No camp yet', 'warn')}</p>`}
      <ul class="lines">${recs.map((k) => html`<li><div><strong>${k.name}</strong><span>${k.type_name}, ${plural(c.rules.camps[k.type_id], 'point')}. ${fRange(k.start, k.end)}, ${plural(daysInclusive(k.start, k.end), 'day')}${k.place && `, ${k.place}`}</span></div>
      <form method="post" action="${base}/camps/${k.id}/delete" data-confirm="Remove ${k.name} from this cadet? Its points and any photos the cadet added are removed too."><button class="btn small danger">Remove</button></form></li>`)}</ul>
      <details><summary>Add a past camp</summary><form method="post" action="${base}/camps" class="stack">${once()}${field('Camp name', input('name', '', 'required maxlength="100"'))}
      ${field('Type', select('type_id', campChoices().map((t) => [t.id, `${t.name} (${plural(t.points, 'point')})`])))}${field('Place', input('place', '', 'maxlength="100"'))}
      <div class="row">${field('First day', input('start', '', 'type="date" required'))}${field('Last day', input('end', '', 'type="date" required'))}</div><button class="btn">Add camp</button></form></details></section>
    <section id="achievements"><h2>Certificate and achievements</h2>${awards.length > 0 && html`<ul class="lines">${awards.map((a) => html`<li><div><strong>${a.title}</strong>${a.year && html`<span>${a.year}</span>`}</div><form method="post" action="${base}/achievements/${a.id}/delete" data-confirm="Remove ${a.title}?"><button class="btn small danger">Remove</button></form></li>`)}</ul>`}
      <form method="post" action="${base}/certificate" class="row filters">${field('Certificate', select('certificate', CERT_CHOICES, c.certificate))}<button class="btn">Save certificate</button></form>
      <details><summary>Add an achievement</summary><form method="post" action="${base}/achievements" class="stack">${once()}${field('Achievement', input('title', '', 'required maxlength="150"'), 'For example, Best cadet or Republic Day camp, Delhi.')}${field('Year', input('year', '', `type="number" min="2000" max="${today().slice(0, 4)}"`), 'You can leave this empty.')}<button class="btn">Add achievement</button></form></details></section>
    <section id="documents"><h2>Documents</h2>${docs.length ? html`<ul class="lines">${docs.map((d) => html`<li><div><strong>${d.title}</strong><span>${d.filename}, ${Math.max(1, Math.round(d.size / 1024))} KB, added ${fDate(d.uploaded_at)}</span></div>
      <div class="actions"><a class="btn small" href="${base}/documents/${d.id}" data-file>Download</a><form method="post" action="${base}/documents/${d.id}/delete" data-confirm="Delete ${d.title}? This cannot be undone."><button class="btn small danger">Delete</button></form></div></li>`)}</ul>
      <p><a class="btn" href="${base}/documents.zip" data-file>Download all</a></p>` : empty('No documents yet.')}
      <form method="post" action="${base}/documents" enctype="multipart/form-data" class="stack">${once()}${field('Document name', input('title', '', 'required maxlength="80" list="doctypes"'))}
      <datalist id="doctypes">${['Medical certificate', 'Parent consent', 'Bank passbook', 'Identity proof', 'Enrolment form'].map((t) => html`<option value="${t}">`)}</datalist>
      ${field('Files', html`<input type="file" name="files" multiple required accept=".pdf,.jpg,.jpeg,.png,.docx,.xlsx">`, 'PDF, photo, Word or Excel. Up to 5 files, 10 MB each.')}<button class="btn">Upload</button></form></section>
    </div><h2>Details</h2>${detailsList(c, true)}
    <section id="extras">${extras.length > 0 && html`<h3>Extra details</h3><ul class="lines">${extras.map((x) => html`<li><div><strong>${x.value}</strong><span>${x.label}</span></div><form method="post" action="${base}/extras/${x.id}/delete" data-confirm="Remove ${x.label}?"><button class="btn small danger">Remove</button></form></li>`)}</ul>`}
    <details><summary>Add an extra detail</summary><form method="post" action="${base}/extras" class="row filters">${once()}${field('What is it?', input('label', '', 'required maxlength="60" placeholder="For example, Job"'))}${field('Detail', input('value', '', 'required maxlength="300"'))}<button class="btn">Add</button></form></details></section>
    <h2>Attendance history</h2><details><summary>Show ${plural(hist.length, 'record')}</summary>${historyTable(hist)}</details>
    ${c.active ? html`<div class="after"><form method="post" action="${base}/password" data-confirm="Give ${c.name} a new temporary password? Their old one stops working.">${once()}<button class="btn">Give a new password</button></form>
    </div><details><summary>Completed or left NCC</summary><form method="post" action="${base}/end" class="row filters" data-confirm="Move ${c.name} to Previous cadets? They can no longer log in. All records are kept, and you can undo this.">${field('What happened', select('why', OUTCOMES, 'left'))}${field('Date', input('on', today(), `type="date" max="${today()}" required`))}<button class="btn">Move to Previous cadets</button></form><p class="muted">For a whole batch, use <a href="/ano/previous/complete?batch=${c.batch}">Complete a batch</a>.</p></details>`
      : html`<div class="after"><form method="post" action="${base}/return"><button class="btn">Make current again</button></form></div>`}`,
  }));
});
r.get('/:id/edit', (req, res) => {
  const c = find(req);
  res.send(page(req, { title: `Edit ${c.name}`, body: cadetForm(c, 'Save changes', `/ano/cadets/${c.id}`) }));
});
r.post('/:id/edit', (req, res) => {
  const old = find(req);
  const c = readCadet(untouched(req.body, boxes(old)));
  tx(() => {
    if (c.reg_no) freeNumber(c.reg_no, old.id);
    run(`UPDATE cadets SET ${COLS.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...COLS.map((k) => c[k]), old.id);
    setNumber(old.id, c.reg_no);
  });
  res.done(`/ano/cadets/${old.id}`, 'Changes saved.');
});
r.post('/:id/earlier', (req, res) => {
  const c = find(req);
  const b = untouched(req.body, paperTotals(c.id));
  tx(() => {
    for (const y of [1, 2, 3]) {
      run('INSERT INTO earlier_totals VALUES (?,?,?,?) ON CONFLICT DO UPDATE SET parades = excluded.parades, events = excluded.events',
        c.id, y, int(b[`p${y}`], 'Parades', 0, 500), int(b[`e${y}`], 'Events', 0, 500));
    }
  });
  res.done(`/ano/cadets/${c.id}`, 'Totals saved.');
});
r.post('/:id/camps', (req, res) => {
  const c = find(req);
  const b = req.body;
  const [s, e] = [date(b.start, 'The first day'), date(b.end, 'The last day')];
  if (e < s) throw new Oops('The last day is before the first day.');
  if (e > today()) throw new Oops('This is for past camps. For a coming camp, use the Camps page.');
  const type = Number(b.type_id);
  if (!campChoices().some((t) => t.id === type)) throw new Oops('Choose a camp type.');
  run('INSERT INTO camp_records (cadet_id, type_id, name, place, start, end) VALUES (?,?,?,?,?,?)', c.id, type, need(b.name, 'The camp name', 100), str(b.place, 100), s, e);
  res.done(`/ano/cadets/${c.id}`, 'Camp added.');
});
r.post('/:id/camps/:rec/delete', (req, res) => {
  const c = find(req);
  const rec = get('SELECT id FROM camp_records WHERE id = ? AND cadet_id = ?', Number(req.params.rec), c.id);
  if (!rec) throw new Oops('That camp was already removed.', 404);
  const files = all('SELECT stored FROM photos WHERE record_id = ?', rec.id).map((p) => p.stored);
  run('DELETE FROM camp_records WHERE id = ?', rec.id);
  removeFiles(files);
  res.done(`/ano/cadets/${c.id}`, 'Camp removed.');
});
r.post('/:id/documents', uploadDocs, savedOnce, (req, res) => {
  const c = find(req);
  const title = need(req.body.title, 'The document name', 80);
  if (!req.files?.length) throw new Oops('Choose at least one file.');
  for (const f of req.files) if (!docAllowed(f)) throw new Oops(`${cleanName(f.originalname)} is not a PDF, photo, Word or Excel file.`);
  const saved = [];
  try {
    tx(() => {
      for (const f of req.files) {
        saved.push(store(f.buffer));
        run('INSERT INTO documents (cadet_id, title, filename, stored, size, uploaded_at) VALUES (?,?,?,?,?,?)', c.id, title, cleanName(f.originalname), saved.at(-1), f.size, today());
      }
    });
  } catch (e) { removeFiles(saved); throw e; }
  res.done(`/ano/cadets/${c.id}#documents`, `${title} uploaded.`);
});
r.get('/:id/documents.zip', async (req, res) => {
  const c = find(req);
  const docs = all('SELECT * FROM documents WHERE cadet_id = ?', c.id);
  if (!docs.length) throw new Oops('This cadet has no documents yet.', 404);
  const zip = new JSZip();
  for (const d of docs) {
    const ext = path.extname(d.filename);
    const stem = `${cleanName(d.title)} - ${path.basename(d.filename, ext)}`;
    let n = `${stem}${ext}`;
    for (let i = 2; zip.file(n); i++) n = `${stem} (${i})${ext}`;
    zip.file(n, await fs.readFile(openFile(d.stored)));
  }
  res.attachment(`${cleanName(`${c.name} ${c.reg_no || c.temp_id}`)}.zip`).send(await zip.generateAsync({ type: 'nodebuffer' }));
});
const findDoc = (req) => {
  const d = get('SELECT * FROM documents WHERE id = ? AND cadet_id = ?', Number(req.params.doc), Number(req.params.id));
  if (!d) throw new Oops('That document was not found.', 404);
  return d;
};
r.get('/:id/documents/:doc', (req, res) => { const d = findDoc(req); res.download(openFile(d.stored), d.filename, { dotfiles: 'allow' }); });
r.post('/:id/documents/:doc/delete', (req, res) => {
  const d = findDoc(req);
  run('DELETE FROM documents WHERE id = ?', d.id);
  removeFiles([d.stored]);
  res.done(`/ano/cadets/${d.cadet_id}#documents`, `${d.title} deleted.`);
});
r.post('/:id/password', async (req, res) => {
  const c = find(req);
  const password = tempPassword();
  const hash = await hashPassword(password);
  const u = get('SELECT id, username FROM users WHERE cadet_id = ?', c.id);
  const login = u ? u.username : c.reg_no || c.temp_id;
  if (u) setPassword(u.id, hash, true);
  else run("INSERT INTO users (username, password_hash, role, cadet_id) VALUES (?,?,'cadet',?)", login, hash, c.id);
  loginSheet(req, res, [{ name: c.name, login, password }]);
});
r.post('/:id/end', (req, res) => {
  const c = find(req);
  if (!c.active) throw new Oops(`${c.name} is already in Previous cadets.`);
  const on = date(req.body.on, 'The date');
  if (on > today()) throw new Oops('The date cannot be in the future.');
  endTraining(c.id, { why: oneOf(req.body.why, ['completed', 'left'], 'result'), on, certificate: c.certificate });
  res.done(`/ano/cadets/${c.id}`, `${c.name} is now in Previous cadets. All records are kept.`);
});
r.post('/:id/return', (req, res) => {
  const c = find(req);
  bringBack(c.id);
  res.done(`/ano/cadets/${c.id}`, `${c.name} is a current cadet again.`);
});
r.post('/:id/certificate', (req, res) => {
  const c = find(req);
  run('UPDATE cadets SET certificate = ? WHERE id = ?', oneOf(req.body.certificate, ['', ...CERTS], 'certificate') || null, c.id);
  res.done(`/ano/cadets/${c.id}#achievements`, 'Certificate saved.');
});
r.post('/:id/achievements', (req, res) => {
  const c = find(req);
  run('INSERT INTO achievements (cadet_id, title, year) VALUES (?,?,?)', c.id, need(req.body.title, 'The achievement', 150), str(req.body.year) ? int(req.body.year, 'The year', 2000, Number(today().slice(0, 4))) : null);
  res.done(`/ano/cadets/${c.id}#achievements`, 'Achievement added.');
});
r.post('/:id/extras', (req, res) => {
  const c = find(req);
  addExtra(c.id, need(req.body.label, 'The name of the detail', 60), need(req.body.value, 'The detail', 300));
  res.done(`/ano/cadets/${c.id}#extras`, 'Detail added.');
});
r.post('/:id/extras/:item/delete', (req, res) => {
  const c = find(req);
  run('DELETE FROM cadet_extras WHERE id = ? AND cadet_id = ?', Number(req.params.item), c.id);
  res.done(`/ano/cadets/${c.id}#extras`, 'Detail removed.');
});
r.post('/:id/achievements/:item/delete', (req, res) => {
  const c = find(req);
  run('DELETE FROM achievements WHERE id = ? AND cadet_id = ?', Number(req.params.item), c.id);
  res.done(`/ano/cadets/${c.id}#achievements`, 'Achievement removed.');
});
