// A camp from the first announcement to the points on each record.
import { test, expect, box, heading, note, menu, sure } from './portal.js';

const addCamp = (portal, start, end, reply, over = {}) => Number(portal.db.run('INSERT INTO camps (type_id, name, place, start, end, reply_by, seats_sd, seats_sw) VALUES (1,?,?,?,?,?,?,?)',
  over.name || 'CATC Trichy', 'Trichy', portal.day(start), portal.day(end), portal.day(reply), 2, 2).lastInsertRowid);
const tick = (page, name) => page.getByRole('row').filter({ hasText: name }).getByRole('checkbox').check();
/** A date as people type it: 8 aug. */
const typed = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).toLowerCase();

test('a camp is announced with typed dates and a new type, a cadet is pinned, answers, and is selected', async ({ as, sir, portal, unit, shot }) => {
  const [arun] = unit.cadets;
  await sir.goto('/ano/camps');
  await sir.getByRole('link', { name: 'Announce a camp' }).click();
  await box(sir, 'Camp name').fill('Trekking Ooty');
  await sir.getByRole('combobox', { name: 'Type' }).selectOption({ label: '+ Type a new name' });
  await box(sir, 'Name of the new type').fill('Trek in the hills');
  await sir.getByLabel('Points for it').fill('8');
  await box(sir, 'Place').fill('Ooty');
  const [start, end] = [portal.day(20), portal.day(24)];
  await box(sir, 'First day').fill(`${typed(start)} to ${typed(end)}`);
  await sir.keyboard.press('Enter');
  await box(sir, 'Reply by').fill('nonsense');
  await sir.keyboard.press('Enter');
  await expect(sir.getByText('Type a date like 8 aug or 8/8.')).toBeVisible();
  await shot(sir, 'Both days typed in one box. A reply date that is not a date is pointed out', { at: box(sir, 'Reply by') });
  await box(sir, 'Reply by').fill(typed(portal.day(10)));
  await sir.keyboard.press('Enter');
  await sir.getByLabel('Places for SD').fill('2');
  await sir.getByLabel('Places for SW').fill('1');
  await sir.getByRole('button', { name: 'Announce camp' }).click();
  await expect(note(sir)).toContainText('Camp announced.');
  const camp = portal.db.get('SELECT * FROM camps');
  expect([camp.start, camp.end, camp.reply_by]).toEqual([start, end, portal.day(10)]);

  await tick(sir, 'Arun Prakash');
  await expect(sir.locator('[data-picked]')).toHaveText('1 ticked');
  await sir.getByRole('button', { name: 'Pin as should attend' }).click();
  await expect(note(sir)).toBeVisible();

  const cadet = await as(arun);
  await cadet.goto('/me');
  await menu(cadet, 'Camps');
  await expect(cadet.getByText('Trekking Ooty')).toBeVisible();
  await cadet.getByRole('button', { name: 'Not willing' }).click();
  await expect(cadet.getByText('Give a reason if you are not willing')).toBeVisible();
  await shot(cadet, 'The ANO asked for this cadet, so a no needs a reason');
  await cadet.goto('/me/camps');
  await cadet.getByRole('button', { name: 'Willing', exact: true }).click();
  await expect(note(cadet)).toContainText('Saved: you are willing.');
  await shot(cadet, 'The cadet’s answer is saved');

  await sir.reload();
  await sir.getByRole('button', { name: 'Tick all willing' }).click();
  await expect(sir.locator('[data-picked]')).toHaveText('1 ticked');
  await sir.getByRole('button', { name: 'Select', exact: true }).click();
  await expect(sir.getByText('SD: 1 of 2 places filled')).toBeVisible();
  await shot(sir, 'One of two places is filled');
});

test('a camp that is over is closed, and everyone who went has its points', async ({ sir, portal, unit, shot }) => {
  const camp = addCamp(portal, -12, -3, -20);
  const [arun] = unit.cadets;
  for (const c of unit.cadets.slice(0, 3)) portal.db.run("INSERT INTO camp_replies (camp_id, cadet_id, answer, selection) VALUES (?,?,'yes','selected')", camp, c.id);
  const had = portal.rules.pointsOf(arun.id).total;
  await sir.goto(`/ano/camps/${camp}`);
  await sir.getByRole('link', { name: /who attended|Close|Record/i }).first().click();
  await shot(sir, 'Those who were selected are ticked already');
  const question = await sure(sir, () => sir.getByRole('button', { name: 'Save and close camp' }).click());
  await expect(note(sir)).toContainText('Camp closed. 3 cadets now have it on their record.');
  expect(portal.rules.pointsOf(arun.id).total).toBe(had + 10);
  await sir.goto(`/ano/cadets/${arun.id}`);
  await expect(sir.getByText('CATC Trichy').first()).toBeVisible();
  await shot(sir, 'The camp is on the cadet’s record');
  test.info().annotations.push({ type: 'asked', description: question || 'nothing' });
});

test('dates that do not fit are refused, and what was typed stays', async ({ sir, portal, shot }) => {
  await sir.goto('/ano/camps/new');
  await box(sir, 'Camp name').fill('Wrong dates');
  await box(sir, 'First day').fill(typed(portal.day(20)));
  await box(sir, 'Last day').fill(typed(portal.day(18))); // must not become the same day a year later
  await box(sir, 'Reply by').fill(typed(portal.day(25)));
  await sir.getByRole('button', { name: 'Announce camp' }).click();
  await expect(sir.getByText('The last day is before the first day.')).toBeVisible();
  await expect(sir.getByText('This is after the camp begins.')).toBeVisible();
  await shot(sir, 'Both dates that do not fit are pointed out', { at: box(sir, 'Last day') });
  expect(portal.db.all('SELECT * FROM camps')).toHaveLength(0);
  await expect(box(sir, 'Camp name')).toHaveValue('Wrong dates');
});

test('a reply after the last day is not taken', async ({ as, portal, unit, shot }) => {
  const camp = addCamp(portal, 5, 9, 0);
  const cadet = await as(unit.cadets[0]);
  await cadet.goto('/me/camps');
  await expect(cadet.getByRole('button', { name: 'Willing', exact: true })).toBeVisible(); // today is still in time
  portal.db.run('UPDATE camps SET reply_by = ? WHERE id = ?', portal.day(-1), camp);
  await cadet.getByRole('button', { name: 'Willing', exact: true }).click();
  await expect(cadet.getByText('Replies for this camp are closed. Speak to the ANO.')).toBeVisible();
  await shot(cadet, 'The page was open since yesterday. The reply came too late, and it says so');
  await cadet.goto('/me/camps');
  await expect(cadet.getByRole('button', { name: 'Willing', exact: true })).toHaveCount(0);
});

test('a cancelled camp asks first, and cadets see that it is cancelled', async ({ as, sir, portal, unit, shot }) => {
  const camp = addCamp(portal, 5, 9, 2);
  await sir.goto(`/ano/camps/${camp}`);
  sir.once('dialog', (d) => d.dismiss());
  await sir.getByRole('button', { name: 'Cancel camp' }).click();
  expect(portal.db.get('SELECT status FROM camps').status).toBe('open');
  const asked = await sure(sir, () => sir.getByRole('button', { name: 'Cancel camp' }).click());
  expect(asked).toContain('This cannot be undone.');
  await expect(note(sir)).toHaveText('CATC Trichy is cancelled.');
  const cadet = await as(unit.cadets[0]);
  await cadet.goto('/me/camps');
  await shot(cadet, 'What a cadet sees of a cancelled camp');
  await heading(cadet, 'Camps');
});
