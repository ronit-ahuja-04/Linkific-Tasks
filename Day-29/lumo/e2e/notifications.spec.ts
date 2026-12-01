import { expect, test } from '@playwright/test';
import {
  CODE_REEF,
  USERS,
  createLearner,
  pageAs,
  removeUser,
  sql,
  sqlAs,
  stamp,
  forgetNotificationsSince,
} from './helpers';

// Day 28: the notification centre, end to end between two people in two browsers. The database writes the
// notifications (triggers) and Realtime delivers them, so nothing here is faked in the page.
const id = stamp();
const note = `E2E notify ${id}`;
let learner: { id: string; email: string };

test.beforeAll(() => {
  learner = createLearner(`nina_${id}`, 'Nina Notify');
});

const startedAt = new Date().toISOString();

test.afterAll(() => {
  forgetNotificationsSince(startedAt);
  sql(`delete from public.audit_log where target in (select id::text from public.wisp_flags where learner_text = '${note}');
delete from public.notifications where body like '%${note}%';
delete from public.wisp_flags where learner_text = '${note}';`);
  removeUser(learner.email);
});

test('a reviewed report reaches the learner live, and opening it marks it read', async ({
  browser,
}) => {
  const nina = await pageAs(browser, learner.email);
  await nina.page.goto(`/map?island=${CODE_REEF.slug}`);
  const bell = nina.page.getByRole('button', { name: /^Notifications/ });

  await test.step('a new learner starts with an empty, friendly inbox', async () => {
    await expect(bell).toHaveAccessibleName('Notifications');
    await bell.click();
    await expect(nina.page.getByText('All quiet on the isles')).toBeVisible();
    await nina.page.getByRole('button', { name: 'Close' }).click();
  });

  // Nina reports a question (as herself, through the same function the Report dialog calls).
  const question =
    sql(`select q.id from questions q join lessons l on l.id = q.lesson_id join units u on u.id = l.unit_id
    where u.course_id = '${CODE_REEF.id}' and u.published and l.deleted_at is null order by u.position, l.position limit 1`);
  sqlAs(learner.id, `select public.report_content('${question}', 'other', '${note}');`);

  await test.step('the admin is told about the report, live', async () => {
    const admin = await pageAs(browser, USERS.admin.email);
    await admin.page.goto('/admin');
    await admin.page.getByRole('button', { name: /^Notifications/ }).click();
    await expect(admin.page.getByText(new RegExp(`Other: ${note}`))).toBeVisible();
    await admin.page.getByRole('button', { name: 'Close' }).click();

    const card = admin.page.locator('li').filter({ hasText: note });
    await card.getByLabel('Note (optional)').fill('Clarified the wording');
    await card.getByRole('button', { name: 'Fixed it' }).click();
    await expect(admin.page.getByText('Marked as fixed.')).toBeVisible();
    expect(admin.errors).toEqual([]);
    await admin.close();
  });

  await test.step('Nina sees it arrive without reloading: a toast and the badge', async () => {
    await expect(nina.page.getByText('Your report was reviewed').first()).toBeVisible();
    await expect(bell).toHaveAccessibleName('Notifications, 1 unread');
  });

  await test.step('opening it takes her to the lesson and marks it read', async () => {
    await bell.click();
    const item = nina.page.getByRole('button', { name: /^(Unread: )?Your report was reviewed/ });
    await expect(item).toContainText('Clarified the wording');
    await item.click();
    await nina.page.waitForURL(/\/learn\//);
    await expect(bell).toHaveCount(0); // the lesson player is full screen
    await nina.page.goto(`/map?island=${CODE_REEF.slug}`);
    await expect(nina.page.getByRole('button', { name: /^Notifications/ })).toHaveAccessibleName(
      'Notifications',
    );
    expect(
      sql(`select count(*) from notifications where user_id = '${learner.id}' and read_at is null`),
    ).toBe('0');
  });

  await test.step('she can clear it', async () => {
    await nina.page.getByRole('button', { name: /^Notifications/ }).click();
    await nina.page.getByRole('button', { name: /^Clear “Your report was reviewed”/ }).click();
    await expect(nina.page.getByText('All quiet on the isles')).toBeVisible();
    expect(sql(`select count(*) from notifications where user_id = '${learner.id}'`)).toBe('0');
  });

  expect(nina.errors).toEqual([]);
  await nina.close();
});
