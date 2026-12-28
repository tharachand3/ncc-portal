// Rebuilds data-demo/ with made-up cadets. Never touches the real data/ folder.
import fs from 'node:fs';

// DEMO_DIR exists for testing; the name must end in "demo" so real records are never wiped.
const dir = process.env.DEMO_DIR || 'data-demo';
if (!dir.endsWith('demo')) throw new Error('DEMO_DIR must end in "demo".');
process.env.DATA_DIR = dir;
try { for (const f of ['ncc.db', 'ncc.db-wal', 'ncc.db-shm', 'files', 'backups', 'version.txt']) fs.rmSync(`${dir}/${f}`, { recursive: true, force: true }); } catch {
  console.error('The demo is running. Stop it first, then run this again.');
  process.exit(1);
}
const { run, all, tx } = await import('../src/db.js');
const { hashPassword } = await import('../src/auth.js');
const { endTraining, CERTS } = await import('../src/past.js');
const { today, addDays, weekday, classesFor } = await import('../src/dates.js');

// Demo logins. These work only on the demo data.
const PASSWORD = 'demo-parade-2026';
const hash = await hashPassword(PASSWORD);

let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const now = today();
const first = Number(now.slice(0, 4)) - (Number(now.slice(5, 7)) >= 6 ? 0 : 1); // this year's first-year batch
const SD = ['Aravind', 'Bharath', 'Dinesh', 'Ezhil', 'Gokul', 'Hari', 'Ilango', 'Jeeva', 'Karthik', 'Madhan', 'Naveen', 'Prakash', 'Ragul', 'Sanjay', 'Tamil', 'Vignesh'];
const SW = ['Abinaya', 'Bhavani', 'Charu', 'Deepa', 'Elakkiya', 'Gayathri', 'Harini', 'Indhu', 'Janani', 'Kavya', 'Lavanya', 'Meena', 'Nila', 'Oviya', 'Pavithra', 'Revathi'];

tx(() => {
  run("INSERT INTO users (username, password_hash, role, must_change) VALUES ('ano', ?, 'ano', 0)", hash);
  [first - 2, first - 1, first].forEach((batch, b) => {
    for (let i = 0; i < 25; i++) {
      const div = i % 2 ? 'SW' : 'SD';
      const names = div === 'SD' ? SD : SW;
      const reg = `DEMO${batch}${div}${String(i + 1).padStart(3, '0')}`;
      const id = run(`INSERT INTO cadets (temp_id, reg_no, name, division, batch, rank, roll_no, course, phone, blood_group, guardian_name) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        `NCC${batch}-${String(i + 1).padStart(3, '0')}`, b === 2 && i % 3 === 0 ? null : reg, `${names[(Math.floor(i / 2) + b * 5) % names.length]} ${'ABDEGKMNPRSTV'[(i * 3 + b) % 13]}`, div, batch, 'CDT',
        `DEMO${b}${100 + i}`, pick(['B.Tech CSE', 'B.Sc Physics', 'BCA', 'B.Com']), '0000000000', pick(['O+', 'A+', 'B+', 'AB+']), 'Demo guardian').lastInsertRowid;
      run("INSERT INTO users (username, password_hash, role, cadet_id, must_change) VALUES (?,?,'cadet',?,0)", b === 2 && i % 3 === 0 ? `NCC${batch}-${String(i + 1).padStart(3, '0')}` : reg, hash, id);
      for (let y = 1; y <= 2 - b; y++) run('INSERT INTO earlier_totals VALUES (?,?,?,?)', id, y, 22 + Math.floor(rnd() * 13), 5 + Math.floor(rnd() * 15));
      const done = b === 2 ? 0 : i % 6 === 0 ? 0 : 1 + Math.floor(rnd() * (3 - b));
      for (let k = 0; k < done; k++) {
        const s = `${batch + k + 1}-0${2 + k}-10`;
        const [type, name] = k === 0 ? [1, 'CATC Thanjavur'] : pick([[1, 'CATC Trichy'], [2, 'NIC Delhi'], [3, 'Adventure camp Ooty'], [4, 'Cadre course']]);
        if (addDays(s, 9) < now) run('INSERT INTO camp_records (cadet_id, type_id, name, place, start, end) VALUES (?,?,?,?,?,?)', id, type, name, name.split(' ').at(-1), s, addDays(s, 9));
      }
    }
  });
  const act = (kind, title, d, s, e, venue) => run('INSERT INTO activities (kind, title, date, start, end, units, venue) VALUES (?,?,?,?,?,?,?)', kind, title, d, s, e, kind === 'parade' ? classesFor(s, e) : 1, venue).lastInsertRowid;
  const cadets = all('SELECT * FROM cadets');
  const mark = (id) => {
    for (const c of cadets) {
      const x = rnd();
      run('INSERT INTO attendance VALUES (?,?,?)', id, c.id, x < (c.id % 11 === 0 ? 0.6 : 0.9) ? 'P' : x < 0.97 ? 'A' : 'OD');
    }
    run('UPDATE activities SET marked_at = ? WHERE id = ?', now, id);
  };
  for (let n = -56; n <= 28; n++) {
    const d = addDays(now, n);
    if (n !== 0 && ![2, 5].includes(weekday(d))) continue;
    const id = act('parade', 'Parade', d, weekday(d) === 5 ? '14:00' : '16:00', '18:00', 'Main ground');
    if (n < 0) mark(id);
  }
  mark(act('event', 'Road safety rally', addDays(now, -12), '08:00', '11:00', 'Town hall'));
  act('event', 'Republic Day rehearsal', addDays(now, 9), '07:00', '10:00', 'Main ground');
  const start = addDays(now, 21);
  const camp = run(`INSERT INTO camps (type_id, name, place, start, end, reply_by, seats_sd, seats_sw, details) VALUES (1,'CATC Kumbakonam','Kumbakonam',?,?,?,4,3,?)`,
    start, addDays(start, 9), addDays(now, 7), 'Bring your medical certificate and parent consent.').lastInsertRowid;
  const need = all('SELECT id FROM cadets c WHERE batch = ? AND NOT EXISTS (SELECT 1 FROM camp_records r WHERE r.cadet_id = c.id) ORDER BY id', first - 2);
  need.forEach((c, i) => run('INSERT INTO camp_replies (camp_id, cadet_id, pin, pin_note, answer) VALUES (?,?,?,?,?)', camp, c.id, 'last', 'You have no camp yet, and there is none after this before the exam.', i === 1 ? 'yes' : null));
  // One batch that has already passed out.
  for (let i = 0; i < 20; i++) {
    const div = i % 2 ? 'SW' : 'SD';
    const id = run('INSERT INTO cadets (temp_id, reg_no, name, division, batch, rank, course) VALUES (?,?,?,?,?,?,?)', `NCC${first - 3}-${String(i + 1).padStart(3, '0')}`, `DEMO${first - 3}${div}${String(i + 1).padStart(3, '0')}`,
      `${(div === 'SD' ? SD : SW)[(Math.floor(i / 2) + 3) % 16]} ${'JLQUWXYZ'[i % 8]}`, div, first - 3, i < 2 ? 'SUO' : i < 6 ? 'SGT' : 'CDT', pick(['B.Tech CSE', 'BCA', 'B.Com'])).lastInsertRowid;
    for (let y = 1; y <= 3; y++) run('INSERT INTO earlier_totals VALUES (?,?,?,?)', id, y, 22 + Math.floor(rnd() * 13), 5 + Math.floor(rnd() * 15));
    if (i % 5) run("INSERT INTO camp_records (cadet_id, type_id, name, place, start, end) VALUES (?,1,'CATC Thanjavur','Thanjavur',?,?)", id, `${first - 2}-02-10`, `${first - 2}-02-19`);
    if (i < 2) run('INSERT INTO achievements (cadet_id, title, year) VALUES (?,?,?)', id, i ? 'Best cadet, Senior Wing' : 'Best cadet, Senior Division', first);
    endTraining(id, { why: i > 17 ? 'left' : 'completed', on: `${first}-05-15`, certificate: i > 17 ? null : CERTS[i % 3] });
  }
  run('INSERT INTO announcements (title, body, pinned, created_at) VALUES (?,?,1,?)', 'Uniform check on Friday', 'Come in full uniform. Boots and beret will be checked.', now);
});
// look-only: long names and a busier calendar, to see the pages at their hardest
const long = ['Bhuvaneshwari Ramanathan', 'Mohammed Abdul Rahman S', 'Venkatasubramanian Krishnamoorthy', 'Sri Lakshmi Narasimhan P', 'Muthukumaraswamy T'];
all('SELECT id FROM cadets WHERE active = 1 ORDER BY batch DESC, division, name').forEach((c, i) => { if (i % 5 < 2) run('UPDATE cadets SET name = ? WHERE id = ?', `${long[(i + Math.floor(i / 5)) % 5]}${i > 24 ? ' R' : ''}`, c.id); });
const more = (kind, title, n, s, e, units, batches = '', division = '') => run('INSERT INTO activities (kind, title, date, start, end, units, batches, division) VALUES (?,?,?,?,?,?,?,?)', kind, title, addDays(now, n), s, e, units, batches, division);
more('event', 'Republic Day parade and flag hoisting', 29, '07:30', '10:00', 1); more('event', 'Blood donation at the Government Hospital', 29, '11:00', '13:00', 1, String(first - 1)); more('parade', 'Drill practice for guard of honour', 23, '16:30', '18:00', 1, String(first), 'SW');
for (let n = 40; n < 160; n += 7) more('parade', 'Parade', n, n % 2 ? '14:00' : '16:00', '18:00', n % 2 ? 2 : 1);
run("INSERT INTO camps (type_id, name, place, start, end, reply_by, seats_sd, seats_sw, batches) VALUES (3,'Adventure camp','Ooty',?,?,?,2,2,?)", addDays(now, 60), addDays(now, 66), addDays(now, 40), String(first - 1));
console.log(`Demo data is ready. Start it with: npm run demo\nLogins are in the README, under "Try the demo".`);
