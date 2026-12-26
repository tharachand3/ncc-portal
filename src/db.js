import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import { DATA_DIR, DB_VERSION as VERSION } from './config.js';
import { finishRestore, beforeUpdate, snapshot } from './backups.js';

finishRestore();
const conn = new DatabaseSync(path.join(DATA_DIR, 'ncc.db'));
// An older version of the code must not write to records it does not understand.
if (conn.prepare('PRAGMA user_version').get().user_version > VERSION) throw new Error('These records were made by a newer version of the portal. Start that version, or put back an earlier copy from the backups folder.');
beforeUpdate(conn);

const CADETS = `(
  id INTEGER PRIMARY KEY,
  reg_no TEXT UNIQUE COLLATE NOCASE, -- empty until the battalion issues it
  temp_id TEXT UNIQUE COLLATE NOCASE, -- the cadet's login until then, and it keeps working afterwards
  name TEXT NOT NULL,
  division TEXT NOT NULL CHECK (division IN ('SD','SW')),
  batch INTEGER NOT NULL,
  rank TEXT NOT NULL DEFAULT 'CDT',
  active INTEGER NOT NULL DEFAULT 1,
  roll_no TEXT, course TEXT, section TEXT, phone TEXT, email TEXT, dob TEXT, blood_group TEXT,
  guardian_name TEXT, guardian_phone TEXT, address TEXT, notes TEXT
)`;
// P present, A absent, OD on duty (at a camp or other NCC duty)
const ATTENDANCE = `(
  activity_id INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  cadet_id INTEGER NOT NULL REFERENCES cadets(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('P','A','OD')),
  PRIMARY KEY (activity_id, cadet_id)
) WITHOUT ROWID`;

function upgrade() {
  const from = conn.prepare('PRAGMA user_version').get().user_version || 1;
  if (!conn.prepare("SELECT 1 FROM sqlite_master WHERE name = 'cadets'").get() || from >= VERSION) return;
  const copy = path.join(DATA_DIR, `ncc-before-v${VERSION}.db`);
  if (!fs.existsSync(copy)) conn.prepare('VACUUM INTO ?').run(copy);
  conn.exec(`PRAGMA foreign_keys = OFF; BEGIN IMMEDIATE;
    CREATE TABLE cadets_new ${CADETS};
    INSERT INTO cadets_new (id, reg_no, temp_id, name, division, batch, rank, active, roll_no, course, phone, email, dob, blood_group, guardian_name, guardian_phone, address, notes)
      SELECT id, reg_no, 'NCC' || batch || '-' || printf('%03d', row_number() OVER (PARTITION BY batch ORDER BY id)), name, division, batch, rank, active, roll_no, course, phone, email, dob, blood_group, guardian_name, guardian_phone, address, notes FROM cadets;
    DROP TABLE cadets; ALTER TABLE cadets_new RENAME TO cadets;
    CREATE TABLE attendance_new ${ATTENDANCE};
    INSERT INTO attendance_new SELECT activity_id, cadet_id, CASE status WHEN 'L' THEN 'A' ELSE status END FROM attendance;
    DROP TABLE attendance; ALTER TABLE attendance_new RENAME TO attendance;
    COMMIT; PRAGMA foreign_keys = ON;`);
  console.log(`Records upgraded. The earlier copy is in ${copy}`);
}
upgrade();

conn.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
-- Small facts the portal keeps about itself, such as the day of the last downloaded backup.
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS cadets ${CADETS};

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('ano','cadet')),
  cadet_id INTEGER UNIQUE REFERENCES cadets(id) ON DELETE CASCADE,
  must_change INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

-- Parades and events. batches is a comma list, empty means every batch.
CREATE TABLE IF NOT EXISTS activities (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('parade','event')),
  title TEXT NOT NULL,
  date TEXT NOT NULL,
  start TEXT NOT NULL,
  end TEXT NOT NULL,
  units INTEGER NOT NULL DEFAULT 1,
  venue TEXT, notes TEXT,
  batches TEXT NOT NULL DEFAULT '',
  division TEXT NOT NULL DEFAULT '',
  selected_only INTEGER NOT NULL DEFAULT 0,
  cancelled INTEGER NOT NULL DEFAULT 0,
  marked_at TEXT
);
CREATE INDEX IF NOT EXISTS activities_date ON activities(date);
CREATE TABLE IF NOT EXISTS activity_cadets (
  activity_id INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  cadet_id INTEGER NOT NULL REFERENCES cadets(id) ON DELETE CASCADE,
  PRIMARY KEY (activity_id, cadet_id)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS attendance ${ATTENDANCE};
CREATE INDEX IF NOT EXISTS attendance_cadet ON attendance(cadet_id);

-- Totals from paper records kept before the portal was used.
CREATE TABLE IF NOT EXISTS earlier_totals (
  cadet_id INTEGER NOT NULL REFERENCES cadets(id) ON DELETE CASCADE,
  year INTEGER NOT NULL CHECK (year BETWEEN 1 AND 3),
  parades INTEGER NOT NULL DEFAULT 0,
  events INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (cadet_id, year)
) WITHOUT ROWID;

-- Work the ANO has handed to a cadet for a while. tasks is a comma list.
CREATE TABLE IF NOT EXISTS helpers (
  cadet_id INTEGER PRIMARY KEY REFERENCES cadets(id) ON DELETE CASCADE,
  tasks TEXT NOT NULL,
  until TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS helper_log (
  id INTEGER PRIMARY KEY, at TEXT NOT NULL,
  cadet_id INTEGER NOT NULL REFERENCES cadets(id) ON DELETE CASCADE,
  what TEXT NOT NULL
);

-- Points the ANO names himself, for example Blood donation. An event can use one of these instead of the usual event points.
CREATE TABLE IF NOT EXISTS point_kinds (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  points INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS camp_types (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  points INTEGER NOT NULL,
  counts INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS camps (
  id INTEGER PRIMARY KEY,
  type_id INTEGER NOT NULL REFERENCES camp_types(id),
  name TEXT NOT NULL,
  place TEXT,
  start TEXT NOT NULL,
  end TEXT NOT NULL,
  reply_by TEXT NOT NULL,
  seats_sd INTEGER NOT NULL DEFAULT 0,
  seats_sw INTEGER NOT NULL DEFAULT 0,
  batches TEXT NOT NULL DEFAULT '',
  details TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','completed','cancelled'))
);
-- One row per cadet who is pinned, has answered, or has been selected.
CREATE TABLE IF NOT EXISTS camp_replies (
  camp_id INTEGER NOT NULL REFERENCES camps(id) ON DELETE CASCADE,
  cadet_id INTEGER NOT NULL REFERENCES cadets(id) ON DELETE CASCADE,
  pin TEXT CHECK (pin IN ('last','should')),
  pin_note TEXT,
  answer TEXT CHECK (answer IN ('yes','no')),
  reason TEXT,
  answered_at TEXT,
  selection TEXT CHECK (selection IN ('selected','reserve')),
  PRIMARY KEY (camp_id, cadet_id)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS camp_records (
  id INTEGER PRIMARY KEY,
  cadet_id INTEGER NOT NULL REFERENCES cadets(id) ON DELETE CASCADE,
  type_id INTEGER NOT NULL REFERENCES camp_types(id),
  camp_id INTEGER REFERENCES camps(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  place TEXT,
  start TEXT NOT NULL,
  end TEXT NOT NULL,
  UNIQUE (cadet_id, camp_id)
);
CREATE INDEX IF NOT EXISTS camp_records_cadet ON camp_records(cadet_id);

CREATE TABLE IF NOT EXISTS announcements (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  pinned INTEGER NOT NULL DEFAULT 0,
  batches TEXT NOT NULL DEFAULT '',
  division TEXT NOT NULL DEFAULT '',
  selected_only INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS announcement_cadets (
  announcement_id INTEGER NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  cadet_id INTEGER NOT NULL REFERENCES cadets(id) ON DELETE CASCADE,
  PRIMARY KEY (announcement_id, cadet_id)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY,
  cadet_id INTEGER NOT NULL REFERENCES cadets(id) ON DELETE CASCADE,
  title TEXT NOT NULL, filename TEXT NOT NULL, stored TEXT NOT NULL,
  size INTEGER NOT NULL, uploaded_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS photos (
  id INTEGER PRIMARY KEY,
  record_id INTEGER NOT NULL REFERENCES camp_records(id) ON DELETE CASCADE,
  stored TEXT NOT NULL, mime TEXT NOT NULL, caption TEXT
);

-- Anything worth remembering about a cadet, for example Best cadet.
CREATE TABLE IF NOT EXISTS achievements (
  id INTEGER PRIMARY KEY,
  cadet_id INTEGER NOT NULL REFERENCES cadets(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  year INTEGER
);
CREATE INDEX IF NOT EXISTS achievements_cadet ON achievements(cadet_id);

-- Details that have no box of their own, under a name the ANO chooses.
CREATE TABLE IF NOT EXISTS cadet_extras (
  id INTEGER PRIMARY KEY,
  cadet_id INTEGER NOT NULL REFERENCES cadets(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  value TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS cadet_extras_cadet ON cadet_extras(cadet_id);

-- rows is a frozen JSON copy, so issued lists never change.
CREATE TABLE IF NOT EXISTS rank_lists (
  id INTEGER PRIMARY KEY,
  batch INTEGER NOT NULL,
  as_of TEXT NOT NULL,
  issued_on TEXT NOT NULL,
  rows TEXT NOT NULL
);
`);

conn.exec(`PRAGMA user_version = ${VERSION}`);

/** Copy the records now. See backups.js for the kinds. */
export const backup = (kind) => snapshot(conn, kind);

const cache = new Map();
const prep = (sql) => {
  if (!cache.has(sql)) cache.set(sql, conn.prepare(sql));
  return cache.get(sql);
};
export const all = (sql, ...p) => prep(sql).all(...p);
export const get = (sql, ...p) => prep(sql).get(...p);
export const run = (sql, ...p) => prep(sql).run(...p);

let depth = 0;
/** Run synchronous work so that it all succeeds or none of it does. */
export function tx(fn) {
  if (depth) return fn();
  conn.exec('BEGIN IMMEDIATE');
  depth++;
  try {
    const r = fn();
    conn.exec('COMMIT');
    return r;
  } catch (e) {
    conn.exec('ROLLBACK');
    throw e;
  } finally {
    depth--;
  }
}

// Added after version 2. It is only a new empty column, so older records need no other change.
if (!all('PRAGMA table_info(activities)').some((c) => c.name === 'point_id')) run('ALTER TABLE activities ADD COLUMN point_id INTEGER REFERENCES point_kinds(id)');
const hasColumn = (table, name) => all(`PRAGMA table_info(${table})`).some((c) => c.name === name);
if (!hasColumn('cadets', 'left_why')) {
  run('ALTER TABLE cadets ADD COLUMN left_why TEXT'); // completed or left, for cadets who are not current
  run('ALTER TABLE cadets ADD COLUMN left_on TEXT');
  run('ALTER TABLE cadets ADD COLUMN certificate TEXT');
  run('ALTER TABLE cadets ADD COLUMN final_rules TEXT'); // the point rules on the day they finished, as JSON
  run("UPDATE cadets SET left_why = 'left' WHERE active = 0");
}
// 1 for a new ANO's login that closes the earlier ANO's login at first use.
if (!hasColumn('users', 'replaces')) run('ALTER TABLE users ADD COLUMN replaces INTEGER NOT NULL DEFAULT 0');
export const pointKinds = () => all('SELECT * FROM point_kinds ORDER BY id');

const DEFAULTS = {
  parade_points: 1, event_points: 1, year_start_month: 6,
  min_attendance: 75, classes_per_semester: 20,
};
for (const [k, v] of Object.entries(DEFAULTS)) run('INSERT OR IGNORE INTO settings VALUES (?,?)', k, String(v));
export const settings = () =>
  Object.fromEntries(all('SELECT key, value FROM settings').map((r) => [r.key, Number(r.value)]));

export const getMeta = (key) => get('SELECT value FROM meta WHERE key = ?', key)?.value ?? null;
export const setMeta = (key, value) => run('INSERT OR REPLACE INTO meta VALUES (?,?)', key, String(value));

if (!get('SELECT 1 FROM camp_types')) {
  const add = (...v) => run('INSERT INTO camp_types (name, points) VALUES (?,?)', ...v);
  add('CATC', 10);
  add('NIC / BLC / TSC selection / Trek', 12);
  add('Other state / AAC / IGC / Adventure', 15);
  add('Cadre', 5);
}
if (!all('PRAGMA table_info(camp_types)').some((c) => c.name === 'active')) run('ALTER TABLE camp_types ADD COLUMN active INTEGER NOT NULL DEFAULT 1');
export const campTypes = () => all('SELECT * FROM camp_types ORDER BY id');
/** The types that can be chosen now. `current` keeps the type an existing camp already has. */
export const campChoices = (current) => campTypes().filter((t) => t.active || t.id === current);
