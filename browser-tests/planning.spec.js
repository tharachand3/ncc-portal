// The schedule: a semester of parades, events for a few cadets, and the calendar to download.
import fs from 'node:fs';
import { test, expect, box, heading, note, menu, sure } from './portal.js';

const short = (iso) => `${Number(iso.slice(8))}/${Number(iso.slice(5, 7))}`;

test('a semester is planned by typing dates and by tapping days', async ({ sir, portal, shot }) => {
  await sir.goto('/ano/schedule/plan');
  await box(sir, 'Type dates and press Enter').fill('8 sep 2-6, 32 sep, hello');
  await sir.keyboard.press('Enter');
  await expect(sir.locator('[data-typedhelp]')).toHaveClass(/problem/);
  await expect(box(sir, 'Type dates and press Enter')).toHaveValue(/32 sep.*hello/);
  await shot(sir, 'What could not be read stays in the box, to be corrected');
  await box(sir, 'Type dates and press Enter').fill('');
  const days = sir.locator('[data-day]');
  const n = await days.count();
  const last = days.nth(n - 1);
  const before = Number((await sir.locator('[data-plancount]').innerText()).match(/^\d+ new/)?.[0].split(' ')[0] || 0);
  await last.click();
  await expect(last).toHaveAttribute('aria-label', /parade 4 to 6/);
  await last.click();
  await expect(last).toHaveAttribute('aria-label', /parade 2 to 6/);
  await shot(sir, 'A day is tapped once to add it and again to change the time', { at: last });
  await last.click();
  await expect(last).toHaveAttribute('aria-label', /no parade/);
  await last.click();
  await days.nth(n - 2).click();
  await expect(sir.locator('[data-plancount]')).toContainText(`${before + 2} new days`);
  await sir.getByRole('button', { name: 'Save parades' }).click();
  await expect(note(sir)).toContainText(`${before + 2} parades added`);
  expect(portal.db.get("SELECT COUNT(*) n FROM activities WHERE kind = 'parade'").n).toBe(4 + before + 2);
});

test('an event for two cadets is seen only by them', async ({ as, sir, portal, unit, shot }) => {
  const [arun, , abi] = unit.cadets;
  await sir.goto('/ano');
  await sir.getByRole('link', { name: 'Add event or duty' }).click();
  await box(sir, 'First day').fill(short(portal.day(5)));
  await sir.getByRole('button', { name: 'Choose times' }).click();
  await box(sir, 'Title').fill('Guard of honour');
  await sir.getByText('Selected cadets only').click();
  for (const c of [arun, abi]) await sir.getByText(c.name).first().click();
  await shot(sir, 'The event is for two cadets only', { at: sir.getByText('Selected cadets only') });
  await sir.getByRole('button', { name: 'Add to schedule' }).click();
  await expect(note(sir)).toBeVisible();
  const [a, b] = [await as(arun), await as(unit.cadets[1])];
  await a.goto('/me/schedule');
  await expect(a.getByText('Guard of honour').filter({ visible: true }).first()).toBeVisible();
  await b.goto('/me/schedule');
  await expect(b.getByText('Guard of honour')).toHaveCount(0);
  await shot(a, 'One of the two sees it on the schedule');
});

test('a parade is moved, and deleted only after a question', async ({ sir, portal, unit, shot }) => {
  const id = unit.parades[3];
  await sir.goto(`/ano/schedule/${id}/edit`);
  await box(sir, 'Date').fill(short(portal.day(9)));
  await box(sir, 'Place').fill('Indoor stadium');
  await sir.getByRole('button', { name: 'Save changes' }).click();
  await expect(note(sir)).toBeVisible();
  expect(portal.db.get('SELECT date, venue FROM activities WHERE id = ?', id)).toMatchObject({ date: portal.day(9), venue: 'Indoor stadium' });
  await sir.goto(`/ano/schedule/${id}/edit`);
  sir.once('dialog', (d) => d.dismiss());
  await sir.getByRole('button', { name: 'Delete' }).click();
  expect(portal.db.get('SELECT 1 FROM activities WHERE id = ?', id)).toBeTruthy();
  const asked = await sure(sir, () => sir.getByRole('button', { name: 'Delete' }).click());
  expect(asked).toMatch(/Delete/);
  await expect(note(sir)).toBeVisible();
  expect(portal.db.get('SELECT 1 FROM activities WHERE id = ?', id)).toBeUndefined();
  await shot(sir, 'The schedule after the parade was deleted');
});

test('the calendar is downloaded as a PDF and as Excel', async ({ sir, shot }) => {
  await sir.goto('/ano/schedule/calendar');
  await shot(sir, 'The calendar of the next six months');
  for (const [button, start] of [['Download PDF', '%PDF'], ['Download Excel', 'PK']]) {
    const [file] = await Promise.all([sir.waitForEvent('download'), sir.getByRole('link', { name: button }).click()]);
    expect(await file.failure()).toBeNull();
    expect(fs.readFileSync(await file.path()).subarray(0, start.length).toString()).toBe(start);
  }
});

test('an announcement reaches its batch, is edited and is deleted', async ({ as, sir, portal, unit, shot }) => {
  await menu((await sir.goto('/ano'), sir), 'Announcements');
  await sir.getByRole('link', { name: 'Write announcement' }).click();
  await box(sir, 'Title').fill('Bring the full uniform');
  await box(sir, 'Message').fill('Report at 3:45 pm.\n\nBring water.');
  await sir.getByText(`Batch ${portal.join}`).click();
  await sir.getByText('Keep at the top of the list').click();
  await sir.getByRole('button', { name: 'Publish' }).click();
  await expect(note(sir)).toBeVisible();
  const [young, old] = [await as(unit.cadets.at(-1)), await as(unit.cadets[0])];
  await young.goto('/me');
  await expect(young.getByText('Bring the full uniform')).toBeVisible();
  await shot(young, 'The first years see the announcement', { at: young.getByText('Bring the full uniform') });
  await old.goto('/me');
  await expect(old.getByText('Bring the full uniform')).toHaveCount(0);
  await sir.goto('/ano/announcements');
  await sir.getByRole('link', { name: 'Edit' }).click();
  await box(sir, 'Title').fill('Bring the uniform');
  await sir.getByRole('button', { name: /Save|Publish/ }).click();
  await expect(note(sir)).toBeVisible();
  await sir.goto('/ano/announcements');
  await expect(sir.getByText('Bring the uniform')).toBeVisible();
  await sure(sir, () => sir.getByRole('button', { name: 'Delete' }).click());
  await expect(note(sir)).toBeVisible();
  await young.reload();
  await expect(young.getByText('Bring the uniform')).toHaveCount(0);
  await heading(young, unit.cadets.at(-1).name);
});
