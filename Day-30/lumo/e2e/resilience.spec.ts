import { expect, test } from '@playwright/test';
import { CODE_REEF, PASSWORD, USERS, pageAs, signIn, watchErrors } from './helpers';

// Edge cases and error scenarios: bad input, wrong addresses, the wrong role, a failing server and a dropped
// connection. Each one should end in a clear message and a way forward, never a blank or broken screen.

test('sign-in and sign-up catch bad input before anything is sent, and explain a wrong password', async ({
  page,
}) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Enter an email like name@example.com.' }),
  ).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'Enter your password.' })).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);

  await page.getByLabel('Email').fill(USERS.maya.email);
  await page.getByLabel('Password', { exact: true }).fill('not-her-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('That email and password don’t match.')).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);

  await page.goto('/register');
  await page.getByLabel('Email').fill('not-an-email');
  await page.getByLabel('Password', { exact: true }).fill('short');
  await page.getByRole('button', { name: 'Create my account' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'What should Wisp call you?' }),
  ).toBeVisible();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Enter an email like name@example.com.' }),
  ).toBeVisible();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Use at least 8 characters.' }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/register$/);
});

test('a signed-out visitor is sent to sign in, then back to where they were going', async ({
  page,
}) => {
  await page.goto('/explore');
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Email').fill(USERS.maya.email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/explore/);
});

test('a learner who opens a staff address lands on their own map', async ({ page }) => {
  await signIn(page, USERS.maya.email);
  for (const path of ['/admin', '/studio']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/map/);
  }
});

test('wrong addresses inside the app get a friendly answer, not a blank page', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/verify/NOT-A-CODE');
  await expect(page.getByRole('heading', { name: 'No certificate with this code' })).toBeVisible();

  await page.goto('/taste/no-such-island');
  await expect(page.getByText('This island can’t be tasted')).toBeVisible();
  await page.getByRole('link', { name: 'Pick another island' }).click();
  await expect(page).toHaveURL(/\/taste$/);

  await signIn(page, USERS.maya.email);
  await page.goto('/learn/00000000-0000-4000-8000-000000000000');
  await expect(page.getByText('This lesson isn’t on the map')).toBeVisible();
  await page.goto('/map?island=no-such-island');
  await expect(page.getByText('This island isn’t on the map')).toBeVisible();
  await page.getByRole('link', { name: 'Find an island' }).click();
  await expect(page).toHaveURL(/\/explore/);
  expect(errors).toEqual([]);
});

test('when the server fails, Explore says so and recovers with Try again', async ({ browser }) => {
  const maya = await pageAs(browser, USERS.maya.email);
  const p = maya.page;
  let failing = true;
  await p.route('**/rest/v1/courses?*', (route) =>
    failing
      ? route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: '{"message":"down"}',
        })
      : route.fallback(),
  );
  await p.goto('/explore');
  await expect(p.getByText('Couldn’t load islands')).toBeVisible();
  await expect(p.getByText('Something went wrong on our side. Please try again.')).toBeVisible();
  failing = false;
  await p.getByRole('button', { name: 'Try again' }).click();
  await expect(p.getByText(/Showing 1–\d+ of \d+ islands/)).toBeVisible();
  await maya.close();
});

test('going offline shows a banner, and coming back says so', async ({ browser }) => {
  const maya = await pageAs(browser, USERS.maya.email);
  const p = maya.page;
  await p.goto(`/map?island=${CODE_REEF.slug}`);
  await p.context().setOffline(true);
  await expect(
    p.getByText('You’re offline. Answers can’t be checked until you’re back.'),
  ).toBeVisible();
  await p.context().setOffline(false);
  await expect(p.getByText('Back online. Carry on!')).toBeVisible();
  await expect(p.getByText('You’re offline.', { exact: false })).toHaveCount(0);
  await maya.close();
});
