// Cadets who completed NCC or left. Nothing is deleted: they only stop being current.
import { all, run, tx } from './db.js';
import { rulesNow } from './rules.js';
import { Oops } from './layout.js';

export const CERTS = ['C certificate, grade A', 'C certificate, grade B', 'C certificate, grade C', 'C certificate', 'B certificate', 'No certificate'];
export const CERT_CHOICES = [['', 'Not recorded'], ...CERTS];
export const OUTCOMES = [['completed', 'Completed'], ['left', 'Left early']];

/** A certificate as typed in Excel: "C grade A", "C-A", "B" or the full wording. */
export function readCert(v) {
  const s = String(v || '').trim().toLowerCase();
  if (!s) return null;
  const exact = CERTS.find((c) => c.toLowerCase() === s);
  if (exact) return exact;
  if (/^(no|none|nil)\b/.test(s)) return 'No certificate';
  if (/^b\b/.test(s)) return 'B certificate';
  const c = /^c(?:\s*cert(?:ificate)?)?[\s,-]*(?:grade)?[\s,-]*([abc])?$/.exec(s);
  if (!c) throw new Oops(`"${v}" is not a certificate. Write it like "C grade A", "B" or "None".`);
  return c[1] ? `C certificate, grade ${c[1].toUpperCase()}` : 'C certificate';
}

/** Move a cadet to Previous cadets. The point rules of that day are kept, so later changes do not alter their total. */
export function endTraining(id, { why, on, certificate }) {
  tx(() => {
    run('UPDATE cadets SET active = 0, left_why = ?, left_on = ?, certificate = ?, final_rules = ? WHERE id = ?', why, on, certificate || null, JSON.stringify(rulesNow()), id);
    run('DELETE FROM helpers WHERE cadet_id = ?', id);
    run('DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE cadet_id = ?)', id);
  });
}
export const bringBack = (id) => run('UPDATE cadets SET active = 1, left_why = NULL, left_on = NULL, final_rules = NULL WHERE id = ?', id);

/** Camps of old batches are kept as text, because their dates are usually not known. */
export const CAMPS = 'Camps attended';
export const extrasOf = (id) => all('SELECT * FROM cadet_extras WHERE cadet_id = ? ORDER BY id', id);
export const addExtra = (id, label, value) => run('INSERT INTO cadet_extras (cadet_id, label, value) VALUES (?,?,?)', id, label, value);
export const achievements = (id) => all('SELECT * FROM achievements WHERE cadet_id = ? ORDER BY year, id', id);
