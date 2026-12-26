// The names sheet: SD and SW lists that work like Excel, for adding cadets before they have numbers.
import { Router } from 'express';
import { all, get, run, tx } from '../db.js';
import { html, raw } from '../html.js';
import { page, Oops } from '../layout.js';
import { str } from '../forms.js';
import { batches, joiningBatch, newTempId } from '../rules.js';
import { readNumber, setNumber } from './cadets.js';
import { endTraining } from '../past.js';
import { today } from '../dates.js';

const r = Router();
export default r;
const DIVS = [['SD', 'Senior Division'], ['SW', 'Senior Wing']];
const COLS = [['name', 'Name', 100], ['course', 'Department', 120], ['section', 'Class (optional)', 120], ['reg_no', 'Regimental number (when it comes)', 40]];
const BLANK = 5;

const load = (batch) => all('SELECT id, name, division, course, section, reg_no, temp_id FROM cadets WHERE batch = ? AND active = 1 ORDER BY id', batch);
const pickBatch = (v) => { const n = Number(v); return Number.isInteger(n) && n >= 2000 && n <= 2100 ? n : joiningBatch(); };

function view(req, batch, rows, errors = []) {
  const ano = req.user.role === 'ano';
  const join = joiningBatch();
  // All three years in training can be filled from the first day. A batch that has finished is not offered again.
  const training = [join, join - 1, join - 2].filter((b) => b === join || !get('SELECT 1 FROM cadets WHERE batch = ?', b));
  const list = [...new Set([...training, ...batches(), batch])].sort((a, b) => b - a);
  const years = (b) => ({ 0: ' (first years)', 1: ' (second years)', 2: ' (third years)' }[join - b] || '');
  const bad = new Set(errors.map((e) => e.key));
  const line = (div, x, i) => {
    const key = `${div}${i}`;
    return html`<tr class="${bad.has(key) ? 'bad' : ''}"><th scope="row"><span data-sno>${i + 1}</span><input type="hidden" name="id_${key}" value="${x.id}"></th>
    ${COLS.map(([k, t, max]) => html`<td><input name="${k}_${key}" value="${x[k]}" maxlength="${max}" autocomplete="off" aria-label="${t}, row ${i + 1}"></td>`)}
    <td class="drop">${ano && x.id && html`<label class="check"><input type="checkbox" name="drop_${key}" value="1" ${x.drop && raw('checked')}><span>Dropped</span></label>`}</td></tr>`;
  };
  return page(req, {
    title: 'Names sheet',
    actions: ano && html`<a class="btn" href="/ano/cadets/import">Import from Excel</a>`,
    body: html`<div class="tabs">${list.map((b) => html`<a href="/ano/cadets/sheet?batch=${b}" ${b === batch && raw('aria-current="page"')}>Batch ${b}${years(b)}</a>`)}</div>
    <p>Type like in Excel, or copy cells from Excel and paste them here. Press Enter to go down. Leave the regimental number empty until it comes.${ano && ' If someone leaves NCC, tick Dropped and add the new name in the next empty row.'}</p>
    ${errors.length > 0 && html`<div class="error" role="alert"><strong>Nothing was saved yet. Fix these and save again.</strong><ul>${errors.map((e) => html`<li>${e.text}</li>`)}</ul></div>`}
    <form method="post" action="/ano/cadets/sheet" data-sheet><input type="hidden" name="batch" value="${batch}">
    <div class="twolists">${DIVS.map(([d, t]) => html`<section id="${d}"><h2>${t} (${d}): <span data-rows>${rows[d].filter((x) => x.id).length}</span></h2>
      <div class="scroll"><table class="grid" data-div="${d}"><thead><tr><th>S. No.</th>${COLS.map(([, h]) => html`<th>${h}</th>`)}<th><span class="sr">Dropped</span></th></tr></thead>
      <tbody>${[...rows[d], ...Array.from({ length: BLANK }, () => ({}))].map((x, i) => line(d, x, i))}</tbody></table></div></section>`)}</div>
    <div class="savebar"><span data-sheetstate>Batch ${batch}</span><span class="jump"><a href="#SD">SD list</a> <a href="#SW">SW list</a></span><button class="btn primary">Save names</button></div></form>`,
  });
}
const split = (list) => Object.fromEntries(DIVS.map(([d]) => [d, list.filter((c) => c.division === d)]));

r.get('/', (req, res) => { const b = pickBatch(req.query.batch); res.send(view(req, b, split(load(b)))); });
r.post('/', (req, res) => {
  const b = req.body;
  const batch = pickBatch(b.batch);
  const rows = { SD: [], SW: [] };
  for (const [d] of DIVS) {
    for (let i = 0; i < 400 && b[`name_${d}${i}`] !== undefined; i++) {
      const key = `${d}${i}`;
      const x = { key, id: Number(b[`id_${key}`]) || null, drop: b[`drop_${key}`] === '1' && req.user.role === 'ano' };
      for (const [k, , max] of COLS) x[k] = str(b[`${k}_${key}`], max).replace(/\s+/g, ' ');
      if (x.id || COLS.some(([k]) => x[k])) rows[d].push(x);
    }
    // Rows are shown again without the empty ones, so name them by their new place.
    rows[d].forEach((x, i) => { x.key = `${d}${i}`; x.sno = i + 1; });
  }
  const errors = [];
  let added = 0; let changed = 0; let dropped = 0;
  const STOP = Symbol('stop');
  try {
    tx(() => {
      // Clear numbers that are changing first, so two cadets' numbers can be swapped.
      const known = new Map(load(batch).map((c) => [c.id, c]));
      for (const d of ['SD', 'SW']) for (const x of rows[d]) {
        const old = known.get(x.id);
        if (old?.reg_no && x.reg_no.toUpperCase().replace(/\s/g, '') !== old.reg_no) setNumber(x.id, null);
      }
      for (const d of ['SD', 'SW']) {
        for (const x of rows[d]) {
          try {
            if (!x.name) throw new Oops('The name is missing.');
            const reg = readNumber(x.reg_no, d);
            const old = x.id && known.get(x.id);
            if (x.id && !old) throw new Oops(`${x.name} is no longer in this batch. Open the sheet again.`);
            if (!old) {
              if (get('SELECT 1 FROM cadets WHERE batch = ? AND division = ? AND active = 1 AND lower(name) = lower(?) AND lower(COALESCE(course, \'\')) = lower(?)', batch, d, x.name, x.course)) {
                throw new Oops(`${x.name} is already in the list. If this is another person, add an initial or the department.`);
              }
              const id = Number(run('INSERT INTO cadets (temp_id, name, division, batch, course, section) VALUES (?,?,?,?,?,?)', newTempId(batch), x.name, d, batch, x.course, x.section).lastInsertRowid);
              if (reg) setNumber(id, reg);
              added++;
              continue;
            }
            if (x.drop) { endTraining(old.id, { why: 'left', on: today() }); dropped++; }
            if (['name', 'course', 'section'].some((k) => x[k] !== (old[k] || '')) || reg !== old.reg_no) {
              run('UPDATE cadets SET name = ?, course = ?, section = ? WHERE id = ?', x.name, x.course, x.section, old.id);
              if (reg !== old.reg_no) setNumber(old.id, reg);
              changed++;
            }
          } catch (e) {
            if (!(e instanceof Oops)) throw e;
            errors.push({ key: x.key, text: `${d}, row ${x.sno}: ${e.message}` });
          }
        }
      }
      if (errors.length) throw STOP;
    });
  } catch (e) { if (e !== STOP) throw e; }
  if (errors.length) return res.status(400).send(view(req, batch, rows, errors));
  const said = [added && `${added} added`, changed && `${changed} changed`, dropped && `${dropped} dropped`].filter(Boolean).join(', ');
  res.done(`/ano/cadets/sheet?batch=${batch}`, said ? `Batch ${batch} saved: ${said}.` : 'Nothing had changed.');
});
