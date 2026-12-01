import { expect, test } from '@playwright/test';
import { USERS, signIn, sql, watchErrors } from './helpers';

// Day 28: Explore's filters, sorting and pages against the real database. Expected numbers are read from the
// database too, so the test holds as islands are added.
const live = (where = 'true') =>
  Number(
    sql(`select count(*) from courses where status = 'live' and deleted_at is null and ${where}`),
  );

test('filters, sorting and pages work together, live in the URL, and the sort is remembered', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await signIn(page, USERS.maya.email);
  await page.goto('/explore');
  const total = live();
  const status = page.getByRole('status').filter({ hasText: /Showing|No islands/ });

  await test.step('page 1 of all islands, with an exact count', async () => {
    await expect(status).toHaveText(`Showing 1–${Math.min(6, total)} of ${total} islands`);
    await expect(page.getByRole('button', { name: 'Page 1' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  await test.step('next page, and Back returns to the previous view', async () => {
    await page.getByRole('button', { name: /Next/ }).click();
    await expect(page).toHaveURL(/page=2/);
    await expect(status).toHaveText(`Showing 7–${Math.min(12, total)} of ${total} islands`);
    await page.goBack();
    await expect(status).toHaveText(`Showing 1–${Math.min(6, total)} of ${total} islands`);
  });

  await test.step('a guardian filter narrows it and starts again at page 1', async () => {
    await page.getByRole('button', { name: /Next/ }).click();
    await expect(page).toHaveURL(/page=2/);
    await page.getByLabel('Guardian').selectOption('nova');
    const nova = live(`guardian = 'nova'`);
    await expect(status).toHaveText(
      `Showing 1–${Math.min(6, nova)} of ${nova} island${nova === 1 ? '' : 's'}`,
    );
    await expect(page).not.toHaveURL(/page=/);
    await page.getByLabel('Level').selectOption('intermediate');
    const both = live(`guardian = 'nova' and level = 'intermediate'`);
    await expect(status).toHaveText(both ? new RegExp(`of ${both} island`) : 'No islands found');
  });

  await test.step('"My islands" shows only the ones she has started', async () => {
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await page.getByRole('button', { name: 'My islands' }).click();
    const mine = Number(
      sql(`select count(*) from enrollments e join courses c on c.id = e.course_id
      where e.user_id = '${USERS.maya.id}' and c.status = 'live' and c.deleted_at is null`),
    );
    await expect(status).toHaveText(mine ? new RegExp(`of ${mine} island`) : 'No islands found');
    await page.getByRole('button', { name: 'All islands' }).click();
  });

  await test.step('"Newest first" puts the newest island on top, and is remembered next visit', async () => {
    await page.getByLabel('Sort by').selectOption('newest');
    const newest = sql(`select island_name from courses where status = 'live' and deleted_at is null
      order by created_at desc, id limit 1`);
    await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText(newest);
    await page.goto('/explore'); // no sort in the URL: the saved preference applies
    await expect(page.getByLabel('Sort by')).toHaveValue('newest');
    await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText(newest);
    await page.getByLabel('Sort by').selectOption('az'); // leave it as we found it
  });

  await test.step('a page number past the end lands on the last real page', async () => {
    await page.goto('/explore?page=99');
    const last = Math.ceil(total / 6);
    await expect(page).toHaveURL(new RegExp(`page=${last}`));
    await expect(page.getByRole('button', { name: `Page ${last}` })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(status).toHaveText(new RegExp(`of ${total} islands`));
  });

  expect(errors).toEqual([]);
});

test('"Calmer motion" turns animations off and is remembered after a reload', async ({ page }) => {
  await signIn(page, USERS.maya.email);
  await page.goto('/me');
  const toggle = page.getByRole('switch', { name: 'Calmer motion' });
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Calmer motion' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
  // Page transitions are now effectively instant.
  const duration = await page.evaluate(
    () => getComputedStyle(document.querySelector('.animate-page')!).animationDuration,
  );
  expect(duration).toBe('1e-05s');
  await page.getByRole('switch', { name: 'Calmer motion' }).click();
  await expect(page.locator('html')).not.toHaveAttribute('data-motion', 'reduce');
});
