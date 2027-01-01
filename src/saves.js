// Making sure that a save does what the person meant. Networks are slow and two people work at the same time, so:
// nothing is saved twice, nothing that someone else saved is undone, and nothing that was typed is lost.
import crypto from 'node:crypto';
import { html } from './html.js';
import { Oops } from './layout.js';
import { arr, str } from './forms.js';

const KEEP = 30 * 60 * 1000;
/** Remembers something for half an hour, in memory only. */
function shelf() {
  const m = new Map();
  return {
    get: (key) => m.get(key)?.value,
    set(key, value) {
      const now = Date.now();
      for (const [k, x] of m) if (x.until < now) m.delete(k); else break; // the oldest come first
      m.set(key, { value, until: now + KEEP });
    },
    delete: (key) => m.delete(key),
  };
}

/** Goes into every form that adds something. It gives this one copy of the form its own number. */
export const once = () => html`<input type="hidden" name="once" value="${crypto.randomUUID()}">`;

const saved = shelf(); // the form and all it holds -> a promise of where it led, or null if it was refused
const sent = shelf(); // the number of a form -> what it held when it was last saved
/** The same form with the same content is saved once. The second time only leads to the same place, with the same words. */
export async function savedOnce(req, res, next) {
  if (!req.user || !/^[0-9a-f-]{36}$/.test(req.body?.once || '')) return next();
  const h = crypto.createHash('sha256').update(JSON.stringify([req.user.id, req.originalUrl, req.body]));
  for (const f of [req.file, req.files].flat()) if (f) h.update(f.buffer);
  const key = h.digest('hex');
  const before = await saved.get(key);
  if (before) return res.done(...before);
  saved.set(key, new Promise((ok) => {
    const { done, end } = res;
    let led = null;
    res.done = (...to) => { led = to; if (!('password' in req.body)) sent.set(req.body.once, req.body); done(...to); };
    // This is when the answer is ready, not when it arrives: at a second press the browser drops the first connection, and
    // the work for it goes on. Refused, for example because a name is missing: the same form may be sent again.
    res.end = (...x) => { if (!led) saved.delete(key); ok(led); return end.apply(res, x); };
  }));
  next();
}

const pages = shelf();
/** Show a page that cannot be shown again later, such as new passwords. It has its own address for a while, so loading it again does no harm. */
export function showOnce(req, res, page) {
  const id = crypto.randomUUID();
  pages.set(`${req.user.id}/${id}`, page);
  res.done(`/ano/shown/${id}`);
}
export const shown = (req, res) => {
  const page = pages.get(`${req.user.id}/${req.params.id}`);
  if (!page) throw new Oops('New passwords are shown only for half an hour. If one was not written down, open that cadet in Cadets and press Give a new password.', 404);
  res.send(page);
};

// Two people can have the same page open, or one person can have it open twice. A form that changes something carries what
// it showed when it was opened. When it comes back, whatever was not touched keeps the value it has by then. What was
// changed on the page wins.
export const opened = (values) => html`${once()}<input type="hidden" name="was" value="${JSON.stringify(values)}">`;
/** What this same page held when it was saved before: someone saved, pressed Back and corrected something. */
export const sentBefore = (b) => sent.get(b.once);
const plain = (v) => str(String(v ?? ''), 5000);
/** `b` is what came back, `now` the values of the same boxes as they are saved now. A list, such as ticked cadets, is compared one by one. */
export function untouched(b, now) {
  let was;
  try { was = JSON.parse(b.was); } catch { /* a page without it is taken as it is */ }
  if (!was || typeof was !== 'object') return b;
  const before = sentBefore(b) || was;
  const out = { ...b };
  for (const [k, v] of Object.entries(now)) {
    if (!Object.hasOwn(was, k)) continue;
    if (Array.isArray(v)) {
      const [mine, old] = [b[k], before[k]].map((x) => arr(x ?? undefined).map(String));
      out[k] = [...new Set([...v.map(String).filter((x) => mine.includes(x) || !old.includes(x)), ...mine.filter((x) => !old.includes(x))])];
    } else if (plain(b[k]) === plain(before[k])) out[k] = String(v ?? '');
  }
  return out;
}
