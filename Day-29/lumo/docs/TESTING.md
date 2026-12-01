# Testing

Four layers, from the database up to real browsers on phones.

| Layer                | Tool                                        | Count                                            | Command                                                 |
| -------------------- | ------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------- |
| Database rules       | pgTAP, inside the real Postgres             | 146 tests in 10 files                            | `npm run db:test`                                       |
| Units and components | Vitest + Testing Library (jsdom)            | 66 tests in 10 files                             | `npm test`                                              |
| End to end           | Playwright, real browsers, local stack      | 44 runs (36 tests; the smoke test in 5 browsers) | `npm run e2e`                                           |
| Performance          | Lighthouse (mobile profile), bundle budgets | 4 pages; 3 budgets                               | `npm run build && npm run lighthouse && npm run bundle` |

Plus `npm run typecheck`, `npm run lint` (oxlint, including no `console` calls) and `npm run format:check`.

## Database (pgTAP)

`supabase/tests/database/` proves the security rules where they live: who can read and write each table, that
answer keys stay hidden, that Light and roles change only through their functions, that learners can't grade
themselves, that new tables start with no privileges, and that triggers write the right notifications. They run in
a transaction against the local stack and leave nothing behind.

## Units and components (Vitest)

`test/` covers the pure logic and the tricky components: validation rules, the error model, slugs, pagination maths,
the path's lesson states, Wisp's lines, the rich-text parser and renderer (including `javascript:` links and HTML
input), image cropping, the Redux slices and preference loading, forms, the pager, the notification list, and the AI pipeline's draft
checks and code sandbox.

## End to end (Playwright)

The tests run against the local Supabase stack and the dev server (started automatically). They create their own
accounts and islands and delete them afterwards, files included; `e2e/helpers.ts` refuses to run unless `.env`
points at a local database, so they can never touch production. Every test fails on an uncaught error, a console
error or any 5xx response.

### User flows

| Spec                    | What it proves                                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `learner.spec.ts`       | A visitor tastes an island, signs up, meets Wisp, takes a video lesson, gets an explanation for a wrong answer, reports a question, clears missed questions, reviews the fog the next day, gets a kind welcome back after days away, earns a certificate a stranger can verify, and the admin closes the report                                                                                   |
| `staff.spec.ts`         | An instructor's forms reject bad input, uploads reject the wrong file type, a video uploads and plays, notes and a cover are added, a question is saved with its key, reordering is optimistic and snaps back on a server error, the island is sent for review and published, and a learner finds it. With the worker: Wisp drafts a unit that can't be published until every question is checked |
| `notifications.spec.ts` | A reviewed report reaches the learner live in a second browser, opening it marks it read, and it can be cleared                                                                                                                                                                                                                                                                                   |
| `explore.spec.ts`       | Filters, sorting and pages together, in the URL, Back, an out-of-range page, the remembered sort, and Calmer motion                                                                                                                                                                                                                                                                               |
| `admin.spec.ts`         | People search, role filter and pages; a role change shows in the filter and the activity log                                                                                                                                                                                                                                                                                                      |
| `auth.spec.ts`          | A forgotten password reset from the real (local) email, and the 404 island                                                                                                                                                                                                                                                                                                                        |

### Edge cases and error scenarios (`resilience.spec.ts`)

- Sign-in and sign-up validate before anything is sent; a wrong password gets a clear message.
- A signed-out visitor is sent to sign in, then returned to where they were going.
- A learner opening staff pages lands on their map.
- Wrong addresses (an unknown certificate code, island, lesson or taste link) get a friendly page with a way out.
- When the server fails (a 503 from the API), Explore says so and recovers with **Try again**.
- Going offline shows a banner; coming back says so.

Elsewhere: a taken course link, duplicate options, a too-small image, a wrong file type, a page past the end, a
server refusing a reorder, an empty inbox, a second report on the same day.

### Browsers and devices

`browsers.spec.ts` (taste without an account, sign-in, Explore filters, opening an island, the notification panel,
no sideways scrolling, no console errors) runs in every project in `playwright.config.ts`:

| Project   | Engine                      | Device                                       | Result (Day 29)                                                                                                                 |
| --------- | --------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `chrome`  | Chromium (installed Chrome) | Desktop 1280×800                             | Pass (also runs every other spec)                                                                                               |
| `safari`  | WebKit                      | Desktop Safari                               | Pass                                                                                                                            |
| `android` | Chromium                    | Pixel 7 (touch, 412 px, mobile user agent)   | Pass                                                                                                                            |
| `iphone`  | WebKit                      | iPhone 14 (touch, 390 px, mobile user agent) | Pass                                                                                                                            |
| `firefox` | Gecko                       | Desktop Firefox                              | Not verified: Playwright's Firefox build doesn't launch on the development Mac. Run it with `npm run e2e:firefox` where it does |

### Accessibility (`a11y.spec.ts`)

axe-core (WCAG 2.1 A and AA) on 18 pages for all four roles, at phone (375 px) and tablet (768 px) widths, plus the
open notification panel and the studio editors. Any serious or critical violation fails the test, and so does
sideways scrolling. Every page currently has zero violations. Keyboard use is covered inside the journeys (quiz keys,
tab order in dialogs, tabs with arrow keys).

### Against the production build

```bash
npm run build && npx vite preview --port 5181
LUMO_E2E_URL=http://localhost:5181 npm run e2e
```

`vite preview` serves the same security headers as Vercel, so this also proves the Content-Security-Policy blocks
nothing the app needs.

## Performance

**Lighthouse** (production build, mobile profile: slow 4G and a 4× slower CPU), Day 29:

| Page        | Performance | Accessibility | Best practices | SEO | LCP   |
| ----------- | ----------- | ------------- | -------------- | --- | ----- |
| `/`         | 95          | 100           | 100            | 100 | 2.8 s |
| `/taste`    | 95          | 100           | 100            | 100 | 2.7 s |
| `/login`    | 93          | 100           | 100            | 100 | 3.0 s |
| `/register` | 94          | 100           | 100            | 100 | 2.9 s |

Before Day 29's optimisations: 91, 91, 84 and 92.

**Bundle budgets** (`npm run bundle`, gzip): first-load JavaScript 136.7 kB (budget 150), first-load CSS 9.4 kB
(budget 15), largest lazy chunk 54.9 kB, supabase-js (budget 60).

## Running everything

```bash
npm run db:start && npm run env:local        # once
npm run typecheck && npm run lint && npm run format:check
npm test
npm run db:test
npm run e2e                                  # about 4 minutes
LUMO_E2E_WORKER=1 npm run e2e                # with `npm run worker` running: includes the Wisp draft
npm run build && npm run bundle && npm run lighthouse
```
