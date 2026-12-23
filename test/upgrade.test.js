import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

test('records from the first version are kept, and leave becomes absent', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ncc-old-'));
  const old = new DatabaseSync(path.join(dir, 'ncc.db'));
  old.exec(`CREATE TABLE cadets (id INTEGER PRIMARY KEY, reg_no TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL, division TEXT NOT NULL, batch INTEGER NOT NULL, rank TEXT NOT NULL DEFAULT 'CDT', active INTEGER NOT NULL DEFAULT 1,
      roll_no TEXT, course TEXT, phone TEXT, email TEXT, dob TEXT, blood_group TEXT, guardian_name TEXT, guardian_phone TEXT, address TEXT, notes TEXT);
    CREATE TABLE activities (id INTEGER PRIMARY KEY, date TEXT);
    CREATE TABLE attendance (activity_id INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE, cadet_id INTEGER NOT NULL REFERENCES cadets(id) ON DELETE CASCADE, status TEXT NOT NULL CHECK (status IN ('P','A','L')), PRIMARY KEY (activity_id, cadet_id)) WITHOUT ROWID;
    CREATE TABLE documents (id INTEGER PRIMARY KEY, cadet_id INTEGER NOT NULL REFERENCES cadets(id) ON DELETE CASCADE, title TEXT);
    INSERT INTO cadets (id, reg_no, name, division, batch, course) VALUES (5,'TN2024SDIA0001','One','SD',2024,'CSE'),(9,'TN2024SWIA0002','Two','SW',2024,'ECE');
    INSERT INTO activities VALUES (1,'2025-01-01'); INSERT INTO attendance VALUES (1,5,'P'),(1,9,'L'); INSERT INTO documents VALUES (1,9,'Medical');`);
  old.close();
  process.env.DATA_DIR = dir;
  const { all, get } = await import('../src/db.js');
  assert.deepEqual(all('SELECT id, reg_no, temp_id, course FROM cadets ORDER BY id').map((c) => Object.values(c)), [[5, 'TN2024SDIA0001', 'NCC2024-001', 'CSE'], [9, 'TN2024SWIA0002', 'NCC2024-002', 'ECE']]);
  assert.deepEqual(all('SELECT status FROM attendance ORDER BY cadet_id').map((x) => x.status), ['P', 'A']);
  assert.equal(get('SELECT COUNT(*) n FROM documents').n, 1);
  assert.equal(all('PRAGMA foreign_key_check').length, 0);
  assert.equal(get('PRAGMA foreign_keys').foreign_keys, 1);
  assert.ok(fs.existsSync(path.join(dir, 'ncc-before-v2.db')));
});
