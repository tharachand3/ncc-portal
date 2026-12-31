// Reading and checking form values.
import { Oops } from './layout.js';
import { isDate, isTime, fullDate } from './dates.js';

export const str = (v, max = 200) => (typeof v === 'string' ? v.replace(/\r\n/g, '\n').trim().slice(0, max) : '');
export const arr = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
export const ids = (v) => [...new Set(arr(v).map(Number).filter(Number.isInteger))];
export function need(v, label, max) {
  const s = str(v, max);
  if (!s) throw new Oops(`${label} is missing. Fill it in and save again.`);
  return s;
}
export function int(v, label, min, max) {
  const n = Number(v);
  if (str(v) === '' || !Number.isInteger(n) || n < min || n > max) throw new Oops(`${label} must be a whole number from ${min} to ${max}.`);
  return n;
}
export function date(v, label) {
  const day = fullDate(v);
  if (!isDate(day)) throw new Oops(`${label} needs a valid date.`);
  return day;
}
export function times(start, end) {
  if (!isTime(start) || !isTime(end)) throw new Oops('Enter both a start and an end time.');
  if (end <= start) throw new Oops('The end time must be after the start time.');
  return [start, end];
}
export function oneOf(v, list, label) {
  if (!list.includes(v)) throw new Oops(`Choose a valid ${label}.`);
  return v;
}
/** `chosen` is used for an item that exists already, see editCadets. */
export function readAudience(b, chosen = ids(b.cadets)) {
  const selected = b.selected_only === '1';
  const cadets = selected ? chosen : [];
  if (selected && !cadets.length) throw new Oops('Choose at least one cadet, or pick whole batches.');
  return {
    selected: selected ? 1 : 0, cadets,
    batches: selected ? '' : ids(b.batches).join(','),
    division: selected ? '' : oneOf(b.division ?? '', ['', 'SD', 'SW'], 'division'),
  };
}
/** The cadets an item is kept for after an edit. The page lists only current cadets, so those who have left stay on it untouched. */
export function editCadets(b, now, listed) {
  const mine = ids(b.cadets);
  const removed = new Set(listed.filter((c) => !mine.includes(c)));
  return [...new Set([...now.filter((c) => !removed.has(c)), ...mine])];
}
export const readBatches = (b) => ids(b.batches).join(',');
