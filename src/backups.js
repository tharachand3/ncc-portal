// Copies of the records, and putting one back.
// A copy is a folder with the database and every uploaded file. An uploaded file never changes, so the copy points to
// the same bytes on the disk (a hard link) and takes almost no extra room. It stays safe even if the original is deleted.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { logError } from './errors.js';
import { DATA_DIR, FILES_DIR, DB_VERSION, APP_VERSION } from './config.js';

export const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
const LIVE = path.join(DATA_DIR, 'ncc.db');
const NEXT = path.join(DATA_DIR, 'ncc-next.db');
const RUN_BY = path.join(DATA_DIR, 'version.txt');
/** How many of each kind to keep. The oldest go first. */
const KEEP = { daily: 14, update: 5, restore: 3, download: 2, asked: 5 };
const NAME = /^(\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z)-(daily|update|restore|download|asked)$/;
const FILE = /^[0-9a-f-]{36}$/;

/** Copies that someone is downloading now. They are not cleared away until that is finished. */
export const inUse = new Set();
const share = (from, to) => { try { fs.linkSync(from, to); } catch { fs.copyFileSync(from, to); } };
const timeOf = (stamp) => new Date(stamp.replace(/T(\d\d)-(\d\d)-(\d\d)-/, 'T$1:$2:$3.'));

/** Every copy on the server, newest first. */
export const list = () => (fs.existsSync(BACKUPS_DIR) ? fs.readdirSync(BACKUPS_DIR) : []).map((id) => {
  const m = id.match(NAME);
  return m && { id, kind: m[2], at: timeOf(m[1]), size: fs.statSync(path.join(BACKUPS_DIR, id, 'ncc.db')).size };
}).filter(Boolean).sort((a, b) => b.at - a.at);
export const find = (id) => list().find((b) => b.id === id);
export const folder = (b) => path.join(BACKUPS_DIR, b.id);

/** Copy everything as it is now. Safe while people are using the portal. */
export function snapshot(conn, kind) {
  const id = `${new Date().toISOString().replace(/[:.]/g, '-')}-${kind}`;
  const part = path.join(BACKUPS_DIR, `${id}.part`);
  // Clear away a copy that was cut off half way.
  if (fs.existsSync(BACKUPS_DIR)) for (const f of fs.readdirSync(BACKUPS_DIR)) if (f.endsWith('.part')) fs.rmSync(path.join(BACKUPS_DIR, f), { recursive: true });
  fs.mkdirSync(path.join(part, 'files'), { recursive: true });
  conn.prepare('VACUUM INTO ?').run(path.join(part, 'ncc.db'));
  for (const f of fs.readdirSync(FILES_DIR)) share(path.join(FILES_DIR, f), path.join(part, 'files', f));
  fs.renameSync(part, path.join(BACKUPS_DIR, id)); // it gets its name only when it is complete
  for (const old of list().filter((b) => b.kind === kind).slice(KEEP[kind]).filter((b) => !inUse.has(b.id))) fs.rmSync(folder(old), { recursive: true });
  return find(id);
}

/** What is wrong with a database someone wants to put back, or null when it is fine. */
export function problemWith(file) {
  let conn;
  try {
    conn = new DatabaseSync(file, { readOnly: true });
    if (conn.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') return 'This copy is damaged.';
    if (conn.prepare('PRAGMA user_version').get().user_version > DB_VERSION) return 'This copy was made by a newer version of the portal.';
    if (!conn.prepare("SELECT 1 FROM users WHERE role = 'ano'").get()) return 'This copy has no ANO in it.';
    conn.prepare('SELECT COUNT(*) FROM cadets').get();
    return null;
  } catch { return 'This is not a copy of the portal’s records.'; } finally { conn?.close(); }
}

/** Get a copy ready. It takes the place of the present records when the portal starts again. */
export function stage(dir) {
  const from = path.join(dir, 'files');
  // Files are only added, never replaced, so the present records keep working until the switch.
  if (fs.existsSync(from)) {
    for (const f of fs.readdirSync(from).filter((x) => FILE.test(x))) if (!fs.existsSync(path.join(FILES_DIR, f))) share(path.join(from, f), path.join(FILES_DIR, f));
  }
  const part = `${NEXT}.part`;
  fs.copyFileSync(path.join(dir, 'ncc.db'), part);
  const conn = new DatabaseSync(part);
  conn.exec('DELETE FROM sessions'); // everyone logs in again
  conn.close();
  fs.renameSync(part, NEXT);
}
/** Called before the database is opened. Can be repeated safely if the server stops half way. */
export function finishRestore() {
  if (!fs.existsSync(NEXT)) return;
  for (const end of ['-wal', '-shm']) fs.rmSync(LIVE + end, { force: true });
  fs.renameSync(NEXT, LIVE);
  console.log('An earlier copy of the records was put back.');
}

/** Keep a copy from just before a new version of the portal touches the records. */
export function beforeUpdate(conn) {
  const last = fs.existsSync(RUN_BY) ? fs.readFileSync(RUN_BY, 'utf8') : null;
  if (last === APP_VERSION) return;
  try {
    if (conn.prepare("SELECT 1 FROM sqlite_master WHERE name = 'cadets'").get()) console.log(`A new version is starting. The records were copied first, to ${snapshot(conn, 'update').id}.`);
    fs.writeFileSync(RUN_BY, APP_VERSION);
  } catch (e) { logError(e, { page: 'the copy before an update' }); } // still let people in
}
