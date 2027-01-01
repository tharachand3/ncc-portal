import { Router } from 'express';
import ExcelJS from 'exceljs';
import { all, get, run, tx, campTypes, pointKinds, settings } from '../db.js';
import { html, raw } from '../html.js';
import { page, field, input, select, empty, tone, stripes, plural, Oops, DIVISIONS } from '../layout.js';
import { date, oneOf } from '../forms.js';
import { pointsFor, trainingYear, batches, allBatches, joiningBatch, isPast, onRoll, RANKS, byPoints, num } from '../rules.js';
import { today, addDays, fDate, fDay, isDate, dayParts } from '../dates.js';
import { sendBook } from '../excel.js';
import { semester } from './plan.js';
import { opened, untouched } from '../saves.js';

const r = Router();
export default r;
const COLLEGE = 'SASTRA DEEMED UNIVERSITY, SRINIVASA RAMANUJAN CENTRE, KUMBAKONAM';

const ALL = 'all'; // every current batch together, in the batch list of both pages

// ---- Points and ranks: same columns as the paper "Issue of rank" sheet ----
const ROMAN = ['I', 'II', 'III'];
/** Build the sheet as plain data, so an issued list can be kept exactly as it was. */
function sheet(batch, asOf, division = '') {
  const every = batch === ALL;
  const people = pointsFor(every ? { activeOnly: true, asOf } : { batch, asOf }).filter(every ? () => true : onRoll(batch)).filter((c) => !division || c.division === division).sort(byPoints);
  const worth = !every && isPast(batch) && people[0]?.rules; // a completed batch keeps its own point values
  const types = campTypes().filter((t) => t.active || people.some((c) => c.camps[t.id]));
  const times = (c, k) => c.extra[k.id].reduce((a, b) => a + b, 0);
  const kinds = pointKinds().filter((k) => k.active || people.some((c) => times(c, k)));
  return {
    kinds: kinds.map((k) => ({ name: k.name, points: worth ? worth.kinds[k.id] : k.points })),
    types: types.map((t) => ({ name: t.name, points: worth ? worth.camps[t.id] : t.points })),
    rows: people.map((c) => ({
      id: c.id, reg_no: num(c), rank: c.rank, name: c.name, ...(every && { batch: c.batch, division: c.division }),
      years: c.years, paradePoints: c.paradePoints, camps: types.map((t) => c.camps[t.id]), campPoints: c.campPoints, extra: kinds.map((k) => times(c, k)), total: c.total,
    })),
  };
}
// `every` marks a sheet of all batches, which also says who is in which batch and division.
const heads = (s, every) => ['S. No.', 'Regimental number', 'Rank', 'Cadet name', ...(every ? ['Batch', 'Division'] : []), ...ROMAN.flatMap((y) => [`Events, year ${y}`, `Parades, year ${y}`]),
  'Total parade points', ...s.types.map((t) => `${t.name} (${t.points} pts)`), 'Total camp points', ...(s.kinds || []).map((k) => `${k.name} (${k.points} pts)`), 'Total points'];
const cells = (x, i, every) => [i + 1, x.reg_no, x.rank, x.name, ...(every ? [x.batch, x.division] : []), ...x.years.flatMap((y) => [y.events, y.parades]), x.paradePoints, ...x.camps.map((n) => n || ''), x.campPoints, ...(x.extra || []).map((n) => n || ''), x.total];
/** `last(row)` fills the New rank column. Without it the sheet is only for looking, and ends with the total. */
const table = (s, last, every) => html`<div class="scroll" tabindex="0" role="region" aria-label="Points of each cadet"><table class="sheet ${last ? '' : 'look'}"><thead><tr>${[...heads(s, every), ...(last ? ['New rank'] : [])].map((h) => html`<th>${h}</th>`)}</tr></thead>
  <tbody>${s.rows.map((x, i) => html`<tr>${cells(x, i, every).map((v, n, row) => html`<td class="${{ 0: 'n sno', 1: 'no', 3: 'name', [row.length - 1]: 'n sum' }[n] || 'n'}">${v}${n === 1 && !last && html`<span class="small-only">${x.rank}${every && `, ${x.division}, batch ${x.batch}`}</span>`}</td>`)}${last && html`<td class="new">${last(x)}</td>`}</tr>`)}</tbody></table></div>
  <p class="muted small-only">The points of each year are in the Excel file, or here on a wider screen.</p>`;
/** The Excel file: the paper "Issue of rank" sheet of one batch, or a list of points when `look` says what it is a list of. */
async function rankBook(res, s, batch, asOf, look) {
  const every = batch === ALL;
  const book = new ExcelJS.Workbook();
  const ws = book.addWorksheet(every ? 'All batches' : `${batch} batch`, { pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToHeight: 0 } });
  const h = [...heads(s, every), ...(look ? [] : ['New rank'])];
  [COLLEGE, look ? `POINTS - ${look.toUpperCase()}` : `ISSUE OF RANK - ${batch} BATCH`].forEach((t, i) => {
    ws.addRow([t]);
    ws.mergeCells(i + 1, 1, i + 1, h.length);
    Object.assign(ws.getCell(i + 1, 1), { font: { bold: true, size: 13 }, alignment: { horizontal: 'center' } });
  });
  ws.addRow(h).eachCell((c) => { c.font = { bold: true }; c.alignment = { wrapText: true, horizontal: 'center', vertical: 'middle' }; });
  s.rows.forEach((x, i) => ws.addRow([...cells(x, i, every), ...(look ? [] : [x.newRank || ''])]));
  ws.eachRow((row, n) => { if (n > 2) row.eachCell({ includeEmpty: true }, (c) => { c.border = Object.fromEntries(['top', 'left', 'bottom', 'right'].map((k) => [k, { style: 'thin' }])); }); });
  h.forEach((_, i) => { ws.getColumn(i + 1).width = i === 1 ? 22 : i === 3 ? 26 : 11; });
  ws.addRow([look ? `Points as per the statistics taken till ${fDate(asOf)}.` : `Rank issued as per the statistics taken till ${fDate(asOf)}.`]);
  await sendBook(res, book, look ? `points-${look.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${asOf}.xlsx` : `rank-list-${batch}-${asOf}.xlsx`);
}
/** The batch list on both pages: everyone current together, then each batch by itself. */
const batchChoices = () => [...(batches().length > 1 ? [[ALL, 'All current batches']] : []), ...allBatches().map((b) => [b, isPast(b) ? `${b} (completed)` : b])];
/** What was chosen there: 'all', a batch, or the newest batch when nothing was. */
const pickBatch = (v) => { const bs = allBatches(); return v === ALL && batches().length ? ALL : bs.includes(Number(v)) ? Number(v) : bs[0]; };
const pickDivision = (v) => (['SD', 'SW'].includes(v) ? v : '');
const DIVISION_NAME = { SD: 'Senior Division (SD)', SW: 'Senior Wing (SW)' };
const pastDate = (v) => { const d = date(v, 'The statistics date'); if (d > today()) throw new Oops('The statistics date cannot be in the future.'); return d; };

const rankBoxes = (s) => Object.fromEntries(s.rows.map((x) => [`r${x.id}`, x.rank === 'CDT' ? '' : x.rank]));
r.get('/ranks', async (req, res) => {
  const batch = pickBatch(req.query.batch);
  const division = pickDivision(req.query.division);
  const asOf = isDate(req.query.as_of) ? pastDate(req.query.as_of) : today();
  const issued = all('SELECT id, batch, as_of, issued_on FROM rank_lists ORDER BY id DESC');
  if (!batch) return res.send(page(req, { title: 'Points and ranks', body: empty('Add cadets first. Their points appear here.') }));
  const every = batch === ALL;
  const s = sheet(batch, asOf, division);
  // Ranks are issued to one whole batch, as on the paper sheet. Any other choice shows the points only.
  const what = `${every ? 'All current batches' : `Batch ${batch}`}${division && `, ${division} only`}`;
  const look = every || division ? what : '';
  if (req.query.format === 'xlsx') return rankBook(res, s, batch, asOf, look);
  res.send(page(req, {
    title: 'Points and ranks',
    actions: html`<a class="btn" href="/ano/ranks?batch=${batch}&division=${division}&as_of=${asOf}&format=xlsx" data-file>Download Excel</a><button type="button" class="btn js" data-print>Print</button>`,
    body: html`<form class="row filters no-print">${field('Batch', select('batch', batchChoices(), batch))}${field('Division', select('division', DIVISIONS, division))}${field('Statistics till', input('as_of', asOf, `type="date" max="${today()}"`))}<button class="btn">Show</button></form>
    <p class="print-only"><strong>${COLLEGE}</strong><br>${what}, statistics till ${fDate(asOf)}</p>
    ${look ? html`${s.rows.length ? table(s, null, every) : empty('No cadets here.')}<p class="muted no-print">${what}, ${plural(s.rows.length, 'cadet')}, sorted by points. ${every || !isPast(batch) ? 'To issue ranks, choose one batch with SD and SW.' : ''}</p>`
    : isPast(batch) ? (s.rows.length ? table(s, (x) => html`<strong>${x.rank}</strong>`) : empty('No one completed in this batch.')) : html`<form method="post" action="/ano/ranks" data-confirm="Issue these ranks? Each cadet's rank changes now, and this list is saved as a permanent copy.">
    <input type="hidden" name="batch" value="${batch}"><input type="hidden" name="as_of" value="${asOf}">${opened(rankBoxes(s))}
    ${s.rows.length ? table(s, (x) => select(`r${x.id}`, [['', 'No rank'], ...RANKS], rankBoxes(s)[`r${x.id}`], `aria-label="New rank"`)) : empty('No current cadets in this batch.')}
    <p class="muted no-print">Sorted by points as a guide. You decide each rank. "No rank" keeps the cadet as CDT.</p>
    <button class="btn primary no-print">Issue ranks</button></form>`}
    <section class="no-print"><h2>Lists already issued</h2>${issued.length ? html`<ul class="lines">${issued.map((l) => html`<li><div><strong><a href="/ano/ranks/${l.id}">Batch ${l.batch}</a></strong><span>Issued ${fDate(l.issued_on)}, statistics till ${fDate(l.as_of)}</span></div></li>`)}</ul>` : empty('None yet.')}</section>`,
  }));
});
r.post('/ranks', (req, res) => {
  const batch = Number(req.body.batch);
  const asOf = pastDate(req.body.as_of);
  if (isPast(batch)) throw new Oops('This batch is completed, so ranks can no longer be issued.');
  const s = sheet(batch, asOf);
  if (!s.rows.length) throw new Oops('No current cadets in this batch.');
  const b = untouched(req.body, rankBoxes(s));
  let id;
  tx(() => {
    for (const x of s.rows) {
      const v = b[`r${x.id}`];
      if (v === undefined) throw new Oops('The list of cadets changed while this page was open. Open it again and issue the ranks.');
      x.newRank = oneOf(v, ['', ...RANKS], 'rank');
      run('UPDATE cadets SET rank = ? WHERE id = ?', x.newRank || 'CDT', x.id);
    }
    id = run('INSERT INTO rank_lists (batch, as_of, issued_on, rows) VALUES (?,?,?,?)', batch, asOf, today(), JSON.stringify(s)).lastInsertRowid;
  });
  res.done(`/ano/ranks/${id}`, 'Ranks issued and list saved.');
});
r.get('/ranks/:id', async (req, res) => {
  const l = get('SELECT * FROM rank_lists WHERE id = ?', Number(req.params.id));
  if (!l) throw new Oops('That rank list was not found.', 404);
  const s = JSON.parse(l.rows);
  if (req.query.format === 'xlsx') return rankBook(res, s, l.batch, l.as_of);
  res.send(page(req, {
    title: `Issue of rank, ${l.batch} batch`,
    actions: html`<a class="btn" href="/ano/ranks/${l.id}?format=xlsx" data-file>Download Excel</a><button type="button" class="btn js" data-print>Print</button>`,
    body: html`<p class="print-only"><strong>${COLLEGE}</strong></p>${table(s, (x) => html`<strong>${x.newRank}</strong>`)}<p>Rank issued as per the statistics taken till ${fDate(l.as_of)}.</p>`,
  }));
});

// ---- Attendance register ----
/** One-click date ranges: recent days, this semester, each training year of the batch, and everything. */
function ranges(batch) {
  const now = today();
  const month = String(settings().year_start_month).padStart(2, '0');
  if (batch === ALL) { // only what means the same for every batch
    const joined = `${joiningBatch()}-${month}-01`;
    return [['Last 60 days', addDays(now, -60), now], ['This semester', semester().first, semester().last], ['This full year', joined, addDays(`${joiningBatch() + 1}-${month}-01`, -1)]];
  }
  const start = (n) => `${batch + n - 1}-${month}-01`;
  const year = (n) => [start(n), addDays(start(n + 1), -1)];
  const every = (last) => ['All years', start(1), year(last)[1]];
  const trained = (n) => Array.from({ length: n }, (_, i) => [`Year ${i + 1}`, ...year(i + 1)]);
  if (isPast(batch)) return [...trained(3), every(3)];
  const current = trainingYear(batch);
  const sem = semester();
  return [['Last 60 days', addDays(now, -60), now], ['This semester', sem.first, sem.last], ['This full year', ...year(current)],
    ...trained(Math.min(current - 1, 3)), ...(current > 1 ? [every(current)] : [])];
}
r.get('/register', async (req, res) => {
  const batch = pickBatch(req.query.batch);
  const division = pickDivision(req.query.division);
  if (!batch) return res.send(page(req, { title: 'Attendance register', body: empty('Add cadets first.') }));
  const every = batch === ALL;
  const past = !every && isPast(batch);
  const [, first, last] = past ? ranges(batch).at(-1) : [];
  const to = isDate(req.query.to) ? req.query.to : last || today();
  const from = isDate(req.query.from) ? req.query.from : first || addDays(to, -60);
  const listed = every ? (c) => c.active : onRoll(batch);
  const cadets = all("SELECT * FROM cadets WHERE (? = '' OR division = ?) ORDER BY batch DESC, division, name", division, division).filter((c) => (every || c.batch === batch) && listed(c));
  const marks = new Map(all('SELECT t.activity_id a, t.cadet_id c, t.status s FROM attendance t JOIN activities x ON x.id = t.activity_id WHERE x.date BETWEEN ? AND ?', from, to).map((m) => [`${m.a}/${m.c}`, m.s]));
  const acts = all(`SELECT * FROM activities a WHERE cancelled = 0 AND marked_at IS NOT NULL AND date BETWEEN ? AND ?
    AND EXISTS (SELECT 1 FROM attendance t JOIN cadets c ON c.id = t.cadet_id WHERE t.activity_id = a.id AND ${every ? 'c.active = ?' : 'c.batch = ?'}) ORDER BY date, start`, from, to, every ? 1 : batch);
  const percents = new Map(pointsFor(every ? { activeOnly: true } : { batch }).map((c) => [c.id, c.percent]));
  const min = settings().min_attendance;
  const rows = cadets.map((c) => {
    const ms = acts.map((a) => marks.get(`${a.id}/${c.id}`) || '');
    return { c, ms, percent: percents.get(c.id), held: acts.reduce((n, a, i) => n + (ms[i] ? a.units : 0), 0), total: acts.reduce((n, a, i) => n + (['P', 'OD'].includes(ms[i]) ? a.units : 0), 0) };
  });
  const q = `batch=${batch}&division=${division}&from=${from}&to=${to}`;
  if (req.query.format === 'xlsx') {
    // With every batch together, one more column says which batch each cadet is in. The rest is the same sheet.
    const book = new ExcelJS.Workbook();
    const ws = book.addWorksheet('Attendance', { views: [{ state: 'frozen', xSplit: every ? 5 : 4, ySplit: 1 }] });
    ws.addRow(['Name', 'Regimental number', ...(every ? ['Batch'] : []), 'Division', 'Parade attendance %', ...acts.map((a) => `${fDate(a.date)} ${a.title} (${a.units})`), 'Total attended']).eachCell((c) => { c.font = { bold: true }; c.alignment = { wrapText: true }; });
    rows.forEach((x) => ws.addRow([x.c.name, num(x.c), ...(every ? [x.c.batch] : []), x.c.division, x.percent ?? '', ...x.ms, x.total]));
    ws.getColumn(1).width = 26;
    ws.getColumn(2).width = 22;
    return sendBook(res, book, `attendance-${every ? 'all-batches' : batch}-${from}-to-${to}.xlsx`);
  }
  // Rows are set apart by division, and by batch too when every batch is shown.
  const group = (c) => `${every ? `Batch ${c.batch}, ` : ''}${DIVISION_NAME[c.division]}`;
  const sizes = Map.groupBy(rows, (x) => group(x.c));
  res.send(page(req, {
    title: 'Attendance register',
    actions: html`${acts.length > 0 && !past && html`<button type="button" class="btn primary js" data-editmarks>Edit attendance</button>`}${!past && html`<a class="btn" href="/ano/register/ahead?batch=${every ? '' : batch}&division=${division}">See ahead</a>`}<a class="btn" href="/ano/register?${q}&format=xlsx" data-file>Download Excel</a><button type="button" class="btn js" data-print>Print</button>`,
    body: html`<form class="row filters no-print">${field('Batch', select('batch', batchChoices(), batch))}${field('Division', select('division', DIVISIONS, division))}${field('From', input('from', from, 'type="date"'))}${field('To', input('to', to, 'type="date"'))}<button class="btn">Show</button></form>
    <nav class="tabs no-print" aria-label="Quick dates">${ranges(batch).map(([t, a, b]) => html`<a href="?${`batch=${batch}&division=${division}&from=${a}&to=${b}`}" ${from === a && to === b && raw('aria-current="page"')}>${t}</a>`)}</nav>
    <p>${every ? 'All current batches' : `Batch ${batch}`}, ${fDate(from)} to ${fDate(to)}. P is present, A is absent, OD is on duty. Two stripes means it counts as 2 parades. The % is for all parades so far, and is red below ${min}%.</p>
    ${acts.length ? html`<form method="post" action="/ano/register" data-marks>${Object.entries({ batch, division, from, to }).map(([k, v]) => html`<input type="hidden" name="${k}" value="${v}">`)}
    <div class="scroll"><table class="register"><thead><tr><th><span class="namepc">Name<span>Parades %</span></span></th>${acts.map((a) => html`<th title="${a.title}"><a href="/ano/schedule/${a.id}/attendance"><small>${dayParts(a.date).day}</small><b>${Number(a.date.slice(8))}</b><small>${dayParts(a.date).month}</small></a><span class="bar ${tone(a)}">${a.kind === 'parade' ? stripes(a.units) : 'Event'}</span></th>`)}<th class="n">Total</th></tr></thead>
    <tbody>${rows.map((x, i) => html`${(!i || group(x.c) !== group(rows[i - 1].c)) && html`<tr class="group"><th colspan="${acts.length + 2}"><span>${group(x.c)}, ${sizes.get(group(x.c)).length}</span></th></tr>`}<tr><th><span class="namepc"><a href="/ano/cadets/${x.c.id}">${x.c.name}</a><strong class="${x.percent !== null && x.percent < min ? 'low' : ''}">${x.percent === null ? '' : `${x.percent}%`}</strong></span></th>${x.ms.map((m, i) => html`<td class="k${m}" ${m && html`data-mark="m${acts[i].id}_${x.c.id}" data-was="${m}" data-who="${x.c.name}, ${fDay(acts[i].date)}"`}>${m}</td>`)}<td class="n"><strong>${x.total}</strong> of ${x.held}</td></tr>`)}</tbody></table></div>
    <div class="savebar" data-markbar hidden><span data-markcount role="status"></span><div class="actions"><button type="button" class="btn" data-cancelmarks>Cancel</button><button class="btn primary" ${raw('disabled')} data-savemarks>Save changes</button></div></div></form>` : empty('No attendance was taken between these dates.')}`,
  }));
});
/** Corrections made in the register. Only marks that exist can be changed here; new ones come from the attendance page. */
r.post('/register', (req, res) => {
  const changes = Object.entries(req.body).flatMap(([k, v]) => { const m = /^m(\d+)_(\d+)$/.exec(k); return m ? [[Number(m[1]), Number(m[2]), v]] : []; });
  if (!changes.length) throw new Oops('Nothing was changed.');
  let n = 0;
  tx(() => {
    for (const [a, c, v] of changes) {
      if (!['P', 'A', 'OD'].includes(v)) throw new Oops('Choose present, absent or OD.');
      n += Number(run('UPDATE attendance SET status = ? WHERE activity_id = ? AND cadet_id = ? AND status <> ?', v, a, c, v).changes);
    }
  });
  const q = new URLSearchParams(['batch', 'division', 'from', 'to'].map((k) => [k, String(req.body[k] || '')]));
  res.done(`/ano/register?${q}`, `${n} ${n === 1 ? 'mark' : 'marks'} changed. Points and percentages are updated.`);
});
