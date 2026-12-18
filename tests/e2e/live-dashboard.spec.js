import { test, expect } from '@playwright/test';
import { sampleSessions } from '../../src/pages/dashboard/data/sampleSessions.js';

test('redirects to login when unauthenticated, returns to #/dashboard/live after login, and keeps auth across sidebar clicks', async ({ page }) => {
  await page.route('**/*userlogin*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        username: 'tester',
        _id: 'mongo-id-1',
        cred: 1,
        apikey: 'test-key',
      }),
    });
  });

  await page.route('**/*getdocs*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: sampleSessions }),
    });
  });

  // 1. Direct visit to #/dashboard/live while logged out -> redirects to #/login
  await page.goto('/#/dashboard/live');
  await expect(page).toHaveURL(/#\/login/);

  // 2. Login -> redirects back to #/dashboard/live
  await page.locator('#email').fill('tester@example.com');
  await page.locator('#password').fill('secret');
  await page.getByRole('button', { name: /sign in/i }).click();

  await expect(page).toHaveURL(/#\/dashboard\/live/);
  await expect(page.getByText('Live Activity Dashboard')).toBeVisible({ timeout: 15000 });
  await expect(page.getByText('Active users', { exact: true })).toBeVisible();

  // Verify Log out button lives inside static .dashboard-header on the right, not inside .dashboard-content
  await expect(page.locator('.dashboard-header .dashboard-logout-btn')).toBeVisible();
  await expect(page.locator('.dashboard-content .dashboard-logout-btn')).toHaveCount(0);
  const headerBox = await page.locator('.dashboard-header').boundingBox();
  const logoutBox = await page.locator('.dashboard-header .dashboard-logout-btn').boundingBox();
  expect(headerBox).not.toBeNull();
  expect(logoutBox).not.toBeNull();
  expect(logoutBox.x).toBeGreaterThan(headerBox.x + headerBox.width / 2);

  // 3. Reloading #/dashboard/live keeps session active (does not kick back to #/login)
  await page.reload();
  await expect(page).toHaveURL(/#\/dashboard\/live/);
  await expect(page.getByText('Live Activity Dashboard')).toBeVisible({ timeout: 15000 });

  // 4. Clicking other sidebar items does not redirect to #/login
  await page.getByRole('button', { name: 'History' }).click();
  await expect(page).toHaveURL(/#\/history/);
  await expect(page.locator('.dashboard-layout')).toBeVisible();

  await page.getByRole('button', { name: 'Migration Status' }).click();
  await expect(page).toHaveURL(/#\/dashboard\/migration-status/);
  await expect(page.locator('.dashboard-layout')).toBeVisible();

  await page.getByRole('button', { name: 'Documents' }).click();
  await expect(page).toHaveURL(/#\/doc-dashboard/);
  await expect(page.locator('.dashboard-layout')).toBeVisible();

  await page.getByRole('button', { name: /Live Activity/i }).click();
  await expect(page).toHaveURL(/#\/dashboard\/live/);
  await expect(page.getByText('Live Activity Dashboard')).toBeVisible({ timeout: 15000 });
});
