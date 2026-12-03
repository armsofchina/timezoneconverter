import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

// Thursday 3 December 2026, 08:00 in Blantyre (06:00 UTC).
const NOW = new Date('2026-12-03T06:00:00Z');

async function open(page: Page, path = '/') {
  await page.clock.install({ time: NOW });
  await page.goto(path);
}

async function addCity(page: Page, query: string, result: RegExp) {
  await page.getByRole('button', { name: 'Add city', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('searchbox').fill(query);
  await dialog.getByRole('button', { name: result }).first().click();
  await expect(dialog).toBeHidden();
}

test('world clock shows the device location and selected cities', async ({ page }) => {
  await open(page);
  await expect(page.getByTestId('here-name')).toHaveText('Blantyre');
  await expect(page.getByTestId('here-time')).toContainText('8:00');
  const rows = page.getByTestId('clock-row');
  await expect(rows).toHaveCount(3);
  await expect(rows.filter({ hasText: 'San Francisco' })).toContainText('Yesterday');
  await expect(rows.filter({ hasText: 'London' })).toContainText('Today');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('search finds cities by name, airport code and time zone, and remembers them', async ({ page }) => {
  await open(page);
  await addCity(page, 'KTM', /Kathmandu/);
  await expect(page.getByTestId('clock-row').filter({ hasText: 'Kathmandu' })).toContainText('UTC+5:45');
  await addCity(page, 'Asia/Kolkata', /Kolkata/);
  await addCity(page, 'st johns newfoundland', /St\. John’s|St\. John's/);
  await page.reload();
  await expect(page.getByTestId('clock-row').filter({ hasText: 'Kathmandu' })).toBeVisible();
  await expect(page.getByTestId('clock-row').filter({ hasText: /St\. John/ })).toContainText(/UTC−3:30/);
});

test('converter: shared link, copied text and date-line conversion', async ({ page }) => {
  await open(page, '/converter#t=20261203T1600Z&c=5391959,5128581,2643743,931755,1668341');
  await expect(page.getByText('Shared times')).toBeVisible();
  const rows = page.getByTestId('converter-row');
  await expect(rows).toHaveCount(5);
  await expect(rows.filter({ hasText: 'Taipei' })).toContainText('Next day');

  await page.getByRole('button', { name: 'Share conversion' }).click();
  await expect(page.getByTestId('export-text')).toHaveText(
    [
      'Thursday, December 3, 2026',
      '',
      '• San Francisco: 8:00 AM',
      '• New York: 11:00 AM',
      '• London: 4:00 PM',
      '• Blantyre: 6:00 PM',
      '• Taipei: 12:00 AM (Friday)',
    ].join('\n'),
  );
  await expect(page.getByRole('dialog')).toContainText('The link contains the selected cities');
  await page.getByRole('button', { name: 'Done' }).click();

  // Change the time in Taipei: every other city updates.
  await page.getByLabel('Time in Taipei').fill('09:00');
  await expect(page.getByLabel('Time in San Francisco')).toHaveValue('17:00');
  await expect(rows.filter({ hasText: 'San Francisco' })).toContainText('Thu, Dec 3');
  await expect(rows.filter({ hasText: 'Taipei' })).toContainText('Fri, Dec 4');
  await expect(page.getByLabel('Time in Blantyre')).toHaveValue('03:00');
  await expect(rows.filter({ hasText: 'Blantyre' })).toContainText('Next day');

  // Make Taipei the reference: San Francisco is now on the previous day.
  await page.getByRole('button', { name: 'Use Taipei as reference time zone' }).click();
  await expect(rows.filter({ hasText: 'San Francisco' })).toContainText('Previous day');
  await expect(page.getByTestId('converter-date')).toHaveText('Fri, Dec 4, 2026');
});

test('converter warns about nonexistent and ambiguous local times', async ({ page }) => {
  await open(page, '/converter#t=20260308T1200Z&c=5128581,2643743');
  await page.getByLabel('Time in New York').fill('02:30');
  await expect(page.getByTestId('dst-warning')).toContainText('does not exist');
  await expect(page.getByLabel('Time in New York')).toHaveValue('03:30');

  await page.goto('/converter#t=20261101T1200Z&c=5128581,2643743');
  await page.getByLabel('Time in New York').fill('01:30');
  const warning = page.getByTestId('dst-warning');
  await expect(warning).toContainText('happens twice');
  await expect(page.getByTestId('converter-row').filter({ hasText: 'New York' })).toContainText('EDT');
  await warning.getByRole('button', { name: /Use the second/ }).click();
  await expect(page.getByTestId('converter-row').filter({ hasText: 'New York' })).toContainText('EST');
  await expect(page.getByLabel('Time in London')).toHaveValue('06:30');
});

test('converter: stepping by hours and days, Now returns to live time', async ({ page }) => {
  await open(page, '/converter');
  const date = page.getByTestId('converter-date');
  await expect(date).toHaveText('Thu, Dec 3, 2026');
  await page.getByRole('button', { name: 'Forward one day' }).click();
  await expect(date).toHaveText('Fri, Dec 4, 2026');
  await page.getByRole('button', { name: 'Back one hour' }).click();
  await expect(page.getByLabel('Time in Blantyre')).toHaveValue('07:00');
  await page.getByRole('button', { name: 'Now', exact: true }).first().click();
  await expect(date).toHaveText('Thu, Dec 3, 2026');
  await expect(page.getByText('Live')).toBeVisible();
});

test('timeline: tapping a slot updates every city without page overflow', async ({ page }) => {
  await open(page, '/converter');
  await expect(page.getByTestId('timeline-now')).toBeAttached();
  const cell = page.getByTitle(/^New York: 9:00 AM/).first();
  await cell.scrollIntoViewIfNeeded();
  await cell.click();
  await expect(page.getByLabel('Time in New York')).toHaveValue('09:00');
  await expect(page.getByLabel('Time in London')).toHaveValue('14:00');
  await expect(page.getByTestId('timeline-selection')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('meeting planner explains compromises and exports an .ics file', async ({ page, isMobile }) => {
  await open(page, '/planner');
  await expect(page.getByTestId('no-overlap')).toBeVisible();
  const first = page.getByTestId('suggestion').first();
  await expect(first).toContainText(/early|late/i);
  await expect(first).toContainText('Score');
  test.skip(isMobile, 'File download is exercised on desktop');
  await page.getByLabel('Meeting title').fill('Quarterly sync');
  await first.getByRole('button', { name: /Calendar & share/ }).click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: /Calendar file/ }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^quarterly-sync-\d{8}\.ics$/);
  const ics = readFileSync((await download.path())!, 'utf8');
  expect(ics).toContain('BEGIN:VCALENDAR');
  expect(ics).toContain('SUMMARY:Quarterly sync');
  expect(ics).toMatch(/DTSTART:\d{8}T\d{6}Z/);
});

test('groups: create, switch, and restore the last active group', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Groups' }).click();
  await page.getByLabel('New group name').fill('Clients');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByRole('button', { name: /^Clients/ })).toHaveAttribute('aria-pressed', 'true');
  await addCity(page, 'Accra', /Accra/);
  await page.reload();
  await expect(page.getByRole('button', { name: /^Clients/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('clock-row').filter({ hasText: 'Accra' })).toBeVisible();
  await page.getByRole('button', { name: /^Asia/ }).click();
  await expect(page.getByTestId('clock-row').filter({ hasText: 'Taipei' })).toBeVisible();
});

test('favorites and reordering', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('button', { name: 'Add San Francisco to favorites' }).click();
  await expect(page.getByRole('button', { name: /Favorites\s*1/ })).toBeVisible();
  await page.getByRole('button', { name: /Reorder London/ }).focus();
  await page.keyboard.press('ArrowUp');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  const names = await page.getByTestId('clock-row').allInnerTexts();
  expect(names[1]).toContain('London');
  expect(names[2]).toContain('New York');
});

test('settings: tz version, 24-hour clock, backup export and import', async ({ page }) => {
  await open(page, '/settings');
  await expect(page.getByTestId('tzdata-version')).toHaveText(/^\d{4}[a-z]$/);
  await page.getByRole('radio', { name: '24-hour' }).click();

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export' }).click();
  const download = await downloadPromise;
  const backup = JSON.parse(readFileSync((await download.path())!, 'utf8'));
  expect(backup.format).toBe('worldtime-backup');
  expect(backup.data.settings.hour12).toBe(false);

  backup.data.groups[0].name = 'Imported Work';
  await page.getByTestId('import-input').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  await page.getByRole('button', { name: 'Replace' }).click();
  await page.getByRole('link', { name: 'World Clock' }).first().click();
  await expect(page.getByRole('button', { name: /^Imported Work/ })).toBeVisible();
  await expect(page.getByTestId('here-time')).toContainText('08:00');
});
