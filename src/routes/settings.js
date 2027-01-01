import { Router } from 'express';
import { get, run, tx, settings, campChoices, pointKinds } from '../db.js';
import { html } from '../html.js';
import { page, field, input, select, plural, Oops } from '../layout.js';
import { need, int, arr } from '../forms.js';
import { opened, untouched } from '../saves.js';

const r = Router();
export default r;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const RULES = [
  ['parade_points', 'Points for one parade', 0, 100], ['event_points', 'Points for one event or duty', 0, 100],
  ['min_attendance', 'Show attendance in red below (%)', 0, 100],
  ['classes_per_semester', 'Parades planned in a semester', 1, 200, null, 'The target shown while planning parades.'],
  ['year_start_month', 'Month the academic year starts', 1, 12, MONTHS.map((m, i) => [i + 1, m]), 'Cadets move to the next year in this month.'],
];
const control = (k, value) => { const [, t, lo, hi, options] = RULES.find((x) => x[0] === k); return options ? select(k, options, value) : input(k, value, `type="number" min="${lo}" max="${hi}" required aria-label="${t}"`); };
const nameBox = (name, value, more) => input(name, value, `maxlength="80" aria-label="Name" ${more}`);
const pointsBox = (name, value, more = 'required') => input(name, value, `type="number" min="0" max="200" aria-label="Points" ${more}`);
/** A saved row reads like Parade and Event above it. Rename turns the name into a box. */
const row = (key, x) => html`<tr><td><span class="js" data-named><strong>${x.name}</strong> <button type="button" class="linkish" data-rename aria-label="Rename ${x.name}">Rename</button></span>${nameBox(`${key}_name${x.id}`, x.name, 'required class="nojs"')}</td>
  <td>${pointsBox(`${key}_points${x.id}`, x.points)}</td><td><label class="check"><input type="checkbox" name="${key}_remove" value="${x.id}"><span>Remove</span></label></td></tr>`;
/** The empty row stays hidden until the button is pressed. Without JavaScript it is always shown. */
const blank = (key, hint) => html`<tr data-blank class="nojs"><td>${nameBox(`${key}_name_new`, '', `placeholder="${hint}"`)}</td><td>${pointsBox(`${key}_points_new`, '', 'placeholder="Points"')}</td><td></td></tr>`;
const head = html`<thead><tr><th>Name</th><th>Points</th><th><span class="sr">Remove</span></th></tr></thead>`;
const more = (text) => html`<button type="button" class="btn small js" data-addrow>${text}</button>`;
const kinds = () => pointKinds().filter((k) => k.active);
/** What the boxes of this page hold. */
const boxes = () => {
  const s = settings();
  const list = (key, rows) => rows.flatMap((x) => [[`${key}_name${x.id}`, x.name], [`${key}_points${x.id}`, x.points]]);
  return Object.fromEntries([...RULES.map(([k]) => [k, s[k]]), ...list('kind', kinds()), ...list('camp', campChoices())]);
};

r.get('/', (req, res) => {
  const s = settings();
  res.send(page(req, {
    title: 'Settings',
    body: html`<p class="lead">Changes apply to current cadets straight away. Previous cadets and rank lists already issued stay as they were.</p>
    <form method="post" class="stack">${opened(boxes())}<fieldset><legend>Points for parades and events</legend>
    <p class="muted">Create your own points for anything new, such as Blood donation. Then choose it when you add an event.</p>
    <table class="stackable pointlist">${head}<tbody>
    <tr><td><strong>Parade</strong><small>For every 2 hours, so 2 to 6 gives it twice</small></td><td>${control('parade_points', s.parade_points)}</td><td></td></tr>
    <tr><td><strong>Event or duty</strong><small>For any event without its own points below</small></td><td>${control('event_points', s.event_points)}</td><td></td></tr>
    ${kinds().map((k) => row('kind', k))}
    ${blank('kind', 'Name, for example Blood donation')}</tbody></table>${more('Add new points')}</fieldset>
    <fieldset><legend>Points for camps</legend>
    <p class="muted">A cadet away at a camp is marked OD (on duty) in the parades they miss. They get the points of that camp from this list, not the parade points, and their attendance % does not drop.</p>
    <table class="stackable pointlist">${head}<tbody>
    ${campChoices().map((t) => row('camp', t))}
    ${blank('camp', 'Name of the camp type')}</tbody></table>${more('Add new camp type')}</fieldset>
    <fieldset><legend>Attendance and year</legend><div class="pair">${RULES.slice(2).map(([k, t, , , , hint]) => field(t, control(k, s[k]), hint))}</div></fieldset>
    <button class="btn primary">Save settings</button></form>
    <div class="after"><span>You log in as <strong>${req.user.username}</strong>.</span><a class="btn" href="/ano/username">Change username</a><a class="btn" href="/ano/backups">Backups</a><a class="btn" href="/ano/handover">Hand over to a new ANO</a></div>`,
  }));
});
/** Save one of the two lists: change or remove the rows that exist, then add the new ones. */
function saveList(b, key, table, rows, used, notes) {
  const remove = arr(b[`${key}_remove`]);
  for (const x of rows) {
    if (b[`${key}_name${x.id}`] === undefined) continue; // added by someone else after this page was opened
    if (!remove.includes(String(x.id))) {
      run(`UPDATE ${table} SET name = ?, points = ? WHERE id = ?`, need(b[`${key}_name${x.id}`], 'The name', 80), int(b[`${key}_points${x.id}`], `Points for ${x.name}`, 0, 200), x.id);
    } else if (used(x.id)) {
      // Points already earned must stay, so a row that was used is only taken off the list.
      run(`UPDATE ${table} SET active = 0 WHERE id = ?`, x.id);
      notes.push(`${x.name} is off the list. Points already earned with it are kept.`);
    } else {
      run(`DELETE FROM ${table} WHERE id = ?`, x.id);
      notes.push(`${x.name} removed.`);
    }
  }
  // Both boxes empty means the new row was not used.
  const points = arr(b[`${key}_points_new`]);
  arr(b[`${key}_name_new`]).forEach((n, i) => {
    if (!n.trim() && !(points[i] || '').trim()) return;
    const name = need(n, 'The name for the new points', 80);
    const p = int(points[i], `Points for ${name}`, 0, 200);
    run(`INSERT INTO ${table} (name, points) VALUES (?,?)`, name, p);
    notes.push(`${name} added with ${plural(p, 'point')}.`);
  });
}
r.post('/', (req, res) => {
  const b = untouched(req.body, boxes());
  const notes = [];
  tx(() => {
    for (const [k, t, lo, hi] of RULES) run('UPDATE settings SET value = ? WHERE key = ?', String(int(b[k], t, lo, hi)), k);
    saveList(b, 'kind', 'point_kinds', kinds(), (id) => get('SELECT 1 FROM activities WHERE point_id = ?', id), notes);
    saveList(b, 'camp', 'camp_types', campChoices(), (id) => get('SELECT 1 FROM camps WHERE type_id = ?', id) || get('SELECT 1 FROM camp_records WHERE type_id = ?', id), notes);
    if (!campChoices().length) throw new Oops('Keep at least one camp type.');
    const twice = (names) => names.map((n) => n.toLowerCase()).find((n, i, l) => l.indexOf(n) !== i);
    const same = twice(['Parade', 'Event or duty', ...kinds().map((k) => k.name)]) || twice(campChoices().map((t) => t.name));
    if (same) throw new Oops(`There are two rows called "${same}". Give each one its own name.`);
  });
  res.done('/ano/settings', ['Settings saved.', ...notes].join(' '));
});
