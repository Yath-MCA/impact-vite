import { test, expect } from '@playwright/test';
import { samplePeakResponse } from '../../src/pages/dashboard/data/samplePeak.js';

test('opens #/dashboard/peak-hours as admin with mocked /dashboard/peak-hours API and enforces admin guard', async ({ page }) => {
  let peakCalls = 0;

  await page.route('**/*userlogin*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        username: 'admin-tester',
        _id: 'u-admin-1',
        pos: 10,
        cred: 1,
        apikey: 'test-key',
      }),
    });
  });

  await page.route('**/dashboard/peak-hours*', async (route) => {
    peakCalls += 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(samplePeakResponse),
    });
  });

  await page.goto('/#/dashboard/peak-hours');
  await expect(page).toHaveURL(/#\/login/);

  await page.locator('#email').fill('admin@example.com');
  await page.locator('#password').fill('secret');
  await page.getByRole('button', { name: /sign in/i }).click();

  await expect(page).toHaveURL(/#\/dashboard\/peak-hours/);
  await expect(page.getByRole('heading', { name: 'Peak Hours' })).toBeVisible({ timeout: 15000 });
  await expect(page.getByText('Tue 14:00-15:00').first()).toBeVisible();
  await expect(page.getByRole('grid', { name: /Weekday and hour activity matrix/i })).toBeVisible();

  // Switching metric toggle is client-side (does not refetch)
  const callsBeforeMetric = peakCalls;
  await page.getByRole('button', { name: 'Peak users' }).click();
  expect(peakCalls).toBe(callsBeforeMetric);

  // Changing preset in draft does NOT refetch until Apply is clicked
  await page.getByLabel('Date range preset').selectOption('last_7_days');
  expect(peakCalls).toBe(callsBeforeMetric);

  await page.getByRole('button', { name: 'Apply' }).click();
  await expect.poll(() => peakCalls).toBe(callsBeforeMetric + 1);

  // Clicking a Top Slots row highlights a cell in the heatmap
  await page.locator('.ag-row').first().click();
  await expect(page.locator('.peak-heatmap-cell.is-selected')).toHaveCount(1);
});

test('non-admin user is redirected away from #/dashboard/peak-hours and #/dashboard/reports', async ({ page }) => {
  await page.route('**/*userlogin*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        username: 'regular-user',
        _id: 'u-regular-1',
        pos: 1,
        cred: 1,
        apikey: 'test-key',
      }),
    });
  });

  await page.goto('/#/login');
  await page.locator('#email').fill('user@example.com');
  await page.locator('#password').fill('secret');
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page).toHaveURL(/#\/dashboard/);

  await page.goto('/#/dashboard/peak-hours');
  await expect(page).toHaveURL(/#\/dashboard$/);

  await page.goto('/#/dashboard/reports');
  await expect(page).toHaveURL(/#\/dashboard$/);
});
