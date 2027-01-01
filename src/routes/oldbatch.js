// Type or paste a batch from before the portal. Only the batch year and the names are needed.
import { Router } from 'express';
import { html, raw } from '../html.js';
import { page, field, input, select, plural, Oops } from '../layout.js';
import { str, int, date, oneOf, arr, visible } from '../forms.js';
import { RANKS, joiningBatch } from '../rules.js';
import { today } from '../dates.js';
import { CERTS, CERT_CHOICES, readCert, CAMPS } from '../past.js';
import { readNumber, addOldCadets } from './cadets.js';

const r = Router();
export default r;
const DIVS = [['SD', 'Senior Division'], ['SW', 'Senior Wing']];
// [key, heading, longest text]. Shown only when ticked.
const OPTIONAL = [['reg_no', 'Regimental number', 40], ['rank', 'Rank', 10], ['certificate', 'Certificate, if different', 40], ['camps', CAMPS, 300], ['awards', 'Achievements', 500], ['course', 'Department', 120], ['phone', 'Phone', 120], ['email', 'Email', 120]];
const EXTRAS = [0, 1, 2, 3, 4];
const COLS = [['name', 'Name', 100], ...OPTIONAL, ...EXTRAS.map((n) => [`x${n}`, '', 300])];
const BLANK = 8;
const MOST = 300; // rows in one list

function view(req, f, errors = []) {
  const bad = new Set(errors.map((e) => e.key));
  const heading = (k, t) => t || f.labels[k.slice(1)] || 'Extra';
  const line = (d, x, i) => html`<tr class="${bad.has(`${d}${i}`) ? 'bad' : ''}"><th scope="row"><span data-sno>${i + 1}</span></th>
    ${COLS.map(([k, t, max]) => html`<td data-c="${k}"><input name="${k}_${d}${i}" value="${x[k]}" maxlength="${max}" autocomplete="off" aria-label="${heading(k, t)}, row ${i + 1}"></td>`)}</tr>`;
  return page(req, {
    title: 'Add old batches', at: '/ano/previous',
    actions: html`<a class="btn" href="/ano/cadets/import?past=1">I have an Excel file</a>`,
    body: html`<p class="lead">For cadets who passed out before this portal was used. They go straight to Previous cadets and get no login. Whatever you do not have now can be added later.</p>
    ${errors.length > 0 && html`<div class="error" role="alert"><strong>Nothing was saved yet. Fix these and save again.</strong><ul>${errors.slice(0, 30).map((e) => html`<li>${e.text}</li>`)}</ul></div>`}
    <form method="post" action="/ano/previous/add" data-sheet data-old>
    <div class="oldtop"><fieldset><legend>Must</legend>${field('Batch year', input('batch', f.batch, `type="number" min="2000" max="${joiningBatch() - 2}" required placeholder="${joiningBatch() - 3}"`), 'The year they joined. The names go in the lists below.')}</fieldset>
    <fieldset><legend>Same for everyone</legend>${field('Certificate', select('all', CERT_CHOICES, f.all), 'Someone different? Tick "Certificate, if different" and fill in only their row.')}${field('Completed on (optional)', input('on', f.on, `type="date" max="${today()}"`))}</fieldset>
    <fieldset><legend>Optional: tick what you have</legend><div class="ticks">${OPTIONAL.map(([k, t]) => html`<label class="check"><input type="checkbox" name="cols" value="${k}" ${f.cols.includes(k) && raw('checked')}><span>${t}</span></label>`)}</div>
      ${EXTRAS.map((n) => html`<div data-extra="x${n}">${field(`Extra detail ${n + 1}`, input(`label${n}`, f.labels[n], 'maxlength="60" placeholder="For example, Job or Blood group"'))}</div>`)}
      <button type="button" class="btn small js" data-addextra>Add an extra detail</button></fieldset></div>
    <p>Type like in Excel, or copy a column of names and paste it. New rows appear as you go.</p>
    ${DIVS.map(([d, t]) => html`<section id="${d}"><h2>${t} (${d}): <span data-rows>${f.rows[d].filter((x) => x.name).length}</span></h2>
      <div class="scroll"><table class="grid old"><thead><tr><th>S. No.</th>${COLS.map(([k, h]) => html`<th data-c="${k}">${heading(k, h)}</th>`)}</tr></thead>
      <tbody>${[...f.rows[d], ...Array.from({ length: BLANK }, () => ({}))].map((x, i) => line(d, x, i))}</tbody></table></div></section>`)}
    <div class="savebar"><span data-sheetstate>Old batch</span><span class="jump"><a href="#SD">SD list</a> <a href="#SW">SW list</a></span><button class="btn primary">Add to Previous cadets</button></div></form>`,
  });
}
r.get('/', (req, res) => res.send(view(req, { batch: '', all: 'C certificate', on: '', cols: [], labels: [], rows: { SD: [], SW: [] } })));
r.post('/', (req, res) => {
  const b = req.body;
  const f = { batch: str(b.batch, 4), all: str(b.all), on: str(b.on), cols: arr(b.cols), labels: EXTRAS.map((n) => str(b[`label${n}`], 60)), rows: { SD: [], SW: [] } };
  for (const [d] of DIVS) {
    if (str(b[`name_${d}${MOST}`])) throw new Oops(`The ${d} list can take at most ${MOST} names at a time, so nothing was saved. Go back and add the last ones in a second round.`);
    for (let i = 0; i < MOST && b[`name_${d}${i}`] !== undefined; i++) {
      const x = Object.fromEntries(COLS.map(([k, , max]) => [k, str(b[`${k}_${d}${i}`], max).replace(/\s+/g, ' ')]));
      if (Object.values(x).some(Boolean)) f.rows[d].push(x);
    }
  }
  const errors = [];
  const check = (key, where, fn) => { try { return fn(); } catch (e) { if (!(e instanceof Oops)) throw e; errors.push({ key, text: `${where}${e.message}` }); return null; } };
  const latest = joiningBatch() - 2;
  const batch = check('', '', () => {
    const n = int(b.batch, 'The batch year', 2000, 2100);
    if (n > latest) throw new Oops(`Batch ${n} has not finished three years. Add its cadets on the Cadets page.`);
    return n;
  });
  const all = check('', '', () => oneOf(f.all, ['', ...CERTS], 'certificate'));
  const on = check('', '', () => (f.on ? date(f.on, 'Completed on') : null));
  const list = [];
  for (const [d] of DIVS) {
    f.rows[d].forEach((x, i) => check(`${d}${i}`, `${d}, row ${i + 1}: `, () => {
      if (!visible(x.name)) throw new Oops('The name is missing.');
      const extras = EXTRAS.filter((n) => x[`x${n}`]).map((n) => {
        if (!f.labels[n]) throw new Oops(`Give "Extra detail ${n + 1}" a name first.`);
        return [f.labels[n], x[`x${n}`]];
      });
      if (x.camps) extras.unshift([CAMPS, x.camps]);
      list.push({ key: `${d}${i}`, where: `${d}, row ${i + 1}: `, name: x.name, division: d, batch, reg_no: readNumber(x.reg_no, d), rank: x.rank ? oneOf(x.rank.toUpperCase().replace(/\.$/, ''), RANKS, `rank (${RANKS.join(', ')})`) : 'CDT',
        certificate: readCert(x.certificate) || all || null, awards: x.awards, extras, course: x.course, phone: x.phone, email: x.email });
    }));
  }
  if (!list.length && !errors.length) errors.push({ key: '', text: 'Type at least one name.' });
  if (!errors.length) errors.push(...addOldCadets(list, on));
  if (errors.length) return res.status(400).send(view(req, f, errors));
  res.done(`/ano/previous?batch=${batch}`, `Batch ${batch}: ${plural(list.length, 'previous cadet')} added.`);
});
