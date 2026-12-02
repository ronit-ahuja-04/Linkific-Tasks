import { expect, test } from '@playwright/test';
import { USERS, answer, overflowX, signIn, watchErrors } from './helpers';

// The cross-browser smoke test. playwright.config.ts runs this file in desktop Chrome, Firefox and Safari (WebKit),
// and on an Android phone (Pixel 7) and an iPhone (iPhone 14); the full journeys run in Chrome. It covers what each
// engine could break: rendering and layout, forms and sign-in, client-side routing, the video element, Realtime
// (the notification bell's live channel) and the lazily loaded data layer.

test('a visitor can taste an island without an account', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Try a 3-minute taste first' })).toBeVisible();
  expect(await overflowX(page)).toBeLessThanOrEqual(0);

  await page.getByRole('link', { name: 'Try a 3-minute taste first' }).click();
  await page.getByRole('link', { name: /Code Reef/ }).click();
  await expect(page.getByText('No account needed')).toBeVisible();
  await expect(page.locator('video')).toHaveCount(1);
  await page.getByRole('button', { name: /Try the questions/ }).click();
  await answer(page, 0);
  expect(await overflowX(page)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('a learner signs in, filters Explore, opens an island and checks alerts', async ({ page }) => {
  const errors = watchErrors(page);
  await signIn(page, USERS.maya.email);
  await expect(page).toHaveURL(/\/map/);

  await page.goto('/explore');
  const status = page.getByRole('status').filter({ hasText: /Showing|No islands/ });
  await expect(status).toHaveText(/Showing 1–\d+ of \d+ islands/);
  await page.getByLabel('Guardian').selectOption('nova');
  await expect(page).toHaveURL(/guardian=nova/);
  await expect(status).toHaveText(/Showing 1–\d+ of \d+ island/);
  expect(await overflowX(page)).toBeLessThanOrEqual(0);

  await page.getByRole('link', { name: /Chart Cove/ }).click();
  await expect(page).toHaveURL(/\/map\?island=charts-that-tell-the-truth/);
  await expect(page.getByRole('button', { name: /start here/ })).toBeVisible();

  const bell = page.getByRole('button', { name: /^Notifications/ });
  await bell.click();
  await expect(page.getByRole('dialog', { name: /Notifications/ })).toBeVisible();
  expect(errors).toEqual([]);
});
