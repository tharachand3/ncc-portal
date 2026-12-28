// What each cadet's attendance can still become with the parades already planned. This file only reads: a look ahead
// must never touch a real mark.
import { all, settings } from './db.js';
import { today } from './dates.js';
import { ACTIVITY_FOR, pointsFor } from './rules.js';

/** The same rounding as everywhere else in the portal, so this page and the register never disagree about who is low. */
export const percentOf = (attended, held) => (held ? Math.round((attended / held) * 100) : null);
const MOST = 100; // more parades than this cannot be planned, so the answer is then that the limit is out of reach

/**
 * One cadet's outlook. `held` and `attended` are parades so far, `coming` the planned ones, and `onDuty` those among them
 * that fall in a camp the cadet is selected for, which count as attended in any case.
 * `must` is the fewest coming parades to attend, or null when even all of them are not enough. Then `more` is how many
 * further parades have to be planned and attended.
 */
export function outlook({ held, attended, coming, onDuty = 0 }, min) {
  const end = held + coming;
  const enough = (came, of) => !of || percentOf(came, of) >= min;
  const best = percentOf(attended + coming, end);
  let must = 0;
  while (must <= coming - onDuty && !enough(attended + onDuty + must, end)) must++;
  if (must <= coming - onDuty) return { best, worst: percentOf(attended + onDuty, end), must, spare: coming - onDuty - must, more: 0 };
  let more = 1;
  while (more <= MOST && !enough(attended + coming + more, end + more)) more++;
  return { best, worst: percentOf(attended + onDuty, end), must: null, spare: 0, more: more <= MOST ? more : null };
}

/** Every current cadet with parades still to come until `to`. `extra` parades can be tried without planning them. */
export function lookAhead({ to, batch = null, division = '', extra = 0 }) {
  const now = today();
  const { min_attendance: min } = settings();
  // Attendance not taken yet is what makes a parade "coming". Today's parade counts until its attendance is saved.
  const planned = all(`SELECT c.id, a.date, a.units, EXISTS (SELECT 1 FROM camp_replies p JOIN camps k ON k.id = p.camp_id
      WHERE p.cadet_id = c.id AND p.selection = 'selected' AND k.status = 'open' AND a.date BETWEEN k.start AND k.end) away
    FROM activities a JOIN cadets c ON c.active = 1
    WHERE a.kind = 'parade' AND a.cancelled = 0 AND a.marked_at IS NULL AND a.date BETWEEN ? AND ? AND ${ACTIVITY_FOR}`, now, to);
  const mine = Map.groupBy(planned, (x) => x.id);
  const sum = (list) => list.reduce((n, x) => n + x.units, 0);
  return pointsFor({ activeOnly: true }).filter((c) => (!batch || c.batch === batch) && (!division || c.division === division)).map((c) => {
    const list = mine.get(c.id) || [];
    const p = { held: c.held, attended: c.attended, coming: sum(list) + extra, onDuty: sum(list.filter((x) => x.away)) };
    return { id: c.id, name: c.name, batch: c.batch, division: c.division, percent: c.percent, ...p, ...outlook(p, min) };
  });
}
