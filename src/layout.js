import { readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { html, raw } from './html.js';
import { DEMO } from './config.js';
import { fRange, fDate, daysInclusive, fSpan, dayParts, weekday, addDays, today } from './dates.js';
import { all, get } from './db.js';

/** An error whose message is meant for the person using the site. */
// A short fingerprint of the file is part of its address, so browsers fetch a changed file at once.
// The file's time was used before, but hosts such as Vercel give every file the same time, so old styles stayed cached.
// The fingerprint is worked out again only when the file's time changes, so editing a file locally still shows at once.
const stamps = new Map();
export const stamp = (...names) => {
  const files = names.map((f) => new URL(`../public/${f}`, import.meta.url));
  const time = files.map((f) => statSync(f).mtimeMs).join();
  const seen = stamps.get(names[0]);
  if (seen?.time === time) return seen.hash;
  const hash = createHash('sha1');
  for (const f of files) hash.update(readFileSync(f));
  const text = hash.digest('hex').slice(0, 10);
  stamps.set(names[0], { time, hash: text });
  return text;
};

/** With a status of 500 or more it is a fault of the portal and goes to the log, so those words must never hold a name. */
export class Oops extends Error {
  constructor(message, status = 400) { super(message); this.status = status; this.ours = true; }
}

const NAV = {
  ano: [['/ano', 'Home'], ['/ano/schedule', 'Schedule'], ['/ano/cadets', 'Cadets'], ['/ano/previous', 'Previous cadets'], ['/ano/camps', 'Camps'],
    ['/ano/announcements', 'Announcements'], ['/ano/register', 'Attendance register'], ['/ano/ranks', 'Points and ranks'], ['/ano/helpers', 'Helpers'], ['/ano/settings', 'Settings']],
  cadet: [['/me', 'Home'], ['/me/schedule', 'Schedule'], ['/me/attendance', 'Attendance'], ['/me/camps', 'Camps'], ['/me/profile', 'My details']],
};

/** A form that asks "are you sure" carries the question along, so that it can also be asked where the script of the page does not run. */
const ASKS = /(<form\b[^>]*\bdata-confirm="([^"]*)"[^>]*>)/g;
/** On a weak network the script of a page comes late or not at all. What it would have asked is then asked by a page of its own. */
export function askFirst(req, res, next) {
  const { ask, ...rest } = req.body;
  if (req.method !== 'POST' || !req.user || typeof ask !== 'string' || !ask) return next();
  const kept = Object.entries(rest).flatMap(([k, v]) => [v].flat().map((x) => html`<input type="hidden" name="${k}" value="${x}">`));
  res.send(page(req, {
    title: 'Are you sure?', alone: true, // without scripts the menu is open, and on a phone the question would be far below it
    body: html`<p class="lead">${ask.slice(0, 600)}</p><form method="post" action="${req.originalUrl}" class="actions">${kept}<button class="btn primary">Yes, go ahead</button><a class="btn" href="/" data-back>Go back</a></form>`,
  }));
}
/** Every password box has a frame, and the script puts a Show button into it. */
const PASSWORDS = /<input\b[^>]*\btype="password"[^>]*>/g;
export function page(req, { title, body, actions, at, alone }) {
  const u = req.user && !req.user.must_change && !alone ? req.user : null; // alone: without the menu
  const note = req.takeNote?.();
  const here = at || req.originalUrl.split('?')[0]; // `at` marks another menu item as the current one
  const lent = u && u.role === 'cadet' ? [
    (u.tasks.includes('schedule') || u.tasks.includes('attendance')) && ['/ano/schedule', u.tasks.includes('attendance') ? 'Parades and attendance' : 'Change the schedule'],
    u.tasks.includes('schedule') && ['/ano/schedule/plan', 'Plan parades'],
    u.tasks.includes('names') && ['/ano/cadets/sheet', 'Names sheet']].filter(Boolean) : [];
  const link = ([h, t]) => html`<a href="${h}" ${h === current && raw('aria-current="page"')}>${t}</a>`;
  const nav = u ? [...NAV[u.role], ...lent] : [];
  const current = nav.map((n) => n[0]).filter((h) => here === h || here.startsWith(h + '/')).sort((a, b) => b.length - a.length)[0];
  return html`<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | NCC Portal, SASTRA SRC</title>
<meta name="theme-color" content="#f5f5f7">
<link rel="icon" href="/static/icon.svg" type="image/svg+xml">
<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/static/icon-iphone-180.png">
<link rel="stylesheet" href="/static/style.css?v=${stamp('style.css')}"><script src="/static/report.js?v=${stamp('report.js')}"></script><script src="/static/app.js?v=${stamp('app.js', 'typed-dates.js', 'phone-app.js')}" type="module"></script></head>
<body class="${u ? 'app' : 'plain'}" ${req.method === 'GET' && raw('data-again')}>
<a class="skip" href="#main">Skip to content</a>
<header class="side">
  <div class="brand"><img src="/static/icon.svg" alt="" width="34" height="34"><div><strong>NCC Portal</strong><span>SASTRA SRC</span></div></div>
  ${u && html`<button class="menu-btn" type="button" aria-expanded="false" aria-controls="nav">Menu</button>
  <nav id="nav" aria-label="Main">${nav.slice(0, nav.length - lent.length).map(link)}
  ${lent.length > 0 && html`<div class="lent"><span>Given by the ANO until ${fRange(u.until, u.until)}</span>${lent.map(link)}</div>`}
  <div class="who"><span>${u.role === 'ano' ? 'ANO' : u.name}</span><a href="/password">Change password</a><a class="get-app" href="/app">Put it on your phone</a><a href="/help">Help</a>
  <form method="post" action="/logout"><button class="linkish">Log out</button></form></div></nav>`}
</header>
<main id="main">
${DEMO && html`<p class="demo no-print">Demo site. Every cadet here is made up. Not an official website of SASTRA or the NCC.</p>`}
${note && html`<p class="note no-print" role="status">${note}</p>`}
<div class="head"><h1>${title}</h1>${actions && html`<div class="actions no-print">${actions}</div>`}</div>
${body}
</main></body></html>`.toString().replace(PASSWORDS, '<span class="passbox">$&</span>').replace(ASKS, '$1<input type="hidden" name="ask" value="$2">');
}

export const field = (label, input, hint) => html`<label class="field"><span>${label}</span>${input}${hint && html`<small>${hint}</small>`}</label>`;
export const input = (name, value = '', attrs = '') => html`<input name="${name}" value="${value ?? ''}" ${raw(attrs)}>`;
export const select = (name, options, value, attrs = '') => html`<select name="${name}" ${raw(attrs)}>${options.map((o) => {
  const [v, t] = Array.isArray(o) ? o : [o, o];
  return html`<option value="${v}" ${String(v) === String(value ?? '') && raw('selected')}>${t}</option>`;
})}</select>`;
export const check = (name, value, label, on, attrs = '') => html`<label class="check"><input type="checkbox" name="${name}" value="${value}" ${on && raw('checked')} ${raw(attrs)}><span>${label}</span></label>`;
export const tag = (text, tone = '') => html`<span class="tag ${tone}">${text}</span>`;
export const empty = (text) => html`<p class="empty">${text}</p>`;
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The day as a block, so a list can be read down its left edge. */
export const dayBlock = (iso) => { const p = dayParts(iso); return html`<time class="day ${iso === today() ? 'is-today' : ''}" datetime="${iso}"><b>${p.day}</b> <span>${p.n}</span> <i>${p.month}</i></time>`; };

/** Colour for an activity: one parade, two or more parades, or an event. */
export const tone = (a) => (a.kind === 'event' ? 'ev' : a.units >= 2 ? 'two' : 'one');
/** Stripes as on a rank badge: one for each parade it counts as. */
export const stripes = (n) => html`<svg class="stripes" viewBox="0 0 18 ${3 + Math.min(n, 4) * 6}" aria-hidden="true">${Array.from({ length: Math.min(n, 4) }, (_, i) => html`<path d="M1 ${1 + i * 6}l8 5 8-5"/>`)}</svg>`;
export const slot = (a) => html`<span class="slot ${tone(a)}"><strong>${fSpan(a.start, a.end)}</strong><span>${a.kind === 'event' ? (a.point_id ? get('SELECT name FROM point_kinds WHERE id = ?', a.point_id).name : 'Event or duty') : html`${stripes(a.units)}${plural(a.units, 'parade')}`}</span></span>`;

/** Parades and events as rows: day, time, what is different about it, then actions. Weeks are set apart. */
export function agenda(list, extra = () => '') {
  let week = '';
  return html`<ul class="agenda">${list.map((a) => {
    const w = addDays(a.date, -((weekday(a.date) + 6) % 7));
    const gap = week && w !== week;
    week = w;
    const plain = a.kind === 'parade' && a.title === 'Parade';
    const forWhom = a.selected_only || a.batches || a.division ? who(a) : '';
    return html`<li id="a${a.id}" class="${a.cancelled ? 'off' : ''} ${gap ? 'newweek' : ''}">${dayBlock(a.date)}${slot(a)}<div class="what">${!plain && html`<strong>${a.title}</strong>`}${a.venue && html`<span>${a.venue}</span>`}${forWhom && html`<span>${forWhom}</span>`}${a.notes && html`<span>${a.notes}</span>`}</div>
    <div class="actions">${a.cancelled ? tag('Cancelled', 'bad') : ''}${extra(a)}</div></li>`;
  })}</ul>`;
}
/** A camp's first and last day as blocks, then what, where and the reply date. */
export const campWhen = (k) => html`<div class="when">${dayBlock(k.start)}<span>to</span>${dayBlock(k.end)}<div class="what"><strong>${plural(daysInclusive(k.start, k.end), 'day')}${k.place && `, ${k.place}`}</strong><span>${k.type_name}, ${plural(k.points, 'point')}</span></div>${k.status === 'open' && html`<div class="what"><strong>${fDate(k.reply_by)}</strong><span>Last day to reply</span></div>`}</div>`;
/** A strip of a few key figures. Each is [figure, label, tone]. */
export const figures = (list) => html`<dl class="figures">${list.filter(Boolean).map(([n, t, c]) => html`<div class="${c || ''}"><dt>${t}</dt><dd>${n}</dd></div>`)}</dl>`;

export const DIVISIONS = [['', 'SD and SW'], ['SD', 'SD only'], ['SW', 'SW only']];

/** Each camp a cadet has attended, drawn like a row of medal ribbons. */
export const ribbons = (records) => records.length
  ? html`<ul class="ribbons">${records.map((r) => html`<li class="ribbon r${((r.type_id - 1) % 6) + 1}"
    title="${r.type_name}: ${r.name}, ${fRange(r.start, r.end)}"><span class="sr">${r.type_name}: ${r.name}</span></li>`)}</ul>`
  : html`<span class="muted">None yet</span>`;

export function who(a) {
  if (a.selected_only) return 'Selected cadets';
  const div = a.division || 'SD and SW';
  return a.batches ? `${div}, batch ${a.batches.split(',').join(', ')}` : `${div}, all batches`;
}

/** What the boxes of `audience` below hold, for `opened` and `untouched`. */
export const audienceBoxes = (item, cadets) => ({ selected_only: item.selected_only ? 1 : 0, batches: (item.batches || '').split(',').filter(Boolean), division: item.division, cadets });
/** Choose who something is for: whole batches, or named cadets. */
export function audience(item, batchList, picked = new Set()) {
  const mine = (item.batches || '').split(',').filter(Boolean);
  const cadets = all('SELECT id, name, reg_no, batch, division FROM cadets WHERE active = 1 ORDER BY batch DESC, division, name');
  // Only current cadets are listed. Those who have left since are sent back unseen, so an edit does not drop them.
  const left = [...picked].filter((id) => !cadets.some((c) => c.id === id));
  return html`<fieldset data-audience><legend>Who is this for?</legend>
  <div class="row"><label class="check"><input type="radio" name="selected_only" value="0" ${!item.selected_only && raw('checked')}><span>Whole batches</span></label>
  <label class="check"><input type="radio" name="selected_only" value="1" ${Boolean(item.selected_only) && raw('checked')}><span>Selected cadets only</span></label></div>
  <div data-when="0" class="row"><div class="row">${[...new Set([...batchList, ...mine.map(Number)])].map((b) => check('batches', b, `Batch ${b}`, mine.includes(String(b))))}</div>
  ${select('division', DIVISIONS, item.division, 'aria-label="SD or SW"')}<small>Leave every batch unticked to include all of them.</small></div>
  <div data-when="1">${field('Find a cadet', html`<input type="search" data-filter="#picker" placeholder="Name, number or batch">`)}
  <div class="picker" id="picker">${cadets.map((c) => check('cadets', c.id, html`${c.name} <small>${c.division}, ${c.batch}${c.reg_no && `, ${c.reg_no}`}</small>`, picked.has(c.id)))}</div>
  ${left.length > 0 && html`<small>Also kept: ${plural(left.length, 'cadet')} who ${left.length === 1 ? 'has' : 'have'} left.</small>${left.map((id) => html`<input type="hidden" name="cadets" value="${id}">`)}`}</div>
  </fieldset>`;
}
