import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * Airplane-mode test: load once online so the service worker caches the app,
 * then cut the network and use every core feature.
 */
test.describe.configure({ mode: 'serial' });

test('every core feature works offline after the first visit', async ({ page, context, isMobile }) => {
  test.setTimeout(90_000);
  await page.goto('/settings');
  await expect(page.getByTestId('offline-status')).toHaveText(/Ready to work offline/, { timeout: 45_000 });

  // ---- airplane mode
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await page.getByRole('link', { name: 'World Clock' }).first().click();
  await expect(page.getByTestId('here-name')).toHaveText('Blantyre');
  await expect(page.getByTestId('network-status')).toContainText('Offline · everything still works');

  // Search for a city that was never selected before (city database is cached).
  await page.getByRole('button', { name: 'Add city', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('searchbox').fill('Ulaanbaatar');
  await dialog.getByRole('button', { name: /Ulaanbaatar/ }).first().click();
  await expect(page.getByTestId('clock-row').filter({ hasText: 'Ulaanbaatar' })).toContainText('UTC+8');

  // Converter and timeline.
  await page.getByRole('link', { name: 'Converter' }).first().click();
  await page.getByLabel('Time in London').fill('12:00');
  await expect(page.getByLabel('Time in Ulaanbaatar')).toHaveValue('20:00');
  await page.getByTitle(/^New York: 9:00 AM/).first().click();
  await expect(page.getByLabel('Time in New York')).toHaveValue('09:00');

  // Meeting planner and calendar file generation.
  await page.getByRole('link', { name: 'Planner' }).first().click();
  await expect(page.getByTestId('suggestion').first()).toBeVisible();
  if (!isMobile) {
    await page.getByTestId('suggestion').first().getByRole('button', { name: /Calendar & share/ }).click();
    await expect(page.getByRole('button', { name: 'Google Calendar' })).toBeDisabled();
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Calendar file/ }).click();
    const ics = readFileSync((await (await downloadPromise).path())!, 'utf8');
    expect(ics).toContain('BEGIN:VEVENT');
    await page.getByRole('button', { name: 'Done' }).click();
  }

  // Groups.
  await page.getByRole('button', { name: /^Asia/ }).click();
  await expect(page.getByText('Taipei').first()).toBeVisible();

  // Close the app and reopen it while still offline, directly on a deep link.
  await page.close();
  const reopened = await context.newPage();
  await reopened.goto('/planner');
  await expect(reopened.getByRole('heading', { name: 'Meeting Planner' })).toBeVisible();
  await expect(reopened.getByRole('button', { name: /^Asia/ })).toHaveAttribute('aria-pressed', 'true');
  await reopened.getByRole('link', { name: 'World Clock' }).first().click();
  await reopened.getByRole('button', { name: /^Work/ }).click();
  await expect(reopened.getByTestId('clock-row').filter({ hasText: 'Ulaanbaatar' })).toBeVisible();

  await context.setOffline(false);
});

test('saved data survives a service worker / cache replacement (app update)', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Groups' }).click();
  await page.getByLabel('New group name').fill('Keep me');
  await page.getByRole('button', { name: 'Create' }).click();
  // Simulate a deployment replacing the service worker and every cache.
  await page.evaluate(async () => {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map((r) => r.unregister()));
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
  });
  await page.reload();
  await expect(page.getByRole('button', { name: /^Keep me/ })).toHaveAttribute('aria-pressed', 'true');
});
