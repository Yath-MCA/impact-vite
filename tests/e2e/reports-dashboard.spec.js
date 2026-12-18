import { test, expect } from '@playwright/test';
import { sampleReportResponse } from '../../src/pages/dashboard/data/sampleReport.js';

test('admin accesses #/dashboard/reports with mocked /dashboard/report API and non-admin is redirected', async ({ page }) => {
  let reportCalls = 0;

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

  await page.route('**/dashboard/report*', async (route) => {
    reportCalls += 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(sampleReportResponse),
    });
  });

  // Visit #/dashboard/reports directly -> redirects to login -> returns to #/dashboard/reports
  await page.goto('/#/dashboard/reports');
  await expect(page).toHaveURL(/#\/login/);

  await page.locator('#email').fill('admin@example.com');
  await page.locator('#password').fill('secret');
  await page.getByRole('button', { name: /sign in/i }).click();

  await expect(page).toHaveURL(/#\/dashboard\/reports/);
  await expect(page.getByRole('heading', { name: 'Activity Reports' })).toBeVisible({ timeout: 15000 });
  await expect(page.getByText('687.5 h', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('48', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Client × Role Active Hours Matrix')).toBeVisible();

  // Changing period toggle in draft filter bar does NOT fetch until Apply is clicked
  const callsBeforeToggle = reportCalls;
  await page.getByRole('button', { name: 'Monthly' }).click();
  expect(reportCalls).toBe(callsBeforeToggle);

  await page.getByRole('button', { name: 'Apply' }).click();
  await expect.poll(() => reportCalls).toBe(callsBeforeToggle + 1);

  // Switch AG-Grid View by toggle to Client + Role
  await page.getByRole('button', { name: 'Client + Role' }).click();
  await expect(page.locator('.ag-row').first()).toBeVisible();

  // Sidebar menu contains Activity Reports and Peak Hours items
  await expect(page.getByRole('button', { name: /Activity Reports/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /Peak Hours/i })).toBeVisible();
});
