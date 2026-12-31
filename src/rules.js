// The NCC rules: training years, points, camps needed, and who an item is meant for.
import { all, get, settings, campTypes, pointKinds } from './db.js';
import { today } from './dates.js';

export const RANKS = ['CDT', 'LCPL', 'CPL', 'SGT', 'CSM', 'CQMS', 'JUO', 'CUO', 'SUO'];

/** What to show for a cadet whose regimental number has not come yet. */
export const num = (c) => c.reg_no || 'Number awaited';
/** The year new cadets join in the current academic year. */
export const joiningBatch = () => { const [y, m] = today().split('-').map(Number); return m >= settings().year_start_month ? y : y - 1; };
export function newTempId(batch) {
  const last = get("SELECT MAX(CAST(substr(temp_id, 9) AS INTEGER)) n FROM cadets WHERE temp_id LIKE 'NCC' || CAST(? AS INTEGER) || '-%'", batch).n || 0;
  return `NCC${batch}-${String(last + 1).padStart(3, '0')}`;
}

/** First, second or third year of training on a date, or 4+ once finished. */
export function trainingYear(batch, date = today(), startMonth = settings().year_start_month) {
  const [y, m] = date.split('-').map(Number);
  return Math.max(1, (m >= startMonth ? y : y - 1) - batch + 1);
}

/** SQL condition: does item `a` (activity, announcement) apply to cadet `c`? */
export const appliesTo = (joinTable, joinCol) => `(
  CASE WHEN a.selected_only = 1
  THEN EXISTS (SELECT 1 FROM ${joinTable} j WHERE j.${joinCol} = a.id AND j.cadet_id = c.id)
  ELSE (a.batches = '' OR instr(',' || a.batches || ',', ',' || c.batch || ',') > 0)
   AND (a.division = '' OR a.division = c.division) END)`;
export const ACTIVITY_FOR = appliesTo('activity_cadets', 'activity_id');
export const NOTICE_FOR = appliesTo('announcement_cadets', 'announcement_id');

/** Batches with current cadets, newest first. */
export const batches = () => all('SELECT DISTINCT batch FROM cadets WHERE active = 1 ORDER BY batch DESC').map((r) => r.batch);
export const allBatches = () => all('SELECT DISTINCT batch FROM cadets ORDER BY batch DESC').map((r) => r.batch);
/** Who belongs on a batch's sheets: its current cadets, or those who completed once the batch is over. */
export const isPast = (batch) => !batches().includes(batch);
export const onRoll = (batch) => { const past = isPast(batch); return (c) => (past ? c.left_why === 'completed' : Boolean(c.active)); };

/** What everything is worth today. */
export function rulesNow() {
  const { parade_points, event_points, year_start_month } = settings();
  const worth = (list) => Object.fromEntries(list.map((x) => [x.id, x.points]));
  return { parade_points, event_points, year_start_month, camps: worth(campTypes()), kinds: worth(pointKinds()) };
}
/** Previous cadets keep the rules of the day they finished. Anything created later uses today's value. */
function rulesOf(c, now) {
  if (!c.final_rules) return now;
  const f = JSON.parse(c.final_rules);
  return { ...now, ...f, camps: { ...now.camps, ...f.camps }, kinds: { ...now.kinds, ...f.kinds } };
}

/**
 * Points for many cadets at once.
 * Returns the cadets with yearly counts, camp counts, totals and attendance.
 */
export function pointsFor({ batch, cadetId, activeOnly = false, asOf = today() } = {}) {
  const now = rulesNow();
  const types = campTypes();
  const kinds = pointKinds();
  const where = ['1=1'];
  const p = [];
  if (batch) { where.push('c.batch = ?'); p.push(batch); }
  if (cadetId !== undefined) { where.push('c.id = ?'); p.push(cadetId); } // letters in the address come here as NaN and must match no one
  if (activeOnly) where.push('c.active = 1');
  const cond = where.join(' AND ');
  const cadets = all(`SELECT c.* FROM cadets c WHERE ${cond} ORDER BY c.division, c.name`, ...p);
  const byId = new Map();
  for (const c of cadets) {
    byId.set(c.id, Object.assign(c, {
      rules: rulesOf(c, now),
      years: [1, 2, 3].map(() => ({ parades: 0, events: 0 })),
      camps: Object.fromEntries(types.map((t) => [t.id, 0])),
      extra: Object.fromEntries(kinds.map((k) => [k.id, [0, 0, 0]])), // times in each year, for the ANO's own points
      campCount: 0, held: 0, attended: 0, onDuty: 0,
    }));
  }
  for (const r of all(`SELECT e.* FROM earlier_totals e JOIN cadets c ON c.id = e.cadet_id WHERE ${cond}`, ...p)) {
    const y = byId.get(r.cadet_id).years[r.year - 1];
    y.parades += r.parades;
    y.events += r.events;
  }
  const marks = all(`SELECT t.cadet_id, t.status, a.kind, a.date, a.units, a.point_id FROM attendance t
    JOIN activities a ON a.id = t.activity_id JOIN cadets c ON c.id = t.cadet_id
    WHERE a.cancelled = 0 AND a.date <= ? AND ${cond}`, asOf, ...p);
  for (const m of marks) {
    const c = byId.get(m.cadet_id);
    if (m.kind === 'parade') {
      c.held += m.units;
      if (m.status !== 'A') c.attended += m.units;
      if (m.status === 'OD') c.onDuty += m.units;
    }
    if (m.status !== 'P') continue; // OD earns the points of the camp they went to, not the parade's
    const i = Math.min(3, trainingYear(c.batch, m.date, c.rules.year_start_month)) - 1;
    if (m.point_id) c.extra[m.point_id][i] += m.units;
    else c.years[i][m.kind === 'parade' ? 'parades' : 'events'] += m.units;
  }
  for (const r of all(`SELECT r.cadet_id, r.type_id FROM camp_records r JOIN cadets c ON c.id = r.cadet_id
    WHERE r.end <= ? AND ${cond}`, asOf, ...p)) {
    const c = byId.get(r.cadet_id);
    c.camps[r.type_id]++;
    c.campCount++;
  }
  for (const c of cadets) {
    const s = c.rules;
    c.year = trainingYear(c.batch, asOf, s.year_start_month);
    c.paradePoints = c.years.reduce((n, y) => n + y.parades * s.parade_points + y.events * s.event_points, 0);
    c.campPoints = types.reduce((n, t) => n + c.camps[t.id] * s.camps[t.id], 0);
    c.extraPoints = kinds.reduce((n, k) => n + c.extra[k.id].reduce((x, y) => x + y, 0) * s.kinds[k.id], 0);
    c.total = c.paradePoints + c.campPoints + c.extraPoints;
    c.percent = c.held ? Math.round((c.attended / c.held) * 100) : null;
    c.noCamp = Boolean(c.active) && c.campCount === 0 && c.year <= 3;
  }
  return cadets;
}
/** Cadets away at a camp on a date: Map of cadet id to camp name. */
export const campsOn = (date) => new Map([
  ...all('SELECT cadet_id, name FROM camp_records WHERE ? BETWEEN start AND end', date),
  ...all("SELECT p.cadet_id, k.name FROM camp_replies p JOIN camps k ON k.id = p.camp_id WHERE p.selection = 'selected' AND k.status = 'open' AND ? BETWEEN k.start AND k.end", date),
].map((x) => [x.cadet_id, x.name]));
export const pointsOf = (id) => pointsFor({ cadetId: id })[0];
export const byPoints = (a, b) => b.total - a.total || a.name.localeCompare(b.name);
export const audienceCadets = (activityId) => all(
  `SELECT c.*, t.status FROM activities a JOIN cadets c
   LEFT JOIN attendance t ON t.activity_id = a.id AND t.cadet_id = c.id
   WHERE a.id = ? AND ((c.active = 1 AND ${ACTIVITY_FOR}) OR t.status IS NOT NULL)
   ORDER BY c.division, c.batch DESC, c.name`, activityId);
export const cadetById = (id) => get('SELECT * FROM cadets WHERE id = ?', id);
