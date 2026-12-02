import { expect, test } from '@playwright/test';
import {
  USERS,
  createLearner,
  forgetNotificationsSince,
  pageAs,
  removeUser,
  sql,
  stamp,
} from './helpers';

// Day 28: the admin console's people list (search, role filter, sorting, pages) and the filtered, paged log.
const id = stamp();
const startedAt = new Date().toISOString();
const people: { id: string; email: string }[] = [];

test.beforeAll(() => {
  for (let n = 1; n <= 11; n++) {
    people.push(
      createLearner(
        `pager_${id}_${String(n).padStart(2, '0')}`,
        `Pager Person ${String(n).padStart(2, '0')}`,
      ),
    );
  }
});

test.afterAll(() => {
  sql(
    `delete from public.audit_log where target in (${people.map((p) => `'${p.id}'`).join(', ')})`,
  );
  for (const p of people) removeUser(p.email);
  forgetNotificationsSince(startedAt);
});

test('people: search, pages, a role change that the filter and the log reflect', async ({
  browser,
}) => {
  const admin = await pageAs(browser, USERS.admin.email);
  const p = admin.page;
  await p.goto('/admin');
  await p.getByRole('tab', { name: 'People & roles' }).click();
  const status = p
    .getByRole('tabpanel')
    .getByRole('status')
    .filter({ hasText: /Showing|No people/ });

  await test.step('search finds the 11 people, across two pages', async () => {
    await p.getByLabel('Search people').fill('pager person');
    await expect(status).toHaveText('Showing 1–10 of 11 people');
    await p
      .getByRole('navigation', { name: 'People pages' })
      .getByRole('button', { name: /Next/ })
      .click();
    await expect(status).toHaveText('Showing 11–11 of 11 people');
    await expect(p.getByRole('cell', { name: 'Pager Person 11', exact: true })).toBeVisible();
  });

  await test.step('a role change shows in the role filter and in the log', async () => {
    await p.getByLabel('Role for Pager Person 11').selectOption('instructor');
    await expect(p.getByText('Pager Person 11 is now an instructor.')).toBeVisible();
    await p.getByLabel('Role', { exact: true }).selectOption('instructor');
    await expect(p.getByRole('cell', { name: 'Pager Person 11', exact: true })).toBeVisible();
    await expect(status).toHaveText('Showing 1–1 of 1 person');

    await p.getByRole('tab', { name: 'Activity' }).click();
    await p.getByLabel('Show').selectOption('set_role');
    const first = p.getByRole('tabpanel').getByRole('listitem').first();
    await expect(first).toContainText('Lumo Admin');
    await expect(first).toContainText('(learner → instructor)');
  });

  expect(admin.errors).toEqual([]);
  await admin.close();
});

test('the log pages through its entries', async ({ browser }) => {
  const total = Number(sql(`select count(*) from public.audit_log`));
  test.skip(total <= 10, 'Needs more than one page of log entries');
  const admin = await pageAs(browser, USERS.admin.email);
  await admin.page.goto('/admin');
  await admin.page.getByRole('tab', { name: 'Activity' }).click();
  const status = admin.page.getByRole('tabpanel').getByRole('status');
  await expect(status).toHaveText(`Showing 1–10 of ${total} entries`);
  await admin.page.getByRole('button', { name: 'Page 2' }).click();
  await expect(status).toHaveText(new RegExp(`Showing 11–\\d+ of ${total} entries`));
  expect(admin.errors).toEqual([]);
  await admin.close();
});
