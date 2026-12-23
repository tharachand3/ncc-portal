import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { db, dates, rules, cadet, stop } from './helper.js';

after(stop);

test('two hours is one class and four hours is two', () => {
  assert.equal(dates.classesFor('16:00', '18:00'), 1);
  assert.equal(dates.classesFor('14:00', '18:00'), 2);
});
test('training year changes when the academic year starts', () => {
  assert.equal(rules.trainingYear(2024, '2024-07-01', 6), 1);
  assert.equal(rules.trainingYear(2024, '2025-05-31', 6), 1);
  assert.equal(rules.trainingYear(2024, '2025-06-01', 6), 2);
  assert.equal(rules.trainingYear(2024, '2026-10-14', 6), 3);
});

// Counts from the ANO's real rank sheet, without names.
// [e1, p1, e2, p2, e3, p3], [CATC, NIC, other, cadre], parade points, camp points, total
const SHEET = [
  [[7, 34, 23, 27, 10, 28], [7, 0, 0, 1], 129, 75, 204], [[11, 33, 23, 26, 12, 24], [3, 1, 1, 1], 129, 62, 191],
  [[6, 30, 18, 14, 13, 27], [4, 2, 0, 0], 108, 64, 172], [[7, 34, 21, 35, 6, 26], [3, 0, 0, 0], 129, 30, 159],
  [[6, 34, 18, 32, 12, 28], [2, 0, 0, 1], 130, 25, 155], [[9, 29, 23, 29, 10, 28], [2, 0, 0, 1], 128, 25, 153],
  [[5, 31, 21, 32, 12, 26], [2, 0, 0, 1], 127, 25, 152], [[5, 31, 17, 32, 8, 27], [2, 0, 0, 1], 120, 25, 145],
  [[7, 32, 14, 24, 12, 24], [1, 0, 1, 1], 113, 30, 143], [[9, 28, 15, 29, 13, 25], [2, 0, 0, 0], 119, 20, 139],
  [[7, 32, 18, 32, 8, 19], [2, 0, 0, 0], 116, 20, 136], [[8, 27, 13, 26, 14, 18], [1, 0, 0, 0], 106, 10, 116],
  [[7, 26, 14, 23, 9, 15], [1, 1, 0, 0], 94, 22, 116], [[6, 24, 14, 24, 13, 25], [1, 0, 0, 0], 106, 10, 116],
  [[7, 27, 17, 23, 7, 15], [1, 0, 0, 0], 96, 10, 106],
];
test('totals match all 15 rows of the real rank sheet', () => {
  for (const [counts, camps, parade, camp, total] of SHEET) {
    const c = cadet();
    for (let y = 0; y < 3; y++) db.run('INSERT INTO earlier_totals VALUES (?,?,?,?)', c.id, y + 1, counts[y * 2 + 1], counts[y * 2]);
    camps.forEach((n, i) => { for (let k = 0; k < n; k++) db.run('INSERT INTO camp_records (cadet_id, type_id, name, start, end) VALUES (?,?,?,?,?)', c.id, i + 1, 'x', '2025-01-01', '2025-01-10'); });
    const p = rules.pointsOf(c.id);
    assert.deepEqual([p.paradePoints, p.campPoints, p.total], [parade, camp, total]);
  }
});
test('only present earns points; cancelled, later and absent do not; OD keeps the percentage but earns no parade point', () => {
  const c = cadet();
  const add = (date, units, status, cancelled = 0, kind = 'parade') => {
    const id = db.run("INSERT INTO activities (kind, title, date, start, end, units, cancelled) VALUES (?,'t',?,'14:00','18:00',?,?)", kind, date, units, cancelled).lastInsertRowid;
    db.run('INSERT INTO attendance VALUES (?,?,?)', id, c.id, status);
  };
  add('2024-08-01', 2, 'P'); add('2025-08-01', 1, 'P'); add('2025-08-02', 1, 'A'); add('2025-08-03', 1, 'OD');
  add('2025-08-04', 1, 'P', 1); add('2025-08-05', 1, 'P', 0, 'event'); add('2025-12-01', 1, 'P');
  const [p] = rules.pointsFor({ cadetId: c.id, asOf: '2025-10-01' });
  assert.equal(p.total, 4);
  assert.deepEqual(p.years.map((y) => [y.parades, y.events]), [[2, 0], [1, 1], [0, 0]]);
  assert.deepEqual([p.attended, p.held, p.percent, p.onDuty], [4, 5, 80, 1]);
  // The camp they were away at gives its own points.
  db.run("INSERT INTO camp_records (cadet_id, type_id, name, start, end) VALUES (?,1,'CATC','2025-08-01','2025-08-10')", c.id);
  assert.equal(rules.pointsFor({ cadetId: c.id, asOf: '2025-10-01' })[0].total, 14);
});
test('every camp counts as a camp attended, cadre too', () => {
  const c = cadet({ batch: rules.joiningBatch() });
  assert.equal(rules.pointsOf(c.id).noCamp, true);
  db.run("INSERT INTO camp_records (cadet_id, type_id, name, start, end) VALUES (?,4,'c','2025-01-01','2025-01-05')", c.id);
  const p = rules.pointsOf(c.id);
  assert.deepEqual([p.campPoints, p.campCount, p.noCamp], [5, 1, false]);
});
