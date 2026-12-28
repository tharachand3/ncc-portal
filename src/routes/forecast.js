// Attendance ahead: what the planned parades can still do for each cadet, before they are held. Nothing is saved here.
import { Router } from 'express';
import { get, settings } from '../db.js';
import { html, raw } from '../html.js';
import { page, field, input, select, tag, empty, plural, figures, DIVISIONS } from '../layout.js';
import { batches } from '../rules.js';
import { today, addDays, fDate, isDate } from '../dates.js';
import { lookAhead } from '../forecast.js';
import { semester } from './plan.js';

const r = Router();
export default r;
const LAST = 400; // days ahead that can be looked at

/** What the ANO should know about one cadet, most serious first when sorted by `order`. */
function verdict(c, min) {
  if (c.must === null) return { order: 0, tone: 'bad', text: c.more ? `Needs ${plural(c.more, 'more parade')}` : `Cannot reach ${min}%`, hint: c.more ? 'Even after attending all of them' : 'Already missed too many' };
  if (!c.coming) return { order: 4, tone: 'good', text: 'Fine now', hint: 'No parade is planned ahead' };
  if (!c.must) return { order: 3, tone: 'good', text: 'Safe', hint: `Even if they miss the ${c.spare === 1 ? 'one' : c.spare} left` };
  if (!c.spare) return { order: 1, tone: 'bad', text: `Must attend all ${c.must}`, hint: 'Cannot miss any' };
  const low = c.percent !== null && c.percent < min;
  return { order: low ? 1 : 2, tone: low ? 'warn' : 'good', text: `Must attend ${c.must} of ${c.must + c.spare}`, hint: `Can miss ${c.spare}` };
}

r.get('/', (req, res) => {
  const now = today();
  const { min_attendance: min } = settings();
  const list = batches();
  const batch = list.includes(Number(req.query.batch)) ? Number(req.query.batch) : null;
  const division = ['SD', 'SW'].includes(req.query.division) ? req.query.division : '';
  // Near the end of a semester the next one is what matters, so the page looks at least four weeks ahead.
  const sem = semester();
  const next = semester(sem.next);
  const usual = sem.last < addDays(now, 28) ? next.last : sem.last;
  const asked = isDate(req.query.to) && req.query.to >= now && req.query.to <= addDays(now, LAST) ? req.query.to : usual;
  const tried = Number(req.query.extra);
  const extra = Number.isInteger(tried) && tried > 0 ? Math.min(tried, 100) : 0;
  const cadets = lookAhead({ to: asked, batch, division, extra }).map((c) => ({ ...c, v: verdict(c, min) }))
    .sort((a, b) => a.v.order - b.v.order || (b.more || 0) - (a.more || 0) || (b.must || 0) / (b.coming || 1) - (a.must || 0) / (a.coming || 1) || a.name.localeCompare(b.name));
  const count = (f) => cadets.filter(f).length;
  const most = Math.max(0, ...cadets.map((c) => c.coming - extra));
  const unmarked = get("SELECT COUNT(*) n FROM activities WHERE kind = 'parade' AND cancelled = 0 AND marked_at IS NULL AND date < ?", now).n;
  const link = (to) => `?batch=${batch || ''}&division=${division}&to=${to}&extra=${extra || ''}`;
  res.send(page(req, {
    title: 'Attendance ahead', at: '/ano/register',
    actions: html`<a class="btn" href="/ano/register">Attendance register</a><a class="btn" href="/ano/schedule/plan">Plan parades</a>`,
    body: html`<p class="lead">See each cadet's % before the parades are held. This is only a calculation: nothing here is saved, and no mark changes.</p>
    <form class="row filters">${field('Batch', select('batch', [['', 'All current batches'], ...list], batch))}${field('Division', select('division', DIVISIONS, division))}${field('Count parades till', input('to', asked, `type="date" min="${now}" max="${addDays(now, LAST)}"`))}${field('Try more parades', input('extra', extra || '', 'type="number" min="0" max="100" inputmode="numeric" placeholder="0"'))}<button class="btn">Show</button></form>
    <nav class="tabs" aria-label="Quick dates">${[sem, next].map((x) => html`<a href="${link(x.last)}" ${asked === x.last && raw('aria-current="page"')}>${x.name}</a>`)}</nav>
    <p>${most ? html`<strong>${plural(most, 'parade')}</strong> planned from today till ${fDate(asked)}` : html`No parades are planned from today till ${fDate(asked)}`}${extra > 0 && html`, and <strong>${extra} more</strong> to try`}. The limit is ${min}%. 2 to 6 counts as 2 parades.${unmarked > 0 && ` ${plural(unmarked, 'earlier parade')} without attendance ${unmarked === 1 ? 'is' : 'are'} not counted.`}</p>
    ${cadets.length ? html`${figures([[count((c) => c.v.order === 0), 'Need more parades', count((c) => c.v.order === 0) ? 'low' : ''], [count((c) => c.v.order === 1), 'Have to be careful'], [count((c) => c.v.order > 1), 'On track']])}
    <div class="scroll"><table class="ahead"><thead><tr><th class="name">Name</th><th class="n">Now</th><th class="n">If they attend all</th><th>To stay at ${min}%</th></tr></thead>
    <tbody>${cadets.map((c) => html`<tr><td class="name"><a href="/ano/cadets/${c.id}">${c.name}</a><small>${c.division}, ${c.batch}</small></td><td class="n ${c.percent !== null && c.percent < min ? 'low' : ''}" data-label="Now">${c.percent === null ? 'None yet' : `${c.percent}%`}</td><td class="n ${c.best !== null && c.best < min ? 'low' : ''}" data-label="If they attend all">${c.best === null ? '' : `${c.best}%`}</td><td>${tag(c.v.text, c.v.tone)}<small>${c.v.hint}</small></td></tr>`)}</tbody></table></div>` : empty('Add cadets first.')}`,
  }));
});
