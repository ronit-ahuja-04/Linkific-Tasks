# Security

Lumo's security model in one line: **the browser is never trusted; Postgres decides everything.** This page explains
the model and records the Day 29 security review.

## The model

- **Only public values reach the browser:** the Supabase URL and the anon (publishable) key. Every request also
  carries the signed-in person's own token. The service key and the AI key never leave the server or the worker.
- **Every table has Row Level Security.** Live courses are public; drafts are visible to their owner and admins;
  progress, attempts, certificates and notifications are private to their owner.
- **Answer keys live in a table learners can't read.** Answers are graded on the server by `submit_answer()`,
  which reveals the right option only after an answer is recorded.
- **Scores and roles change only inside `SECURITY DEFINER` functions** with their own checks: Light once per
  lesson, the flame in the learner's own timezone, review Light only for ideas that were actually due, roles only
  by admins (never removing the last admin), all audit-logged.
- **Explicit privileges:** visitors can read only the catalogue; signed-in people get only the table rights their
  policies use (learners can update just their name, handle, timezone, goal and persona). New tables start with no
  privileges, locally as in the cloud, and a pgTAP test (`08_privileges`) checks both.
- **Private media:** lesson videos and covers sit in a private bucket under `<course id>/…`, readable only through
  short-lived signed links by people who can see the course. The database refuses a cover path outside the course's
  own folder.
- **AI content is never shown unreviewed:** drafted units stay hidden until a person checks every question.

See [API.md](API.md) for what each table and function allows.

### Rule by rule

- **Every table has Row Level Security.** Live courses are public; drafts are visible only to their owner and admins.
- **Answer keys live in their own table** that learners can't read at all. Answers are graded by `submit_answer()` on the server, which reveals the key only after an answer is committed.
- **Points can't be faked.** Learners have column-level update rights only on their name, handle, timezone, goal and Wisp persona. Light, flames and roles change only inside `SECURITY DEFINER` functions.
- **Light is awarded once per lesson** (`complete_lesson()`), and the daily flame is computed in the learner's own timezone, with an Ember covering one missed day.
- **New accounts are always learners**, whatever the sign-up form sends. Roles change only through `set_user_role()`: admin-only, written to the audit log, and it refuses to remove the last admin.
- **Status rules:** instructors move their course between draft and in review; only admins publish or archive.
- **Lesson media is private.** Videos sit in a private bucket under `<course id>/…`; a file can be read only by someone who can see its course, through short-lived signed links, so drafts never leak. Uploads, replacements and deletes are allowed only for the course's editors.
- **A question is never saved without its key.** `save_question()` writes both in one transaction and checks that the correct option exists and no two options are the same. Questions Wisp drafts stay "unverified" until a person saves them.
- **Live content can't be hard-deleted** (a trigger refuses it), because learner progress would cascade away; lessons are hidden instead. Courses are soft-deleted through `delete_course()`, which is audit-logged, and only admins can remove a live one.
- **The learner loop can't be gamed from the browser:** lessons complete only when every question has a correct server-graded attempt (`complete_lesson()`), Light is awarded once per lesson, review Light only for ideas that were actually due (`review_answer()`), the FSRS schedule is computed in Postgres (`fsrs_next()`), and the flame helper (`bump_flame()`) can't be called by clients. Placement only moves the START marker, so nothing is awarded by it.
- **Explicit table privileges** (`…07_explicit_grants.sql`): visitors can read only the catalogue, and signed-in people get only what their RLS policies use. Learners can update only their own name, handle, timezone, goal and persona. No API role can `TRUNCATE`, which would skip RLS. New hosted projects grant nothing by default, while the local stack grants everything, so this keeps local and cloud identical, and `08_privileges` tests it.
- **Generation jobs:** only one active job of a kind per course (a unique index), editors can cancel, and only the worker (service role, server side) writes progress.
- **Certificates are earned, never typed in:** `claim_certificate()` checks that every visible lesson was finished, and `verify_certificate()` (public) returns only the name, island, date and lesson count. **Reports** go through `report_content()` (signed in, a known category, at most 20 a day); learners can't read the queue, instructors see reports on their own courses, and only admins close them with `review_flag()`, which is audit-logged.
- **AI content is never shown unreviewed:** drafted units are unpublished, which hides them and their lessons and questions from learners (row-level policies, and the review function skips them), and `publish_unit()` refuses while any answer key is unchecked. The AI key lives only in the worker's `.env.worker`, never in the browser.

## Day 29 review

| Area                          | Check                                                                                                                                                                                                                             | Result              |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| **Environment variables**     | Only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are read by the app (`import.meta.env`); both are public by design                                                                                                          | Pass                |
|                               | `.env`, `.env.*` and `.env.worker` are gitignored; only `.env.example` (names, no values) is tracked; the worker's AI key lives in `.env.worker` (mode 600)                                                                       | Pass                |
|                               | `.env.example` warns never to put the service key or an AI key in a `VITE_` variable                                                                                                                                              | Pass                |
|                               | Production values live in Vercel's environment settings, not in the repository                                                                                                                                                    | Pass                |
| **No sensitive data exposed** | The production bundle was searched for service keys, secret-key prefixes, AI keys and private keys: the only JWT is the anon key (`"role":"anon"`)                                                                                | Pass                |
|                               | `scripts/cloud-content.mjs` output (contains an email address) is gitignored as `lumo-cloud.sql`                                                                                                                                  | Pass                |
|                               | Error messages shown to people are mapped (`src/lib/errors.ts`); raw database errors and stack traces aren't shown                                                                                                                | Pass                |
|                               | `console.log` removed from the app; lint fails on any `console` call except the crash screen's `console.error`                                                                                                                    | Pass                |
|                               | The forgot-password form answers the same whether or not an account exists (no account discovery)                                                                                                                                 | Pass                |
|                               | `verify_certificate()` returns only a name, island, date and lesson count                                                                                                                                                         | Pass                |
| **Input validation**          | Every form validates in the browser **and** the database enforces the same rules (check constraints, function checks)                                                                                                             | Pass, details below |
| **XSS prevention**            | No `dangerouslySetInnerHTML`, `innerHTML`, `eval` or `new Function` anywhere in `src/`                                                                                                                                            | Pass                |
|                               | React escapes all text; lesson notes are a Markdown subset parsed into React elements, and links are allowed only for `https:`, `http:` and `mailto:` (unit-tested with `javascript:` and HTML input)                             | Pass                |
|                               | Content-Security-Policy: `script-src 'self'` (no inline or remote scripts), `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`                                                                | Pass                |
| **CORS**                      | The Supabase API answers any origin (`Access-Control-Allow-Origin: *`). This is safe because it authenticates with a bearer token in a header, never cookies, so another site can't act as a signed-in person; RLS is the control | Accepted            |
|                               | The site itself (Vercel) also sends `*`; it serves only public static files and sets no cookies                                                                                                                                   | Accepted            |
|                               | In the other direction, the CSP's `connect-src` lets the app talk only to itself and `*.supabase.co`                                                                                                                              | Pass                |
| **Other headers**             | HSTS (2 years, subdomains), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (no camera, microphone, location)                                                         | Pass                |
|                               | Day 29: `font-src` tightened from `'self' data:` to `'self'` (fonts are no longer inlined)                                                                                                                                        | Fixed               |
| **Dependencies**              | `npm audit`: 0 vulnerabilities (runtime and development)                                                                                                                                                                          | Pass                |
| **Database**                  | pgTAP: 146 tests of RLS, grants, function checks and triggers                                                                                                                                                                     | Pass                |

### Input validation, form by form

| Form                        | Browser checks                                                                                   | Database enforces                                                     |
| --------------------------- | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| Sign in                     | Email format, password present                                                                   | Supabase Auth                                                         |
| Register                    | Name ≤ 60, handle 3–24 of `a–z 0–9 _`, email format, password ≥ 8 with a strength meter          | Unique handle; every new account is a learner whatever the form sends |
| Reset password              | A password strong enough to score above zero, with the strength meter and a show/hide toggle     | Supabase Auth (one-time link)                                         |
| New island / island details | Title, island name, summary lengths; link (slug) format; topic, level, guardian from fixed lists | Check constraints, unique slug, status rules                          |
| Unit name, lesson           | Lengths, type, duration                                                                          | Check constraints; live lessons can't be deleted                      |
| Question                    | Prompt, 2–6 options, no duplicates, a correct option, explanation                                | `save_question()` re-checks all of it                                 |
| Lesson notes                | 5,000 characters (counter, typing stops at the limit)                                            | Check constraint (≤ 5,000)                                            |
| Video upload                | MP4/WebM, ≤ 50 MB, checked before upload                                                         | Bucket type and size limits; path must be in the course's folder      |
| Cover image                 | PNG/JPEG/WebP, at least 480 px wide, re-encoded to WebP                                          | Path must be `<course id>/cover/…`                                    |
| Ask Wisp topic              | 3–200 characters                                                                                 | One active job per course (unique index)                              |
| Report a problem            | A category from a fixed list, note ≤ 500                                                         | `report_content()`: known category, at most 20 a day                  |
| Explore / People search     | ≤ 60 characters; `% _ \ , ( ) " ' * :` removed so input can't change the query                   | Parameterised PostgREST filters                                       |
| Explore filters in the URL  | Unknown topic, level, guardian, sort or page values are ignored                                  | Status filter is fixed to live                                        |
| Admin role change           | Role from a fixed list                                                                           | `set_user_role()`: admins only, never the last admin                  |

## Reporting a problem

This is an internship project. If you find a security issue, tell the author directly rather than opening a
public issue.
