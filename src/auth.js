import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { all, get, run, tx } from './db.js';
import { DEMO, HTTPS } from './config.js';
import { today } from './dates.js';
import { Oops } from './layout.js';

const scrypt = promisify(crypto.scrypt);
const OPTS = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const COOKIE = 'ncc_session';
const LIFE = 7 * 24 * 3600 * 1000;
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

export async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return `${salt.toString('base64')}:${(await scrypt(pw, salt, 32, OPTS)).toString('base64')}`;
}
export async function checkPassword(pw, stored) {
  const [salt, hash] = stored.split(':').map((x) => Buffer.from(x, 'base64'));
  return crypto.timingSafeEqual(await scrypt(pw, salt, 32, OPTS), hash);
}
const dummy = await hashPassword(crypto.randomUUID());

/** A temporary password that is easy to read out and copy. */
export function tempPassword() {
  const set = 'abcdefghjkmnpqrstuvwxyz23456789';
  const part = () => Array.from({ length: 5 }, () => set[crypto.randomInt(set.length)]).join('');
  return `${part()}-${part()}`;
}
export const passwordProblem = (pw) =>
  typeof pw !== 'string' || pw.length < 10 ? 'Use at least 10 characters.'
    : pw.length > 200 ? 'Use at most 200 characters.' : null;

/** A login name for the ANO: 3 to 30 letters or numbers, starting with a letter. */
export const readUsername = (v) => {
  const name = typeof v === 'string' ? v.trim().toLowerCase() : '';
  return /^[a-z][a-z0-9._-]{2,29}$/.test(name) ? name : null;
};
/** Why the ANO cannot take this login name, or null. id is the ANO's own login, if there is one. */
export const usernameProblem = (name, id = 0) => {
  if (!name) return 'The username needs 3 to 30 letters or numbers, and starts with a letter.';
  // NCC2026-014 is a cadet's temporary ID. Taking the next free one would stop that cadet from being added.
  if (/^ncc\d{4}-/.test(name)) return 'Names like NCC2026-014 are kept for cadets. Choose another.';
  if (get('SELECT 1 FROM users WHERE username = ? AND id <> ?', name, id) || get('SELECT 1 FROM cadets WHERE reg_no = ? OR temp_id = ?', name, name)) return 'That username is already used. Choose another.';
  return null;
};

export async function login(username, password) {
  const u = get('SELECT u.*, c.active FROM users u LEFT JOIN cadets c ON c.id = u.cadet_id WHERE u.username = ? OR c.temp_id = ?', username, username);
  const ok = await checkPassword(password, u ? u.password_hash : dummy);
  return ok && u && (u.role === 'ano' || u.active) ? u : null;
}
const remember = (token, userId) => run('INSERT OR REPLACE INTO sessions VALUES (?,?,?)', sha(token), userId, Date.now() + LIFE);
export function startSession(res, userId) {
  const token = (DEMO ? `${userId}-` : '') + crypto.randomBytes(32).toString('base64url');
  run('DELETE FROM sessions WHERE expires_at < ?', Date.now());
  remember(token, userId);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: HTTPS, maxAge: LIFE, path: '/' });
}
const tokenOf = (req) => {
  const m = (req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)`));
  return m && m[1];
};
export function endSession(req, res) {
  const t = tokenOf(req);
  if (t) run('DELETE FROM sessions WHERE token_hash = ?', sha(t));
  res.clearCookie(COOKIE, { path: '/' });
}
export function setPassword(userId, hash, mustChange) {
  tx(() => {
    run('UPDATE users SET password_hash = ?, must_change = ? WHERE id = ?', hash, mustChange ? 1 : 0, userId);
    run('DELETE FROM sessions WHERE user_id = ?', userId);
  });
}
const userOf = (token) => get(`SELECT u.id, u.username, u.role, u.cadet_id, u.must_change, u.replaces, u.password_hash, c.name
  FROM sessions s JOIN users u ON u.id = s.user_id LEFT JOIN cadets c ON c.id = u.cadet_id
  WHERE s.token_hash = ? AND s.expires_at > ? AND (u.role = 'ano' OR c.active = 1)`, sha(token), Date.now());
export function loadUser(req, _res, next) {
  const t = tokenOf(req);
  req.user = t ? userOf(t) : null;
  // The online demo can run as several copies, each with its own records. The token names its user there, so a copy
  // that has not met a visitor yet lets them stay. Only the demo may do this: its passwords are public anyway.
  const id = DEMO && t && !req.user && Number(t.match(/^(\d+)-/)?.[1]);
  if (id && get('SELECT id FROM users WHERE id = ?', id)) {
    remember(t, id);
    req.user = userOf(t);
  }
  if (req.user) {
    const h = req.user.cadet_id && get('SELECT tasks, until FROM helpers WHERE cadet_id = ? AND until >= ?', req.user.cadet_id, today());
    req.user.tasks = h ? h.tasks.split(',') : [];
    req.user.until = h ? h.until : null;
  }
  next();
}
/** Someone who only looks is taken to the right page. Someone who pressed Save must hear that it was not saved. */
const guard = (allowed) => (req, res, next) => {
  const looking = req.method === 'GET' || req.method === 'HEAD';
  if (!req.user) return looking ? res.redirect('/login') : next(new Oops('Your login has ended, so this is not saved yet.', 401));
  if (req.user.must_change) return res.redirect('/password');
  if (!allowed(req.user)) return looking ? res.redirect('/') : next(new Oops('Nothing was saved, because this login may not change this. If the ANO gave you this work, the time for it is over.', 403));
  next();
};
/** The ANO, or a cadet the ANO has given one of these tasks to. */
export const may = (...tasks) => guard((u) => u.role === 'ano' || tasks.some((t) => u.tasks.includes(t)));
export const only = (role) => guard((u) => u.role === role);

/** Slow down password guessing: 8 wrong tries per account and address in 15 minutes. */
const tries = new Map();
const WINDOW = 15 * 60 * 1000;
export const limiter = {
  blocked(key) {
    const t = tries.get(key);
    return Boolean(t && t.until > Date.now() && t.n >= 8);
  },
  fail(key) {
    const now = Date.now();
    if (tries.size > 5000) for (const [k, v] of tries) if (v.until < now) tries.delete(k);
    const t = tries.get(key);
    if (t && t.until > now) t.n++;
    else tries.set(key, { n: 1, until: now + WINDOW });
  },
  clear: (key) => tries.delete(key),
};
export const hasAno = () => all("SELECT 1 FROM users WHERE role = 'ano'").length > 0;
