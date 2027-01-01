// Adding cadets: typed, pasted from Excel, or from an Excel file, with names as people really have them.
import ExcelJS from 'exceljs';
import { test, expect, box, heading, note, menu, sure } from './portal.js';

const names = (portal) => portal.db.all('SELECT name, division, course, reg_no, active FROM cadets ORDER BY id');
/** What Excel puts on the clipboard: rows, with a tab between the cells. */
const paste = (cell, text) => cell.evaluate((el, t) => {
  const data = new DataTransfer();
  data.setData('text/plain', t);
  el.focus();
  el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
}, text);

test('names are typed like in Excel: Enter goes down, and a new row comes by itself', async ({ sir, portal, unit, shot }) => {
  await sir.goto('/ano/cadets');
  await sir.getByRole('link', { name: 'Add or edit names' }).click();
  await sir.getByRole('link', { name: /first years/ }).click();
  await expect(sir.locator('#SD [data-rows]')).toHaveText('2');
  const rows = sir.locator('#SD tbody tr');
  const before = await rows.count();
  await sir.locator('[name=name_SD2]').click();
  for (const name of ['Jeeva Kumar', 'Karthik Raja', 'Lokesh Babu', 'Mani Maran', 'Naveen Das']) { await sir.keyboard.type(name); await sir.keyboard.press('Enter'); }
  await expect(sir.locator('#SD [data-rows]')).toHaveText('7');
  expect(await rows.count()).toBeGreaterThan(before);
  await expect(sir.locator('[data-sheetstate]')).toHaveText('Not saved yet');
  await shot(sir, 'Five names typed one below the other');
  await sir.getByRole('button', { name: 'Save names' }).click();
  await expect(note(sir)).toHaveText(`Batch ${portal.join} saved: 5 added.`);
  expect(names(portal)).toHaveLength(unit.cadets.length + 5);
});

test('a list copied from Excel is pasted in one go, with its heading and serial numbers', async ({ sir, portal, shot }) => {
  await sir.goto(`/ano/cadets/sheet?batch=${portal.join}`);
  const list = Array.from({ length: 40 }, (_, i) => `${i + 1}\tCadet Number${i + 1}\tCSE\tA`).join('\r\n');
  await paste(sir.locator('[name=name_SW2]'), `S.No\tName\tDepartment\tClass\r\n${list}\r\n`);
  await expect(sir.locator('#SW [data-rows]')).toHaveText('42');
  await expect(sir.locator('[name=name_SW2]')).toHaveValue('Cadet Number1');
  await expect(sir.locator('[name=course_SW41]')).toHaveValue('CSE');
  await shot(sir, 'Forty rows pasted from Excel. The heading and the serial numbers are left out', { at: sir.locator('[name=name_SW2]') });
  await sir.getByRole('button', { name: 'Save names' }).click();
  await expect(note(sir)).toContainText('40 added');
});

test('names in Tamil, with initials, an apostrophe or a web tag are kept as they are typed', async ({ sir, portal, shot }) => {
  const odd = ['தமிழ்ச்செல்வன் மு.', "D'Souza Mary-Ann", 'A. P. J. Ravi', '<b>Bold</b> & Co', 'Zoë Ñandú 🎖️'];
  await sir.goto(`/ano/cadets/sheet?batch=${portal.join}`);
  for (const [i, name] of odd.entries()) await sir.locator(`[name=name_SD${i + 2}]`).fill(name);
  await sir.getByRole('button', { name: 'Save names' }).click();
  await expect(note(sir)).toContainText('5 added');
  await menu(sir, 'Cadets');
  for (const name of odd) await expect(sir.getByRole('link', { name, exact: true })).toBeVisible();
  await shot(sir, 'Each name is shown as it was typed', { at: sir.getByRole('link', { name: odd[0] }) });
  await box(sir, 'x').or(sir.getByRole('searchbox')).fill('செல்வன்');
  await expect(sir.getByRole('link', { name: odd[0] })).toBeVisible();
  await expect(sir.getByRole('link', { name: 'Arun Prakash' })).toBeHidden();
});

test('a wrong number is pointed out, nothing is lost, and the same page saves after the correction', async ({ sir, portal, unit, shot }) => {
  await sir.goto(`/ano/cadets/sheet?batch=${portal.join}`);
  await sir.locator('[name=name_SD2]').fill('Jeeva Kumar');
  await sir.locator('[name=reg_no_SD2]').fill(unit.cadets[0].reg_no); // belongs to Arun Prakash
  await sir.locator('[name=name_SD3]').fill('Karthik Raja');
  await sir.getByRole('button', { name: 'Save names' }).click();
  await expect(sir.getByRole('alert')).toContainText('Nothing was saved yet. Fix these and save again.');
  await expect(sir.getByRole('alert')).toContainText('SD, row 3');
  await shot(sir, 'The number belongs to someone else. The page says which row, and keeps what was typed');
  await expect(sir.locator('[name=name_SD3]')).toHaveValue('Karthik Raja');
  expect(names(portal)).toHaveLength(unit.cadets.length);
  await sir.locator('[name=reg_no_SD2]').fill('');
  await sir.getByRole('button', { name: 'Save names' }).click();
  await expect(note(sir)).toContainText('2 added');
});

test('someone who leaves is ticked as dropped, and can no longer log in', async ({ as, sir, portal, unit }) => {
  const gone = unit.cadets.find((c) => c.name === 'Gokul Nathan');
  const phone = await as(gone);
  await phone.goto('/me');
  await heading(phone, 'Gokul Nathan');
  await sir.goto(`/ano/cadets/sheet?batch=${portal.join}`);
  await sir.locator('#SD').getByText('Dropped').nth(1).click();
  await sir.getByRole('button', { name: 'Save names' }).click();
  await expect(note(sir)).toContainText('1 dropped');
  await phone.goto('/me');
  await expect(phone).toHaveURL(/login/);
  await menu(sir, 'Previous cadets');
  await expect(sir.getByText('Gokul Nathan')).toBeVisible();
});

test('sir and a helper fill the same sheet at the same time', async ({ as, sir, portal, unit, shot }) => {
  portal.db.run('INSERT INTO helpers VALUES (?,?,?)', unit.cadets[0].id, 'names', portal.now);
  const helper = await as(unit.cadets[0]);
  await helper.goto('/me');
  await menu(helper, 'Names sheet');
  await helper.getByRole('link', { name: /first years/ }).click();
  await sir.goto(`/ano/cadets/sheet?batch=${portal.join}`);
  await sir.locator('[name=name_SD0]').fill('Gokul Nathan S');
  await helper.locator('[name=course_SD0]').fill('Mechanical');
  await helper.locator('[name=name_SD2]').fill('Jeeva Kumar');
  await sir.getByRole('button', { name: 'Save names' }).click();
  await helper.getByRole('button', { name: 'Save names' }).click();
  await expect(note(helper)).toContainText('1 added, 1 changed');
  await shot(helper, 'The helper saved after sir, and both changes are there');
  expect(names(portal).find((c) => c.name === 'Gokul Nathan S')?.course).toBe('Mechanical');
});

async function workbook(rows) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Cadets');
  rows.forEach((r) => sheet.addRow(r));
  return { name: 'cadets.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(await book.xlsx.writeBuffer()) };
}
test('an Excel file is refused as a whole when a row is wrong, and comes in after the correction', async ({ sir, portal, unit, shot }) => {
  const head = ['Name', 'Regimental number', 'Division', 'Batch', 'Department', 'T-shirt size'];
  await sir.goto('/ano/cadets/import');
  const send = async (file) => { await sir.locator('input[type=file]').setInputFiles(file); await sir.getByRole('button', { name: 'Import cadets' }).click(); };
  await send({ name: 'list.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  await expect(sir.locator('main')).toContainText(/Excel|xlsx/);
  await shot(sir, 'A PDF is not an Excel file, and the page says so');
  await sir.goto('/ano/cadets/import');
  await send(await workbook([head, ['Good Name', '', 'SD', portal.join, 'CSE', 'M'], ['No Division', '', '', '', '', '']]));
  await shot(sir, 'One row has a problem, so nothing was imported');
  expect(names(portal)).toHaveLength(unit.cadets.length);
  await sir.goto('/ano/cadets/import');
  await send(await workbook([head, ['Good Name', '', 'SD', portal.join, 'CSE', 'M'], ['Second Name', `TN${portal.join}SWIA777`, '', '', 'ECE', 'L']]));
  await heading(sir, '2 new logins');
  await sir.getByRole('link', { name: 'Go to cadets' }).click();
  await sir.getByRole('link', { name: 'Good Name' }).click();
  await expect(sir.getByText('T-shirt size')).toBeVisible();
  await shot(sir, 'A column that the portal does not know is kept as an extra detail', { at: sir.getByText('T-shirt size') });
});

test('a batch of 170 cadets is saved, listed, marked and given logins without a wait', async ({ sir, portal, shot }) => {
  test.setTimeout(100000);
  const many = (d) => Array.from({ length: 85 }, (_, i) => `${d} Cadet ${String(i + 1).padStart(3, '0')}`).join('\n');
  await sir.goto(`/ano/cadets/sheet?batch=${portal.join}`);
  await paste(sir.locator('[name=name_SD2]'), many('SD'));
  await paste(sir.locator('[name=name_SW2]'), many('SW'));
  const took = {};
  const time = async (what, run) => { const t = Date.now(); await run(); took[what] = Date.now() - t; };
  await time('save 170 names', async () => { await sir.getByRole('button', { name: 'Save names' }).click(); await expect(note(sir)).toContainText('170 added'); });
  await time('open the cadets page', async () => { await sir.goto('/ano/cadets'); await expect(sir.getByText('182 cadets in total')).toBeVisible(); });
  const id = portal.db.get('SELECT id FROM activities WHERE date = ?', portal.now).id;
  await sir.goto(`/ano/schedule/${id}/attendance`);
  await expect(sir.locator('[data-total]')).toHaveText('182 of 182 present');
  await time('save attendance of 182', async () => { await sir.getByRole('button', { name: 'Save attendance' }).click(); await expect(note(sir)).toContainText('present'); });
  await sir.goto('/ano/cadets');
  // Every password is stored in a way that is slow to guess, so 170 of them take a while.
  await time('make 170 logins', async () => {
    const question = await sure(sir, () => sir.getByRole('button', { name: 'Make their logins' }).click({ timeout: 40000 }));
    expect(question).toContain('170');
    await expect(sir.getByRole('heading', { level: 1 })).toHaveText('170 new logins', { timeout: 40000 });
  });
  await shot(sir, 'The page to print with 170 first logins. Every name and password is made up');
  for (const [what, ms] of Object.entries(took)) expect(ms, `${what} took ${ms} ms`).toBeLessThan(what === 'make 170 logins' ? 40000 : 5000);
  test.info().annotations.push({ type: 'speed', description: Object.entries(took).map(([k, v]) => `${k}: ${v} ms`).join(', ') });
});
