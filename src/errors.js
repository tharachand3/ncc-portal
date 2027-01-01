// When something breaks, one line goes to the server's log, and whoever met it sees a short code that leads to that line.
// The line says where it broke, never about whom: no name, no login, nothing that someone typed. The log is kept by the
// hosting company and read by others than the ANO. docs/errors.md explains each part of the line.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { APP_VERSION } from './config.js';

/** Five letters that can be read out on the phone. Those that look alike (0 O, 1 I L) are left out. */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newRef = () => Array.from({ length: 5 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('');
export const isRef = (v) => typeof v === 'string' && /^[A-HJKMNP-Z2-9]{5}$/.test(v);

/** The words of the portal's own addresses. Any other word in an address is written as :other, because a visitor can put anything there. */
export const KNOWN_PAGES = new Set(`ano me login logout password demo setup app help problem test health sw.js manifest.webmanifest static font
  schedule plan calendar new edit attendance cancel delete cadets sheet logins import template.xlsx template-old.xlsx earlier camps documents documents.zip
  end return certificate achievements extras previous add complete certificates undo handover username helpers stop mark announcements
  ranks register ahead settings backups download restore upload shown photos profile`.split(/\s+/));
/** An address as the log may show it: `GET /ano/cadets/:id/edit`. */
export const pageName = (method, url) => `${method} ${String(url).split('?')[0].split('/').slice(0, 9).map((w) => (!w || KNOWN_PAGES.has(w) ? w : /^\d+$/.test(w) ? ':id' : ':other')).join('/')}`.trim();

/** Messages that say what broke and cannot hold anything a person typed. All others are left out; the place is enough to find them. */
const SAFE = [/^Cannot (read|set) properties of (null|undefined) \((reading|setting) '[\w$]+'\)$/, /^[\w$.]+ is not (a function|a constructor|defined|iterable)$/,
  /^(UNIQUE|NOT NULL|CHECK|FOREIGN KEY) constraint failed(: [\w., ]+)?$/, /^no such (table|column): [\w.]+$/,
  /^(database is locked|database or disk is full|database disk image is malformed|disk I\/O error|attempt to write a readonly database)$/];
/** The portal's own files in a stack trace, innermost first. */
const places = (stack) => [...String(stack ?? '').matchAll(/^\s+at .*?[\\/]((?:src|scripts|api)[\\/][\w\\/.-]+\.js):(\d+)/gm)].map((m) => `${m[1].replaceAll('\\', '/')}:${m[2]}`).slice(0, 3).join(' < ');
const word = (v, other) => (typeof v === 'string' && /^\w{2,40}$/.test(v) ? v : other);
const now = () => `${new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 19)}+05:30`;

function write(x) {
  const ref = newRef();
  const message = `Portal error ${ref}: ${[x.kind, x.what].filter(Boolean).join(', ')}${x.where && ` at ${x.where.split(' < ')[0]}`}${x.page && `, on ${x.page}`}`;
  console.error(JSON.stringify({ level: 'error', message, event: 'portal_error', ref, time: now(), ...x, version: APP_VERSION.slice(0, 7) }));
  return ref;
}
/** Log a fault and get its code. `page` comes from pageName, `who` is ano, helper, cadet or empty. `start` keeps every word: nobody has typed anything yet. */
export function logError(err, { page = '', status = 0, who = '', start = false } = {}) {
  const e = err ?? {};
  const text = typeof e.message === 'string' ? e.message : '';
  return write({
    side: 'server', page, status, who, kind: word(e.name, 'Error'), code: word(e.code, ''),
    what: start || e.ours || SAFE.some((x) => x.test(text)) ? text.replace(/\s+/g, ' ').slice(0, 300) : '', where: places(e.stack),
  });
}
export const roleOf = (user) => (!user ? '' : user.role === 'ano' ? 'ano' : user.tasks?.length ? 'helper' : 'cadet');
/** The ANO sends one to see that the alert arrives. */
export const testAlert = () => write({ side: 'server', page: '', status: 0, who: 'ano', kind: 'TestAlert', code: '', what: 'This is only a test', where: '', test: true });

const SCRIPTS = new Set(fs.readdirSync(new URL('../public/', import.meta.url)).filter((f) => f.endsWith('.js')));
const KINDS = ['Error', 'TypeError', 'ReferenceError', 'RangeError', 'SyntaxError', 'DOMException'];
const HOUR = 3600000;
const MOST = 30; // lines from browsers in an hour
const seen = new Map();
let since = 0;
let lines = 0;
/** A script broke in someone's browser. Anyone can send anything here, so only a known file, numbers and known words are taken. */
export function browserError({ kind, file, line, column, page }, who) {
  const place = [line, column].map(Number);
  if (!SCRIPTS.has(file) || !place.every((n) => Number.isInteger(n) && n >= 0 && n < 100000)) return '';
  const time = Date.now();
  if (time - since > HOUR) { since = time; lines = 0; seen.clear(); }
  const x = { side: 'browser', page: pageName('', page), status: 0, who, kind: KINDS.includes(kind) ? kind : 'Error', code: '', what: '', where: `public/${file}:${place.join(':')}` };
  const key = `${x.where} ${x.page}`;
  if (!seen.has(key)) {
    if (lines > MOST) return '';
    lines++;
    seen.set(key, write(lines > MOST ? { ...x, page: '', who: '', kind: 'TooManyBrowserErrors', where: '' } : x));
  }
  return seen.get(key);
}

/** A fault outside any page. The state is unknown then, so the portal stops, and the host starts it again. `open` says whether people are let in already. */
export function watchProcess(open = () => true) {
  for (const event of ['uncaughtException', 'unhandledRejection']) process.on(event, (e) => { logError(e, { page: open() ? 'outside a page' : 'the start', start: !open() }); process.exit(1); });
}
