import { Router } from 'express';
import { all, run, settings } from '../db.js';
import { html, raw } from '../html.js';
import { page, tag, empty, agenda, plural, Oops } from '../layout.js';
import { only, may } from '../auth.js';
import { DEMO } from '../config.js';
import { today, addDays, fDay, fDate, fSpan } from '../dates.js';
import { pointsFor } from '../rules.js';
import { homeCalendar, linksFor } from '../calendar.js';
import { dayPanel, todaysItems, nextItem, markButton } from './home.js';
import schedule from './schedule.js';
import cadets from './cadets.js';
import sheet from './sheet.js';
import helpers from './helpers.js';
import previous from './previous.js';
import handover from './handover.js';
import username from './username.js';
import campPages, { campRows, CAMP_LIST } from './camps.js';
import notices from './notices.js';
import ranks from './ranks.js';
import forecast from './forecast.js';
import setup from './settings.js';
import backups, { daysSinceDownload } from './backups.js';
import { shown } from '../saves.js';

const r = Router();
export default r;
// A helper's saves are kept in a list the ANO can read.
r.use((req, res, next) => {
  if (req.user?.role === 'cadet') {
    const done = res.done;
    res.done = (url, note) => {
      run('INSERT INTO helper_log (at, cadet_id, what) VALUES (?,?,?)', fDate(today()), req.user.cadet_id, note || '');
      done(url, note);
    };
  }
  next();
});
r.use('/schedule', schedule);
r.use('/cadets/sheet', may('names'), sheet);
r.use(only('ano'));

/** Work that is waiting, most urgent first. Each is [what, detail, button text, link]. */
function waiting(cadets) {
  const now = today();
  const jobs = [];
  const late = all('SELECT * FROM activities WHERE cancelled = 0 AND marked_at IS NULL AND date < ? ORDER BY date DESC', now);
  // One left over after three is shown as itself, not as "1 more".
  const shown = late.length === 4 ? 4 : 3;
  for (const a of late.slice(0, shown)) jobs.push([`Attendance not taken: ${fDay(a.date)}, ${fSpan(a.start, a.end)}`, a.title === 'Parade' ? '' : a.title, 'Take attendance', `/ano/schedule/${a.id}/attendance`]);
  if (late.length > shown) jobs.push([`${late.length - shown} more without attendance`, `The oldest is ${fDate(late.at(-1).date)}`, 'Open schedule', `/ano/schedule?month=${late[shown].date.slice(0, 7)}`]);
  for (const k of all(`${CAMP_LIST} WHERE k.status = 'open' GROUP BY k.id ORDER BY k.start`)) {
    if (k.end <= now) jobs.push([`${k.name} has ended`, 'Tick who attended, so they get their points', 'Record who attended', `/ano/camps/${k.id}/complete`]);
    else if (k.reply_by < now && !k.in_sd && !k.in_sw) jobs.push([`Replies are in for ${k.name}`, `${(k.yes_sd || 0) + (k.yes_sw || 0)} willing, no one selected yet`, 'Select cadets', `/ano/camps/${k.id}`]);
    else if (k.waiting > 0 && k.reply_by >= now) jobs.push([`${plural(k.waiting, 'pinned cadet')} ${k.waiting === 1 ? 'has' : 'have'} not replied for ${k.name}`, `Last day to reply is ${fDate(k.reply_by)}`, 'Open camp', `/ano/camps/${k.id}`]);
  }
  for (const b of [...new Set(cadets.filter((c) => c.year > 3).map((c) => c.batch))].sort()) jobs.push([`Batch ${b} has finished its three years`, 'Move them to Previous cadets with their certificates', 'Complete this batch', `/ano/previous/complete?batch=${b}`]);
  const awaited = cadets.filter((c) => !c.reg_no).length;
  const saved = daysSinceDownload();
  if (cadets.length && !DEMO && (saved === null || saved >= 7)) jobs.push(['Download a backup', saved === null ? 'Keep one copy of the records outside the server' : `The last one is ${saved} days old`, 'Open backups', '/ano/backups']);
  if (awaited) jobs.push([`${plural(awaited, 'cadet')} without a regimental number`, 'Fill them in when the numbers come', 'Open names sheet', '/ano/cadets/sheet']);
  return jobs;
}
r.get('/', (req, res) => {
  const now = today();
  const items = todaysItems();
  const week = all('SELECT * FROM activities WHERE cancelled = 0 AND date > ? AND date <= ? ORDER BY date, start', now, addDays(now, 7));
  const camps = all(`${CAMP_LIST} WHERE k.status = 'open' GROUP BY k.id ORDER BY k.reply_by`);
  const cadets = pointsFor({ activeOnly: true });
  const jobs = waiting(cadets);
  const need = cadets.filter((c) => c.noCamp);
  const min = settings().min_attendance;
  const low = cadets.filter((c) => c.percent !== null && c.percent < min).sort((a, b) => a.percent - b.percent);
  const div = (d) => cadets.filter((x) => x.division === d).length;
  const people = (list, info) => html`<ul class="names">${list.slice(0, 8).map((c) => html`<li><a href="/ano/cadets/${c.id}">${c.name}</a><small>${c.division}, ${c.batch}</small>${info(c)}</li>`)}</ul>`;
  // Rain, a holiday, a changed hour: today's parade can be put right from here.
  const actions = (a) => html`${a.marked > 0 && html`<span class="came"><strong>${a.came}</strong> of ${a.marked} came</span>`}${!a.cancelled && markButton(a)}
    ${!a.cancelled && html`<a class="btn quiet" href="/ano/schedule/${a.id}/edit">Change time or place</a>`}
    ${!a.marked_at && html`<form method="post" action="/ano/schedule/${a.id}/cancel" ${!a.cancelled && raw('data-confirm="Cancel this for today? Cadets will see it as cancelled. You can put it back."')}><input type="hidden" name="home" value="1"><input type="hidden" name="to" value="${a.cancelled ? 0 : 1}"><button class="btn quiet">${a.cancelled ? 'Put it back' : 'Cancel it'}</button></form>`}`;
  res.send(page(req, {
    title: 'Home', actions: html`<a class="btn" href="/ano/schedule/new?kind=event">Add event or duty</a><a class="btn" href="/ano/announcements/new">Write announcement</a><a class="btn" href="/ano/schedule/plan">Plan parades</a>`,
    body: html`${!cadets.length && html`<h2>Start here</h2><ol class="steps"><li><a href="/ano/cadets/sheet">Add the names</a> of your cadets. A number is not needed yet.</li><li><a href="/ano/schedule/plan">Plan the parades</a> for this semester.</li><li>On a parade day, open this page and take attendance.</li></ol>`}
    ${dayPanel({ items, next: nextItem(), actions, quiet: html`<a class="btn quiet" href="/ano/schedule/new?from=${now}">Add a parade today</a>`,
      side: html`<p class="strength"><span><b>${div('SD')}</b> SD</span><span><b>${div('SW')}</b> SW</span><span><b>${cadets.length}</b> cadets</span></p>` })}
    ${jobs.length > 0 && html`<section><h2>Things to do <b class="count">${jobs.length}</b></h2><ul class="lines jobs">${jobs.map(([what, detail, text, href]) => html`<li><div><strong>${what}</strong>${detail && html`<span>${detail}</span>`}</div><a class="btn small" href="${href}">${text}</a></li>`)}</ul></section>`}
    ${homeCalendar('/ano/schedule', linksFor('/ano/schedule', (k) => `/ano/camps/${k.id}`))}
    <div class="cols"><section><h2>Next 7 days</h2>${week.length ? agenda(week) : empty('Nothing scheduled.')}</section>
    <section><h2>Open camps</h2>${camps.length ? campRows(camps) : empty('No camp is open.')}</section>
    <section><h2>No camp yet <b class="count">${need.length}</b></h2>${need.length ? html`${people(need.sort((a, b) => b.year - a.year), (c) => tag(`Year ${c.year}`, c.year === 3 ? 'bad' : ''))}
      ${need.length > 8 && html`<p><a href="/ano/cadets?show=need">See all ${need.length}</a></p>`}` : empty('Everyone has been to a camp.')}</section>
    <section><h2>Attendance below ${min}% <b class="count">${low.length}</b></h2>${low.length ? html`${people(low, (c) => html`<span class="pc"><meter min="0" max="100" low="${min}" high="${min}" optimum="100" value="${c.percent}"></meter><strong>${c.percent}%</strong></span>`)}
      ${low.length > 8 && html`<p><a href="/ano/cadets?show=low">See all ${low.length}</a></p>`}` : empty('No one is below the limit.')}</section></div>`,
  }));
});
r.get('/shown/:id', shown);
r.use('/cadets', cadets);
r.use('/previous', previous);
r.use('/handover', handover);
r.use('/username', username);
r.use('/helpers', helpers);
r.use('/camps', campPages);
r.use('/announcements', notices);
r.use('/register/ahead', forecast);
r.use('/', ranks);
r.use('/settings', setup);
r.use('/backups', backups);
r.use((_req, _res, next) => next(new Oops('This page does not exist, or it was removed.', 404)));
