import { expect, test, type Page } from '@playwright/test';

// Final testing in production, safe to run against the live site: npm run e2e:prod
//
// Read-only by design. It never signs up, signs in or writes anything: it opens the public pages, takes a taste
// (graded on the server, nothing saved), tries a made-up email at sign-in, and checks headers, caching, the bundle
// and the error pages, in every browser and device project. Journeys that need an account are covered locally by
// the other specs (the same code), and by hand on the live site with a real account (docs/DEPLOYMENT.md).

/** Uncaught errors, console errors and 5xx responses. Expected 4xx answers (a refused sign-in) are left out. */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (
      m.type() === 'error' &&
      !/status of 4\d\d/.test(m.text()) &&
      !/^Button failed to load, iconName = /.test(m.text())
    )
      errors.push(m.text());
  });
  page.on('response', (r) => {
    if (r.status() >= 500) errors.push(`${r.status()} ${r.url()}`);
  });
  return errors;
}

const overflowX = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test('every public page loads cleanly and fits the screen', async ({ page }) => {
  const errors = watchErrors(page);
  const pages: [string, RegExp][] = [
    ['/', /Start my adventure/],
    ['/taste', /taste/i],
    ['/login', /Sign in/],
    ['/register', /Create my account/],
    ['/forgot-password', /Forgot your password/],
  ];
  for (const [path, text] of pages) {
    await page.goto(path);
    await expect(page.getByText(text).first()).toBeVisible();
    expect(await overflowX(page), `sideways scrolling on ${path}`).toBeLessThanOrEqual(0);
  }
  expect(errors).toEqual([]);
});

test('a visitor tastes an island: the server grades the answer', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/taste');
  await page.getByRole('link', { name: /Code Reef/ }).click();
  await expect(page.getByText('No account needed')).toBeVisible();
  const questions = page.getByRole('button', { name: /Try the questions/ });
  if (await questions.isVisible()) await questions.click();
  const graded = page.waitForResponse((r) => /\/rpc\/taste_check/.test(r.url()));
  await page.getByRole('radio').first().click();
  await page.getByRole('button', { name: 'Check', exact: true }).click();
  expect((await graded).status()).toBe(200);
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('sign-in refuses a wrong password politely, and private pages need an account', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await page.goto('/explore');
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Email').fill('nobody@example.invalid');
  await page.getByLabel('Password', { exact: true }).fill('not-a-real-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('That email and password don’t match.')).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
  expect(errors).toEqual([]);
});

test('wrong addresses get friendly pages', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/no-such-page');
  await expect(page.getByRole('heading', { name: /isn’t on the map/ })).toBeVisible();
  await page.goto('/verify/NOT-A-CODE');
  await expect(page.getByRole('heading', { name: 'No certificate with this code' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('security headers, caching and the bundle are production-grade', async ({ page, request }) => {
  const res = await request.get('/');
  const h = res.headers();
  const csp = h['content-security-policy'] ?? '';
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("object-src 'none'");
  expect(h['x-content-type-options']).toBe('nosniff');
  expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(h['permissions-policy']).toContain('camera=()');
  if (new URL(res.url()).protocol === 'https:') {
    expect(h['strict-transport-security']).toContain('max-age=');
  }

  // A deep link is served by the app (SPA rewrite), not a server 404.
  expect((await request.get('/explore')).status()).toBe(200);

  // Hashed assets are cached for a year, and no secret key is in any script.
  const html = await res.text();
  const scripts = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.js)"/g)].map((m) => m[1] ?? '');
  expect(scripts.length).toBeGreaterThan(0);
  if (new URL(res.url()).protocol === 'https:') {
    // Vercel's rule from vercel.json (vite preview, locally, doesn't apply it).
    const first = await request.get(scripts[0] ?? '/');
    expect(first.headers()['cache-control']).toContain('immutable');
  }

  // Every JWT in the JavaScript must be the public anon key; the environment points at Supabase.
  await page.goto('/taste');
  await page.getByRole('link', { name: /Code Reef/ }).waitFor();
  const all = await page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .map((e) => e.name)
      .filter((u) => u.includes('/assets/') && u.endsWith('.js')),
  );
  for (const url of new Set([...scripts.map((s) => new URL(s, res.url()).href), ...all])) {
    const body = await (await request.get(url)).text();
    expect(body).not.toMatch(/sb_secret_[A-Za-z0-9]/);
    for (const jwt of body.match(/eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,}/g) ?? []) {
      const claims = JSON.parse(Buffer.from(jwt.split('.')[1] ?? '', 'base64url').toString());
      expect(claims.role, `a non-public key in ${url}`).toBe('anon');
    }
  }
});
