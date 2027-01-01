// Plan a whole semester of parades: type dates or tap days.
import { Router } from 'express';
import { all, get, run, tx, settings } from '../db.js';
import { html, raw } from '../html.js';
import { page, field, input, audience, tone, plural, Oops } from '../layout.js';
import { str, need, date, times, readAudience, arr } from '../forms.js';
import { batches } from '../rules.js';
import { today, addDays, weekday, fMonth, fDay, classesFor } from '../dates.js';
import { once } from '../saves.js';

const r = Router();
export default r;
const pad = (n) => String(n).padStart(2, '0');
/** Semesters here are July to December and January to June. */
export function semester(v) {
  const m = /^(20\d\d)-(1|7)$/.exec(v || '');
  const [y, mo] = m ? [Number(m[1]), Number(m[2])] : [Number(today().slice(0, 4)), Number(today().slice(5, 7)) >= 7 ? 7 : 1];
  const next = mo === 1 ? `${y}-7` : `${y + 1}-1`;
  const prev = mo === 7 ? `${y}-1` : `${y - 1}-7`;
  return { year: y, from: mo, to: mo + 5, key: `${y}-${mo}`, next, prev, name: mo === 7 ? `July to December ${y}` : `January to June ${y}`, first: `${y}-${pad(mo)}-01`, last: addDays(`${mo === 7 ? y + 1 : y}-${mo === 7 ? '01' : '07'}-01`, -1) };
}
const short = (a) => `${Number(a.start.slice(0, 2)) % 12 || 12}-${Number(a.end.slice(0, 2)) % 12 || 12}`;

r.get('/', (req, res) => {
  const s = semester(req.query.sem);
  const have = new Map();
  let already = 0;
  for (const a of all("SELECT * FROM activities WHERE kind = 'parade' AND cancelled = 0 AND date BETWEEN ? AND ? ORDER BY start", s.first, s.last)) { have.set(a.date, [...(have.get(a.date) || []), a]); already += a.units; }
  const month = (m) => {
    const first = `${s.year}-${pad(m)}-01`;
    const blanks = (weekday(first) + 6) % 7;
    const days = [];
    for (let d = first; Number(d.slice(5, 7)) === m; d = addDays(d, 1)) days.push(d);
    const n = days.reduce((t, d) => t + (have.get(d) || []).reduce((x, a) => x + a.units, 0), 0);
    return html`<section class="mini"><h3>${fMonth(first)} <span data-had="${n}">${n ? plural(n, 'parade') : ''}</span></h3><div class="days7">${['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((x) => html`<b aria-hidden="true">${x}</b>`)}
    ${days.map((d, i) => {
      const [a, ...rest] = have.get(d) || []; // a day can have two parades, such as one for each batch
      const cls = `${i === 0 ? `s${blanks}` : ''} ${d === today() ? 'now' : ''}`;
      return a ? html`<a class="has ${tone(a)} ${cls}" href="${rest.length ? `/ano/schedule?month=${d.slice(0, 7)}#a${a.id}` : `/ano/schedule/${a.id}/edit`}" aria-label="${fDay(d)}, ${rest.length ? `${rest.length + 1} parades` : 'already'} on the schedule">${Number(d.slice(8))}<i>${short(a)}</i>${rest.length > 0 && html`<em>+${rest.length}</em>`}</a>`
        : html`<button type="button" class="${cls}" data-day="${d}" aria-label="${fDay(d)}, no parade">${Number(d.slice(8))}<i></i></button>`;
    })}</div></section>`;
  };
  const target = settings().classes_per_semester;
  res.send(page(req, {
    title: 'Plan parades',
    body: html`<div class="tabs"><a href="?sem=${s.prev}">Earlier semester</a><a href="?sem=${s.key}" aria-current="page">${s.name}</a><a href="?sem=${s.next}">Next semester</a></div>
    <noscript><p class="error">This page needs JavaScript. Use <a href="/ano/schedule/new">the simple page</a> instead.</p></noscript>
    <form method="post" action="/ano/schedule/plan" data-plan data-year="${s.year}" data-from="${s.from}" data-to="${s.to}" data-already="${already}" data-target="${target}">${once()}
    <div class="planbar"><fieldset class="mode"><legend>Usual time</legend><label><input type="radio" name="mode" value="16:00" checked><span>4 to 6</span></label><label><input type="radio" name="mode" value="14:00"><span>2 to 6</span></label></fieldset>
    <div class="field typed"><label for="typed">Type dates and press Enter</label><div class="row"><input id="typed" autocomplete="off" placeholder="8 aug, 12 aug 2-6, 15 to 20 aug" aria-describedby="typedhelp"><button type="button" class="btn" data-addtyped>Add</button></div>
    <small id="typedhelp" data-typedhelp role="status">Add 2-6 or 4-6 after a date to change only that day. Or tap days below: once to add, again to change the time, again to remove. 2 to 6 counts as 2 parades.</small></div></div>
    <h2 class="sr">Days</h2><div class="minis">${[0, 1, 2, 3, 4, 5].map((i) => month(s.from + i))}</div>
    <details><summary>Place, notes or only some cadets (now: everyone, SD and SW)</summary><div class="stack"><div class="row">${field('Title', input('title', 'Parade', 'required maxlength="100"'))}${field('Place', input('venue', '', 'maxlength="100"'))}</div>
    ${audience({}, batches())}${field('Notes for cadets', html`<textarea name="notes" rows="2" maxlength="1000"></textarea>`)}</div></details>
    <div data-chosen></div>
    <div class="savebar"><span data-plancount>${plural(already, 'parade')} on the schedule. Target: ${target}</span><button class="btn primary" ${raw('disabled')} data-plansave>Save parades</button></div></form>
    <p class="muted">Need a different time, or a rally or duty? <a href="/ano/schedule/new">Set other times</a> or <a href="/ano/schedule/new?kind=event">add an event</a>.</p>`,
  }));
});
r.post('/', (req, res) => {
  const list = [...new Set(arr(req.body.p))].slice(0, 200);
  if (!list.length) throw new Oops('Choose at least one day.');
  const aud = readAudience(req.body);
  const title = need(req.body.title, 'The title', 100);
  let added = 0; let same = 0; let firstDay = '9999';
  tx(() => {
    for (const p of list) {
      const [day, st] = String(p).split('|');
      const d = date(day, 'Each day');
      const [s, e] = times(st, '18:00');
      if (d < firstDay) firstDay = d;
      if (!aud.selected && get("SELECT 1 FROM activities WHERE kind = 'parade' AND cancelled = 0 AND selected_only = 0 AND date = ? AND start = ? AND batches = ? AND division = ?", d, s, aud.batches, aud.division)) { same++; continue; }
      const id = run("INSERT INTO activities (kind, title, date, start, end, units, venue, notes, batches, division, selected_only) VALUES ('parade',?,?,?,?,?,?,?,?,?,?)",
        title, d, s, e, classesFor(s, e), str(req.body.venue, 100), str(req.body.notes, 1000), aud.batches, aud.division, aud.selected).lastInsertRowid;
      for (const c of aud.cadets) if (get('SELECT 1 FROM cadets WHERE id = ?', c)) run('INSERT INTO activity_cadets VALUES (?,?)', id, c);
      added++;
    }
  });
  res.done(`/ano/schedule?month=${firstDay.slice(0, 7)}`, `${added} ${added === 1 ? 'parade' : 'parades'} added.${same ? ` ${same} already on the schedule.` : ''}`);
});
