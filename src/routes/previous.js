// Previous cadets: find them, compare batches, and complete a batch when its training is over.
import { Router } from 'express';
import ExcelJS from 'exceljs';
import { all, get, run, tx } from '../db.js';
import { html } from '../html.js';
import { page, field, input, select, tag, empty, plural, Oops } from '../layout.js';
import { date, oneOf } from '../forms.js';
import { pointsFor, batches, allBatches, trainingYear, byPoints } from '../rules.js';
import { today, fDate } from '../dates.js';
import { CERTS, CERT_CHOICES, OUTCOMES, endTraining, bringBack, CAMPS } from '../past.js';
import oldBatch from './oldbatch.js';
import { sendBook } from '../excel.js';
import { opened, untouched } from '../saves.js';

const r = Router();
export default r;
r.use('/add', oldBatch);
/** Camps of old batches may be known only as text. */
const withCamps = (list) => {
  const text = new Map(all('SELECT cadet_id, value FROM cadet_extras WHERE label = ?', CAMPS).map((x) => [x.cadet_id, x.value]));
  return list.map((c) => Object.assign(c, { campText: text.get(c.id) || '' }));
};
/** Old batches often come with names only: nothing recorded is not the same as zero. */
const unknown = (c) => c.percent === null && c.total === 0;
const beenToCamp = (c) => c.campCount > 0 || Boolean(c.campText);
const completed = (c) => c.left_why === 'completed';
const mean = (list) => (list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : null);
const isC = (c) => (c.certificate || '').startsWith('C ');

/** Tick many cadets, choose once, and fill the boxes in their rows. Nothing is saved until the form is sent. */
const quickSet = (sets) => html`<div class="quick js" data-quick><div class="actions"><button type="button" class="btn small" data-tick="1">Tick all</button><button type="button" class="btn small" data-tick="">Untick all</button><span data-ticked role="status">0 ticked</span></div>
  ${sets.map(([key, label, options]) => html`<div class="actions"><label>${label} <select data-value="${key}">${options.map((o) => { const [v, t] = [o].flat().length > 1 ? o : [o, o]; return html`<option value="${v}">${t}</option>`; })}</select></label><button type="button" class="btn small" data-set="${key}" disabled>Set for ticked</button></div>`)}</div>`;
const tickBox = (c) => html`<td class="js tick"><input type="checkbox" data-row aria-label="Tick ${c.name}"></td>`;
const tickHead = html`<th class="js tick"><span class="sr">Tick</span></th>`;
const certSet = ['k', 'Certificate', CERT_CHOICES];

/** One line for each batch, counted from those who completed. */
const batchTable = (list) => html`<h2>Batch by batch</h2><div class="scroll"><table><thead><tr><th>Batch</th><th class="n">Completed</th><th class="n">Left early</th><th class="n">C certificate</th><th class="n">Been to a camp</th><th class="n">Average attendance</th><th class="n">Average points</th><th>Most points</th></tr></thead><tbody>
  ${[...new Set(list.map((c) => c.batch))].sort((a, b) => b - a).map((b) => {
    const mine = list.filter((c) => c.batch === b);
    const done = mine.filter(completed).sort(byPoints);
    const pc = mean(done.filter((c) => c.percent !== null).map((c) => c.percent));
    return html`<tr><td><a href="/ano/previous?batch=${b}">Batch ${b}</a></td><td class="n">${done.length}</td><td class="n">${mine.length - done.length}</td><td class="n">${done.filter(isC).length}</td><td class="n">${done.filter(beenToCamp).length}</td>
    <td class="n">${pc === null ? '–' : `${pc}%`}</td><td class="n">${mean(done.map((c) => c.total)) ?? '–'}</td><td>${done[0] && done[0].total > 0 ? html`<a href="/ano/cadets/${done[0].id}">${done[0].name}</a>, ${done[0].total}` : '–'}</td></tr>`;
  })}</tbody></table></div>`;

async function book(res, list, notes) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Previous cadets', { views: [{ state: 'frozen', ySplit: 1 }] });
  const camps = new Map();
  for (const k of all('SELECT cadet_id, name FROM camp_records ORDER BY start')) camps.set(k.cadet_id, [...(camps.get(k.cadet_id) || []), k.name]);
  const ids = new Set(list.map((c) => c.id));
  const rows = all('SELECT * FROM cadet_extras WHERE label <> ? ORDER BY id', CAMPS).filter((x) => ids.has(x.cadet_id));
  const labels = [...new Set(rows.map((x) => x.label))];
  const extra = new Map(rows.map((x) => [`${x.cadet_id}|${x.label}`, x.value]));
  ws.addRow(['Regimental number', 'Name', 'Division', 'Batch', 'Rank', 'Certificate', 'Result', 'Date', 'Points', 'Attendance %', 'Camps', 'Achievements', 'Department', 'Phone', 'Email', ...labels]).font = { bold: true };
  for (const c of list) ws.addRow([c.reg_no || c.temp_id, c.name, c.division, c.batch, c.rank, c.certificate || '', completed(c) ? 'Completed' : 'Left early', c.left_on ? fDate(c.left_on) : '', unknown(c) ? '' : c.total, c.percent ?? '', [...(camps.get(c.id) || []), c.campText].filter(Boolean).join('; '), (notes.get(c.id) || []).join('; '), c.course || '', c.phone || '', c.email || '', ...labels.map((l) => extra.get(`${c.id}|${l}`) || '')]);
  [22, 26, 10, 8, 8, 24, 12, 14, 8, 12, 40, 40, 18, 14, 26].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  await sendBook(res, wb, 'previous-cadets.xlsx');
}

r.get('/', async (req, res) => {
  const past = withCamps(pointsFor().filter((c) => !c.active));
  const q = (k, ok) => (ok.includes(String(req.query[k] ?? '')) ? String(req.query[k]) : '');
  const years = [...new Set(past.map((c) => c.batch))].sort((a, b) => b - a);
  const batch = Number(q('batch', years.map(String))) || '';
  const division = q('division', ['SD', 'SW']);
  const why = q('why', ['completed', 'left']);
  const cert = q('cert', CERTS);
  const sort = q('sort', ['points']);
  const list = past.filter((c) => (!batch || c.batch === batch) && (!division || c.division === division) && (!why || completed(c) === (why === 'completed')) && (!cert || c.certificate === cert))
    .sort(sort ? byPoints : (a, b) => b.batch - a.batch || a.division.localeCompare(b.division) || a.name.localeCompare(b.name));
  const notes = new Map();
  for (const a of all('SELECT * FROM achievements ORDER BY year, id')) notes.set(a.cadet_id, [...(notes.get(a.cadet_id) || []), a.year ? `${a.title} (${a.year})` : a.title]);
  if (req.query.format === 'xlsx') return book(res, list, notes);
  const done = list.filter(completed);
  const query = new URLSearchParams({ batch, division, why, cert, sort, format: 'xlsx' });
  res.send(page(req, {
    title: 'Previous cadets',
    actions: html`<a class="btn primary" href="/ano/previous/complete">Complete a batch</a><a class="btn" href="/ano/previous/add">Add old batches</a>${list.length > 0 && html`<a class="btn" href="/ano/previous?${query}">Download Excel</a>`}`,
    body: !past.length ? html`${empty('No previous cadets yet.')}<ul><li><strong>Complete a batch</strong> when its three years are over. Everyone in it moves here with all their records.</li><li><strong>Add old batches</strong> to bring in cadets who passed out before this portal was used.</li></ul>`
      : html`<form class="row filters" data-autosubmit>${select('batch', [['', 'All batches'], ...years.map((b) => [b, `Batch ${b}`])], batch, 'aria-label="Batch"')}
    ${select('division', [['', 'SD and SW'], 'SD', 'SW'], division, 'aria-label="Division"')}
    ${select('why', [['', 'Completed and left early'], ['completed', 'Completed only'], ['left', 'Left early only']], why, 'aria-label="Completed or left"')}
    ${select('cert', [['', 'Any certificate'], ...CERTS], cert, 'aria-label="Certificate"')}
    ${select('sort', [['', 'Sort by name'], ['points', 'Sort by points']], sort, 'aria-label="Sort"')}
    <button class="btn nojs">Show</button><input type="search" data-tablefilter="#previous" placeholder="Name, number or achievement" aria-label="Find by name, number or achievement"></form>
    ${!batch && batchTable(past)}
    ${batch && html`<section class="tally" aria-label="Batch ${batch}"><p class="sum"><strong>${done.length}</strong> completed</p><p><strong>${list.length - done.length}</strong> left early</p><p><strong>${done.filter(isC).length}</strong> with C certificate</p><p><strong>${done.filter(beenToCamp).length}</strong> been to a camp</p>
      <p class="rest">${done.length > 0 && html`<a href="/ano/previous/certificates?batch=${batch}">Add certificates</a> `}<a href="/ano/ranks?batch=${batch}">Points sheet</a> <a href="/ano/register?batch=${batch}">Attendance register</a></p></section>`}
    <h2>${batch ? `Batch ${batch}` : 'All previous cadets'}</h2>
    ${list.length ? html`<div class="scroll"><table id="previous"><thead><tr><th class="name">Name</th><th>Regimental number</th><th>Batch</th><th>Rank</th><th>Certificate</th><th class="n">Attendance</th><th class="n">Points</th><th class="n">Camps</th><th>Achievements</th></tr></thead><tbody>
    ${list.map((c) => html`<tr><td class="name"><a href="/ano/cadets/${c.id}">${c.name}</a> <small class="muted">${c.division}</small></td><td>${c.reg_no || html`<span class="muted">None</span>`}</td><td>${c.batch}</td><td>${c.rank}</td><td>${completed(c) ? c.certificate || html`<span class="muted">Not recorded</span>` : tag('Left early')}</td>
    <td class="n">${c.percent === null ? '' : `${c.percent}%`}</td><td class="n">${unknown(c) ? '–' : c.total}</td><td class="n">${c.campCount || c.campText || (unknown(c) ? '–' : 0)}</td><td>${(notes.get(c.id) || []).join(', ')}</td></tr>`)}</tbody></table></div><p class="muted">${plural(list.length, 'cadet')}</p>` : empty('No one matches. Change the filters.')}
    ${batch && past.some((c) => c.batch === batch && completed(c)) && html`<div class="after"><form method="post" action="/ano/previous/undo" data-confirm="Make batch ${batch} current again? Everyone who completed in this batch goes back to the Cadets page and can log in."><input type="hidden" name="batch" value="${batch}"><button class="btn">Completed by mistake? Make batch ${batch} current again</button></form></div>`}`,
  }));
});

r.get('/complete', (req, res) => {
  const bs = batches();
  if (!bs.length) return res.send(page(req, { title: 'Complete a batch', at: '/ano/previous', body: empty('There are no current cadets.') }));
  const batch = bs.includes(Number(req.query.batch)) ? Number(req.query.batch) : bs.at(-1);
  const year = trainingYear(batch);
  const list = pointsFor({ batch, activeOnly: true });
  const untaken = get(`SELECT COUNT(*) n FROM activities a WHERE cancelled = 0 AND marked_at IS NULL AND date < ? AND (
    (selected_only = 0 AND (batches = '' OR instr(',' || batches || ',', ',' || CAST(? AS INTEGER) || ',') > 0))
    OR EXISTS (SELECT 1 FROM activity_cadets j JOIN cadets c ON c.id = j.cadet_id WHERE a.selected_only = 1 AND j.activity_id = a.id AND c.batch = ?))`, today(), batch, batch).n;
  res.send(page(req, {
    title: 'Complete a batch', at: '/ano/previous',
    body: html`<p class="lead">Do this when a batch has finished its three years. They move to Previous cadets with every record kept, and can no longer log in.</p>
    <form class="row filters" data-autosubmit>${select('batch', bs.map((b) => [b, `Batch ${b}`]), batch, 'aria-label="Batch"')}<button class="btn nojs">Show</button></form>
    ${year < 3 && html`<p class="tip"><span>Batch ${batch} is only in <strong>year ${year}</strong>. A batch is usually completed after year 3.</span></p>`}
    ${untaken > 0 && html`<p class="tip"><span><strong>${untaken}</strong> past ${untaken === 1 ? 'parade or event has' : 'parades or events have'} no attendance yet. Take it first, because these cadets will not be on the list afterwards.</span><a class="btn small" href="/ano">See them</a></p>`}
    <form method="post" data-confirm="Complete batch ${batch}? These cadets move to Previous cadets and can no longer log in. Nothing is deleted, and you can undo this.">
    <input type="hidden" name="batch" value="${batch}">${opened(certBoxes(list))}
    <div class="row filters">${field('Completed on', input('on', today(), `type="date" max="${today()}" required`))}</div>
    ${quickSet([certSet, ['o', 'What happened', [...OUTCOMES, ['stay', 'Still a cadet']]]])}
    <div class="scroll"><table><thead><tr>${tickHead}<th class="name">Name</th><th>Rank</th><th class="n">Attendance</th><th class="n">Points</th><th class="n">Camps</th><th>What happened</th><th>Certificate</th></tr></thead><tbody>
    ${list.map((c) => html`<tr>${tickBox(c)}<td class="name"><a href="/ano/cadets/${c.id}">${c.name}</a> <small class="muted">${c.division}</small></td><td>${c.rank}</td><td class="n">${c.percent === null ? '' : `${c.percent}%`}</td><td class="n">${c.total}</td><td class="n">${c.campCount}</td>
    <td>${select(`o${c.id}`, [...OUTCOMES, ['stay', 'Still a cadet']], 'completed', 'aria-label="What happened"')}</td><td>${select(`k${c.id}`, CERT_CHOICES, c.certificate, 'aria-label="Certificate"')}</td></tr>`)}</tbody></table></div>
    <p class="muted">Results not out yet? Leave the certificate as "Not recorded" and add them later: open Previous cadets, choose the batch, then Add certificates.</p>
    <button class="btn primary">Complete batch ${batch}</button></form>`,
  }));
});
r.post('/complete', (req, res) => {
  const batch = Number(req.body.batch);
  const list = all('SELECT id, certificate FROM cadets WHERE batch = ? AND active = 1', batch);
  const b = untouched(req.body, certBoxes(list));
  const on = date(b.on, 'Completed on');
  if (on > today()) throw new Oops('The date cannot be in the future.');
  if (!list.length) throw new Oops('There are no current cadets in this batch.');
  let n = 0;
  tx(() => {
    for (const { id } of list) {
      const why = b[`o${id}`];
      if (why === undefined) throw new Oops('The list of cadets changed while this page was open. Open it again.');
      if (oneOf(why, ['completed', 'left', 'stay'], 'result') === 'stay') continue;
      endTraining(id, { why, on, certificate: oneOf(b[`k${id}`] || '', ['', ...CERTS], 'certificate') });
      n++;
    }
  });
  if (!n) return res.done(`/ano/previous/complete?batch=${batch}`, 'No one was moved. Everyone is still a cadet.');
  res.done(`/ano/previous?batch=${batch}`, `Batch ${batch}: ${plural(n, 'cadet')} moved to Previous cadets. All their records are kept.`);
});
/** Certificates for a completed batch, when the results come later. */
const certBoxes = (list) => Object.fromEntries(list.map((c) => [`k${c.id}`, c.certificate]));
const finished = (batch) => pointsFor({ batch }).filter((c) => !c.active && completed(c));
r.get('/certificates', (req, res) => {
  const batch = Number(req.query.batch);
  const list = batch ? finished(batch) : [];
  if (!list.length) throw new Oops('No one has completed in that batch.', 404);
  res.send(page(req, {
    title: `Certificates, batch ${batch}`, at: '/ano/previous',
    body: html`<form method="post"><input type="hidden" name="batch" value="${batch}">${opened(certBoxes(list))}${quickSet([certSet])}
    <div class="scroll"><table><thead><tr>${tickHead}<th class="name">Name</th><th>Regimental number</th><th>Rank</th><th>Certificate</th></tr></thead><tbody>
    ${list.map((c) => html`<tr>${tickBox(c)}<td class="name"><a href="/ano/cadets/${c.id}">${c.name}</a> <small class="muted">${c.division}</small></td><td>${c.reg_no}</td><td>${c.rank}</td><td>${select(`k${c.id}`, CERT_CHOICES, c.certificate, 'aria-label="Certificate"')}</td></tr>`)}</tbody></table></div>
    <div class="actions"><button class="btn primary">Save certificates</button><a class="btn" href="/ano/previous?batch=${batch}">Go back</a></div></form>`,
  }));
});
r.post('/certificates', (req, res) => {
  const batch = Number(req.body.batch);
  const list = batch ? finished(batch) : [];
  const b = untouched(req.body, certBoxes(list));
  let n = 0;
  tx(() => {
    for (const c of list) {
      const v = b[`k${c.id}`];
      if (v === undefined) continue;
      const cert = oneOf(v, ['', ...CERTS], 'certificate') || null;
      if (cert !== c.certificate) { run('UPDATE cadets SET certificate = ? WHERE id = ?', cert, c.id); n++; }
    }
  });
  res.done(`/ano/previous?batch=${batch}`, n ? `${plural(n, 'certificate')} saved.` : 'Nothing had changed.');
});
r.post('/undo', (req, res) => {
  const batch = Number(req.body.batch);
  if (!allBatches().includes(batch)) throw new Oops('That batch was not found.', 404);
  const list = all("SELECT id FROM cadets WHERE batch = ? AND active = 0 AND left_why = 'completed'", batch);
  tx(() => list.forEach((c) => bringBack(c.id)));
  res.done(`/ano/cadets?batch=${batch}`, `${plural(list.length, 'cadet')} of batch ${batch} are current again.`);
});
