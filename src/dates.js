import { TIME_ZONE } from './config.js';

export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(new Date());

/** A day from 1900 to 2100. Anything outside is a slip of the finger, and day sums go wrong at the ends of the calendar. */
export function isDate(s) {
  if (!/^(19\d\d|20\d\d|2100)-\d{2}-\d{2}$/.test(s || '')) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(+d) && d.toISOString().slice(0, 10) === s;
}
/** A date box where only "26" was typed for the year sends 0026. That is 2026, or 1998 for 98. */
export function fullDate(v) {
  const m = /^00(\d\d)(-\d\d-\d\d)$/.exec(v || '');
  if (!m) return v;
  const y = 2000 + Number(m[1]);
  return `${y > Number(today().slice(0, 4)) + 10 ? y - 100 : y}${m[2]}`;
}
/** A month in the address, like 2026-12. Years outside 2000 to 2099 are not real here, and day sums go wrong at the ends of the calendar. */
export const isMonth = (s) => /^20\d\d-(0[1-9]|1[0-2])$/.test(s || '');
export const isTime = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s || '');

export function addDays(iso, n) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const weekday = (iso) => new Date(iso + 'T00:00:00Z').getUTCDay();

/** Days from start to end, counting both. */
export const daysInclusive = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1;

const fmt = (opts) => {
  const f = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', ...opts });
  return (iso) => (iso ? f.format(new Date(iso.slice(0, 10) + 'T00:00:00Z')) : '');
};
export const fDate = fmt({ day: 'numeric', month: 'short', year: 'numeric' });
export const fDay = fmt({ weekday: 'short', day: 'numeric', month: 'short' });
const fmtDay = fmt({ weekday: 'short' });
const fmtMon = fmt({ month: 'short' });
export const fMonth = fmt({ month: 'long', year: 'numeric' });
export const fRange = (a, b) => (a === b ? fDate(a) : `${fDate(a)} to ${fDate(b)}`);

export function fTime(t) {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''} ${h < 12 ? 'am' : 'pm'}`;
}
export const fTimes = (a, b) => `${fTime(a)} to ${fTime(b)}`;

/** "4 to 6 pm", or "11 am to 1 pm" when the two halves of the day differ. */
export function fSpan(a, b) {
  const same = (a < '12') === (b < '12');
  return `${same ? fTime(a).replace(/ [ap]m$/, '') : fTime(a)} to ${fTime(b)}`;
}
export const dayParts = (iso) => ({ day: fmtDay(iso), n: Number(iso.slice(8)), month: fmtMon(iso) });

/** One parade is two hours: 4 to 6 pm is 1, 2 to 6 pm is 2. */
export function classesFor(start, end) {
  const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  return Math.max(1, Math.round((mins(end) - mins(start)) / 120));
}
