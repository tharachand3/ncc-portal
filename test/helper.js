import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ncc-test-'));
export const db = await import('../src/db.js');
export const auth = await import('../src/auth.js');
export const dates = await import('../src/dates.js');
export const rules = await import('../src/rules.js');
const { app } = await import('../src/app.js');

export const PW = 'test-password-1';
const hash = await auth.hashPassword(PW);
db.run("INSERT INTO users (username, password_hash, role, must_change) VALUES ('sir', ?, 'ano', 0)", hash);
let n = 0;
export function cadet(over = {}) {
  n++;
  const c = { reg_no: `TN2024${over.division || 'SD'}IA${String(n).padStart(4, '0')}`, temp_id: `NCC2024-T${n}`, name: `Cadet ${n}`, division: 'SD', batch: 2024, ...over };
  c.id = Number(db.run('INSERT INTO cadets (reg_no, temp_id, name, division, batch) VALUES (?,?,?,?,?)', c.reg_no, c.temp_id, c.name, c.division, c.batch).lastInsertRowid);
  db.run("INSERT INTO users (username, password_hash, role, cadet_id, must_change) VALUES (?,?,'cadet',?,0)", c.reg_no, hash, c.id);
  return c;
}
const server = app.listen(0);
await new Promise((ok) => { server.once('listening', ok); });
export const base = `http://localhost:${server.address().port}`;
export const stop = () => { server.closeAllConnections(); server.close(); };

/** A tiny browser: keeps cookies and sends forms. */
export async function visitor(username, password = PW) {
  let cookie = '';
  const go = async (url, opts = {}) => {
    const res = await fetch(base + url, { redirect: 'manual', ...opts, headers: { cookie, origin: base, ...opts.headers } });
    for (const c of res.headers.getSetCookie()) if (c.startsWith('ncc_session=')) cookie = c.split(';')[0];
    return res;
  };
  const v = {
    get: (url) => go(url),
    cookie: () => cookie,
    text: async (url) => (await go(url)).text(),
    /** The page a save leads to, with its message. */
    next: async (res) => {
      const note = res.headers.getSetCookie().find((c) => c.startsWith('ncc_note='))?.split(';')[0];
      return (await go(res.headers.get('location'), { headers: { cookie: [cookie, note].filter(Boolean).join('; ') } })).text();
    },
    post: (url, data = {}, headers) => {
      if (data instanceof FormData) return go(url, { method: 'POST', body: data, headers });
      const body = new URLSearchParams();
      for (const [k, x] of Object.entries(data)) for (const y of [x].flat()) body.append(k, y);
      return go(url, { method: 'POST', body, headers });
    },
  };
  if (username) v.login = await v.post('/login', { username, password });
  return v;
}
/** What a browser would send back from a page, with the changes someone makes on it. */
export function filled(page, action, changes = {}, noScript = false) {
  const form = [...page.matchAll(/<form[^>]*>[\s\S]*?<\/form>/g)].map((m) => m[0]).find((f) => f.includes(action));
  assert.ok(form, `no form with ${action}`);
  const text = (v) => v.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const at = (tag, name) => { const m = tag.match(new RegExp(`\\b${name}="([^"]*)"`)); return m && text(m[1]); };
  const out = {};
  const add = (k, v) => { if (k && (k !== 'ask' || noScript)) out[k] = k in out ? [out[k], v].flat() : v; };
  for (const [tag, kind] of form.matchAll(/<(input|select|textarea)\b[^>]*>/g)) {
    const name = at(tag, 'name');
    if (kind === 'textarea') add(name, text(form.slice(form.indexOf(tag) + tag.length).split('</textarea>')[0]));
    else if (kind === 'select') add(name, at(form.slice(form.indexOf(tag)).split('</select>')[0].match(/<option [^>]*selected[^>]*>|<option [^>]*>/g).sort((a, b) => b.includes('selected') - a.includes('selected'))[0], 'value'));
    else if (!/type="(checkbox|radio)"/.test(tag) || /\schecked/.test(tag)) add(name, at(tag, 'value') ?? '');
  }
  return { ...out, ...changes };
}
