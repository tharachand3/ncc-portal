// The ANO lends some of the entry work to a senior cadet for a while.
import { Router } from 'express';
import { all, get, run } from '../db.js';
import { html, raw } from '../html.js';
import { page, field, check, empty, Oops } from '../layout.js';
import { arr, date } from '../forms.js';
import { RANKS, num } from '../rules.js';
import { today, addDays, fDate, fDay } from '../dates.js';

const r = Router();
export default r;
export const TASKS = [['schedule', 'Add and change parades and events'], ['attendance', 'Take attendance'], ['names', 'Fill the names sheet']];
// Days after today, so 0 means today only.
const SPANS = [[0, '1 day'], [1, '2 days'], [2, '3 days'], [6, '1 week'], [29, '1 month']];
const label = (t) => TASKS.find(([k]) => k === t)?.[1];
const work = (tasks) => tasks.split(',').map(label).join(', ').toLowerCase();

r.get('/', (req, res) => {
  const now = today();
  const active = all('SELECT h.*, c.name, c.rank, c.division FROM helpers h JOIN cadets c ON c.id = h.cadet_id WHERE h.until >= ? AND c.active = 1 ORDER BY c.name', now);
  const people = all('SELECT c.id, c.name, c.rank, c.division, c.batch, c.reg_no, u.id login FROM cadets c LEFT JOIN users u ON u.cadet_id = c.id WHERE c.active = 1 ORDER BY c.name')
    .sort((a, b) => RANKS.indexOf(b.rank) - RANKS.indexOf(a.rank) || a.batch - b.batch);
  const log = all('SELECT l.*, c.name, c.rank FROM helper_log l JOIN cadets c ON c.id = l.cadet_id ORDER BY l.id DESC LIMIT 30');
  res.send(page(req, {
    title: 'Helpers',
    body: html`<p class="lead">Let a senior cadet, such as the CUO, do some of the entry work. It stops by itself on the date you choose, and you can stop it at any time.</p>
    ${active.length ? html`<ul class="lines">${active.map((h) => html`<li><div><strong>${h.rank} ${h.name}</strong><span>${h.tasks.split(',').map(label).join('. ')}. Until ${fDate(h.until)}.</span></div>
      <form method="post" action="/ano/helpers/${h.cadet_id}/stop"><button class="btn danger">Stop now</button></form></li>`)}</ul>` : empty('No one is helping now. Only you can add or change things.')}
    <h2>Give work to a cadet</h2>
    ${!people.length ? empty('Add the names of your cadets first. Then you can choose one here.') : html`<form method="post" class="stack"><fieldset><legend>Who?</legend><input type="search" data-filter="#helper" placeholder="Name, rank or number" aria-label="Find a cadet">
      <div class="picker short" id="helper">${people.map((c) => html`<label class="check"><input type="radio" name="cadet" value="${c.id}" required><span>${c.rank} ${c.name} <small>${c.division}, ${c.batch}, ${num(c)}${!c.login && '. Has no login yet'}</small></span></label>`)}</div></fieldset>
    <fieldset><legend>What can they do?</legend>${TASKS.map(([k, t]) => check('tasks', k, t, false))}<small>They cannot see points, documents or private notes of other cadets, and cannot change ranks or camps.</small></fieldset>
    <fieldset><legend>Until when?</legend><div class="spans">${SPANS.map(([n, t]) => html`<label><input type="radio" name="days" value="${n}" ${n === 0 && raw('checked')}><span><strong>${t}</strong>${n ? `till ${fDay(addDays(now, n))}` : 'today only'}</span></label>`)}
      <label><input type="radio" name="days" value="date"><span><strong>Other</strong>pick the last day</span></label></div>${field('Last day, if you chose Other', html`<input type="date" name="until" min="${now}">`)}</fieldset>
    <button class="btn primary">Give this work</button></form>`}
    <h2>What helpers have done</h2>${log.length ? html`<ul class="names">${log.map((l) => html`<li><span>${l.rank} ${l.name}: ${l.what}</span><span>${l.at}</span></li>`)}</ul>` : empty('Nothing yet. Everything a helper saves is listed here.')}`,
  }));
});
r.post('/', (req, res) => {
  const c = get('SELECT * FROM cadets WHERE id = ? AND active = 1', Number(req.body.cadet));
  if (!c) throw new Oops('Choose a cadet.');
  if (!get('SELECT 1 FROM users WHERE cadet_id = ?', c.id)) throw new Oops(`${c.name} has no login yet. Open their page in Cadets and give them a password first.`);
  const tasks = TASKS.map(([k]) => k).filter((k) => arr(req.body.tasks).includes(k));
  if (!tasks.length) throw new Oops('Tick at least one kind of work.');
  const d = req.body.days;
  if (d !== 'date' && !SPANS.some(([n]) => String(n) === d)) throw new Oops('Choose how long.');
  const until = d === 'date' ? date(req.body.until, 'The last day') : addDays(today(), Number(d));
  if (until < today()) throw new Oops('The last day is already over.');
  if (until > addDays(today(), 366)) throw new Oops('Choose a last day within one year.');
  const before = get('SELECT * FROM helpers WHERE cadet_id = ? AND until >= ?', c.id, today());
  run('INSERT INTO helpers VALUES (?,?,?) ON CONFLICT DO UPDATE SET tasks = excluded.tasks, until = excluded.until', c.id, tasks.join(','), until);
  res.done('/ano/helpers', `${c.name} can now ${work(tasks.join())}, until ${fDate(until)}.${before ? ` This takes the place of what they had before: ${work(before.tasks)}, until ${fDate(before.until)}.` : ' They see the new pages in their own login.'}`);
});
r.post('/:id/stop', (req, res) => {
  run('DELETE FROM helpers WHERE cadet_id = ?', Number(req.params.id));
  res.done('/ano/helpers', 'Stopped. They can no longer add or change anything.');
});
