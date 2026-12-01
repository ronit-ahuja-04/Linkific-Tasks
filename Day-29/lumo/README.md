# Lumo

**Learn a little. Light up a lot.** A game-driven learning world with an AI guide, Wisp. Courses are islands, lessons are lanterns, and the fog of forgetting (spaced repetition) brings learners back.

- **Capstone:** Linkific internship, Days 25–30. Day 27 rebuilds Day 25–26's SkillForge as Lumo; each day's version lives in its own `Day-N/lumo` folder
- **Design prototype:** [Lumo canvas](https://claude.ai/artifact/8rXkMpS2MWU91gR5NQAcdR) (every screen, the cast, the flows)
- **Plan:** local `Day-27/DAY27_PLAN.md`
- **Stack:** React 19, Vite 8, strict TypeScript, Tailwind CSS 4, Redux Toolkit, React Router 7, Supabase (Postgres, Auth, Row Level Security, Storage, Realtime). Zero-cost by design: Supabase free plan, Vercel Hobby, and the Gemini API free tier for the AI parts (later milestones).

## Status

| Milestone | What                                                                                | State                                                                  |
| --------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| M1        | Foundation: design tokens, characters, schema + RLS + pgTAP, auth, the four roles   | **done**                                                               |
| M2        | Studio CRUD, uploads, Explore search, Realtime job status (Day 27 brief)            | **done**                                                               |
| M2b       | Video spike: script → local voice → captions → animated Remotion video              | **done**                                                               |
| M3        | Learner loop: lessons, server-graded quizzes, rewards, fog review                   | **done**                                                               |
| M4        | AI pipeline: topic → script + quiz → code check → rendered video → review → publish | **built** (tested with the stand-in AI; the Gemini run needs your key) |
| M5        | Certificates, comeback, admin review and Wisp safety                                | **done**                                                               |
| M6        | E2E, accessibility, performance, deployment                                         | **done**: live at https://lumo-alpha-seven.vercel.app                  |

## Run it locally

Needs Node 20+, Docker (Colima on this Mac) and about 4 GB of free memory.

```bash
cd Day-29/lumo
npm install
npm run db:start      # local Supabase on ports 54420–54424 (separate from Huddle's 543xx)
npm run env:local     # writes .env with the local URL and the public anon key
npm run dev           # http://localhost:5180
```

With Colima, the Supabase CLI needs to be told where Docker is: `export DOCKER_HOST=unix://$HOME/.colima/default/docker.sock`.

To try "Ask Wisp to draft a unit", run the content worker in a second terminal: `npm run worker` (see [Wisp drafts a unit](#wisp-drafts-a-unit-m4)).

Applying new migrations to an existing local database (keeps your data): `npx supabase migration up`.

Demo accounts (local only), password `lumo-demo-123`:

| Account          | Role       | Lands on          |
| ---------------- | ---------- | ----------------- |
| maya@lumo.local  | learner    | the map           |
| sam@lumo.local   | learner    | the map           |
| riya@lumo.local  | instructor | the course studio |
| admin@lumo.local | admin      | people & roles    |

## Wisp drafts a unit (M4)

An instructor with no content types a topic ("Arrays: lists of values") and Wisp drafts a whole unit: an animated video and a quiz. The worker (`npm run worker`) runs on this Mac and reports every step live in the studio:

| Step   | What happens                                                                                                                                                                                                                                                                                                |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Write  | One AI request returns the whole unit as structured JSON: unit title, a 60-second video script (scenes and lines), 3–4 questions with explanations and a note for every wrong option                                                                                                                        |
| Check  | Shape, lengths, duplicate options, valid answer index; an unusable draft gets one retry with the problems listed                                                                                                                                                                                            |
| Verify | Every "what does this print?" question is run in a sandbox (a separate Node process with the permission model on, inside an empty VM context: no files, network, `process` or modules, 1-second limit). A wrongly marked answer is corrected; a question whose code doesn't print what it claims is dropped |
| Save   | A **hidden** draft unit: learners can't see it (database policies), and every answer key is marked "needs checking"                                                                                                                                                                                         |
| Render | The [video package](video/README.md) records the narration (Kokoro, local) and renders it with the island's guardian; one retry, then the lesson falls back to its transcript                                                                                                                               |
| Review | The instructor opens and saves each question; **Publish unit** stays disabled until all are checked (`publish_unit()` enforces it)                                                                                                                                                                          |

**Free-quota handling:** a per-minute limit is waited out; the daily limit parks the job as "waiting for quota" with the time it will try again (after Google's midnight-Pacific reset), and it resumes by itself. One request per unit keeps a whole course well inside the free tier.

### Add your Gemini key (free, no card)

1. Create a key at [aistudio.google.com](https://aistudio.google.com) → **Get API key**. The free tier needs no billing account; when the free quota is used up, requests just fail and wait. (On the free tier Google may use prompts to improve its products; Lumo's prompts contain only the course and the topic.)
2. Save it into `.env.worker` (gitignored, readable only by you) without it appearing on screen:

```bash
cd ~/Desktop/Linkific-Tasks/Day-29/lumo && read -s "k?Gemini API key: " && printf 'GEMINI_API_KEY=%s\n' "$k" > .env.worker && chmod 600 .env.worker && unset k && echo saved
```

3. Restart `npm run worker`: it says `AI = Gemini (free tier)`. Without a key it uses a stand-in that writes a generic draft with no AI, so the whole pipeline can be tried for free. Set `LUMO_RENDER=0` to skip video rendering.

## Trust and reach (M5)

- **Taste without an account** (`/taste`): a visitor picks an island, watches its first lesson and answers its first-unit questions. Grading happens on the server (`taste_check()`), nothing is saved, and only first-unit questions of live islands can be tasted.
- **Certificates anyone can check:** when every lesson of an island is finished, the map offers **Claim certificate**. It opens a public page at `/verify/<code>` that shows only the learner's name, the island and the date. The code isn't case-sensitive, and an unknown code just says "not found".
- **A kind comeback:** if the flame went out, the map greets the learner once a day, says their best flame is kept, and offers one short lesson. The header shows the real flame (0 once it's out) rather than a stale number.
- **Report a problem:** after any answer (lessons and reviews) a learner can report a question: wrong answer, confusing, upsetting, off-topic or other, with an optional note. The report saves exactly what the learner was shown.
- **Admin console:** tabs for Reports (upsetting ones first, close each with a note), the course review queue, people & roles, and the activity log. The tabs work with the arrow keys. Instructors can see reports on their own courses so they can fix them.

## The learner loop (M3)

1. **Meet Wisp:** a new learner's first screen is a short chat: pick an island, a daily goal (3/10/20/30 min) and how Wisp should talk (cheeky, calm or coach). Learners who already know some of the topic get a two-question placement check; both right starts them at unit 2 (unit 1 stays open).
2. **The map** shows finished, current, skipped and locked lessons, the daily flame (lit or not yet today, in the learner's timezone) and Light.
3. **A lesson:** the video bite with captions and a transcript, then the questions one at a time (keys 1–6 and Enter work). The server grades each answer and only then reveals the right one; Wisp explains, including the note for the exact wrong option picked. A miss comes back at the end until it's right.
4. **Rewards:** Light (once per lesson), the flame, level-ups and Wisp's growth stage.
5. **The fog:** every idea a lesson checks is scheduled with FSRS. When one is due, Gloom's fog covers its unit on the map; a review (up to 10 ideas) clears it, +2 Light per idea that was really due. Misses come back in 10 minutes; remembered ideas move days ahead.

Wisp's explanations come from the lesson's own (instructor-checked) text, in the chosen personality. Explanations in Wisp's own words through the AI arrive with M4, grounded in the same text.

## What the course studio does (M2)

| Day 27 brief               | In Lumo                                                                                                                                    |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| CRUD                       | Courses, units, lessons and questions: create, edit, reorder (one atomic call), delete or hide                                             |
| Forms with validation      | Course, lesson and question forms check the same rules as the database, show errors next to each field and move focus to the first one     |
| Data display               | Island cards, the path (units and lessons with type, length, questions, video), question cards with the correct option and "checked" badge |
| Search and filter          | Explore: words (title, island, summary), topic and level, all in the URL; the studio list filters by status                                |
| API calls, loading, errors | Typed API layer, skeletons and loading states, one error model, toasts for every save and failure                                          |
| Real-time                  | Wisp's workshop: a generation job's progress arrives live over Supabase Realtime, and the drafted unit appears without a reload            |
| File uploads               | Lesson videos (MP4/WebM, 50 MB): drag and drop or pick, type and size checked first, real progress, cancel, duration read from the file    |

Edge cases handled: a course link that's already taken, two options that say the same thing, a removed option (the right answer and the notes move with it), an empty course sent for review, a live course (lessons can be hidden, not deleted, so learners keep their progress), a second draft job while one is running, a job nobody picks up, leaving mid-upload, a replaced video (the old file is deleted), and a failed save after upload (the new file is deleted).

## How security works

The browser holds only the public anon key and the signed-in user's token; **Postgres decides everything**:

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

## Optimistic studio, admin lists, responsive checks (Day 28)

- **Optimistic reordering:** moving a unit or lesson shows at once and is announced to screen readers ("Moved “First check” to position 1"). The server catches up in the background; if it refuses, the order snaps back with a message. The optimistic order is tied to the data it was based on, so fresh data replaces it automatically.
- **Admin people list:** search by name or handle, filter by role, sort by name, newest or most Light, 10 per page with an exact count. **Activity log:** filter by kind of action, 10 per page. Both use RTK Query, and changing a role invalidates the cached people and activity pages so both show it at once. A shared `Pager` serves Explore, People and Activity.
- **Responsive:** the accessibility suite checks every page at phone (375 px) **and tablet (768 px)** width for sideways scrolling, and scans the open notification panel and the new studio editors.

## Cover images and lesson notes (Day 28)

- **Cover images:** in the course editor, choose or drag in a PNG, JPEG or WebP. The browser crops it to 16:9, shrinks it to at most 1280×720 and re-encodes it as WebP, so a several-MB photo becomes about 100 KB. It **previews instantly** while a progress bar tracks the upload. The file goes into the course's own folder in the private bucket; the database refuses a path in another course's folder. Explore shows covers through signed links, one batched request per page. Replacing or removing a cover deletes the old file.
- **Rich-text lesson notes:** a _Key notes_ editor on every lesson. It has **Write** and **Preview** tabs, a toolbar (bold, italic, code, heading, lists, link), ⌘/Ctrl + B, I and K, and a counter (5,000 characters, also enforced by the database). Notes are stored as a small Markdown subset and rendered straight into React elements: **no HTML is ever injected**, and links work only for `https:`, `http:` and `mailto:`. Learners see them under the lesson video.

## Explore: filters, sorting and pages (Day 28)

- **Search** words, plus four filters: **topic**, **level**, **guardian** and **Show** (all islands, _My islands_, or _New to me_). There are **three sort orders**: A to Z, newest first and recently updated.
- **Pages of 6, done by the database** (`range` plus an exact count): "Showing 7–12 of 13 islands", numbered pages with gaps, Previous and Next. A new filter starts again at page 1, and a page past the end (an old link) lands on the last real page.
- **Everything lives in the URL**, so any view can be shared or bookmarked and Back works.
- **Cached per view with RTK Query:** going back is instant, the next page is fetched ahead of time, and while a new view loads the last results stay on screen, dimmed. Page decisions use only the current view's results, never the previous one's.
- **Remembered:** the chosen sort, and the Me page's **Calmer motion** switch (animations off even when the device hasn't asked) are saved on the device, and anything unreadable falls back to the defaults.
- The seed now has 13 live islands across all 6 topics, 3 levels and 3 guardians, so the filters and pages have real work to do.

## Notification centre (Day 28)

The bell (**Alerts** in the learner tab bar, **Notifications** in the staff sidebar) shows an unread badge and opens the latest 30.

- **Written by the database, never by the browser.** Triggers create a notification when a report is filed (for the admins and the course owner) or reviewed (for the reporter, with the admin's note and a link to the lesson). They also fire when Wisp finishes or fails a draft (for whoever asked), when a course goes to review, goes live or is sent back, and when a certificate is earned. People can read, mark read and clear only their own; only `read_at` can change from the browser.
- **Live:** new rows arrive over Realtime, with a toast. Once the channel connects it checks the list once more, so nothing written between the first load and the subscription is missed. Queries also refetch after a lost connection.
- **RTK Query** (`src/app/api.ts`) caches the list once for every component, and marks read or clears **optimistically**: the screen changes at once and rolls back with a message if the server refuses. Signing out drops the whole cache.
- **New tables start with no privileges**, locally as on the hosted project, so every migration must state its own grants. `08_privileges` checks this.

## Screens, motion and notifications

- **Every state has a screen.** A branded boot screen matches the HTML shell, so there's no flash. Pages download behind a thin glowing bar while the sidebar or tab bar stays put, and Wisp appears only if a load takes longer than 0.4 s. The **404** is an island lost in the fog with a way home, and a crash shows **"Gloom got into the gears"** with Reload, instead of a blank page.
- **Sign-in screens:** night isles beside the form on wide screens, with the form first on a phone. Registering suggests a handle from your name, checks each field when you leave it, and shows a **password-strength meter** with one concrete tip. **Forgot password** emails a one-time link to `/reset-password`. It answers the same whether or not the email has an account, so it can't be used to find out who's registered.
- **Motion:** pages rise in, the stones on the path and the island cards arrive one after another, cards lift under the pointer, dialogs pop open, and placeholders shimmer. Everything is short and soft, and turned off for people who ask for reduced motion. Fades start at 0.001 opacity, not 0, so Chrome can still measure Largest Contentful Paint.
- **Notifications:** toasts slide in and show a countdown bar. They **pause while hovered or focused**, so nobody loses a message mid-read, and errors stay twice as long. An **offline banner** appears when the connection drops, with a note when it's back.

## Tests and quality (M6)

```bash
npm test                 # unit + component tests (Vitest, 66 tests)
npm run db:test          # pgTAP: the security rules above, inside the real database (146 tests)
npm run e2e              # Playwright: journeys, notifications, Explore, admin, password reset, 404 + accessibility (29 tests, about 3 minutes)
LUMO_E2E_WORKER=1 npm run e2e   # also has Wisp draft a unit end to end (needs npm run worker)
npm run build && npm run lighthouse   # Lighthouse scores for the production build
npm run typecheck && npm run lint && npm run format:check
```

**End-to-end (`e2e/`)** runs against the local stack with Chrome. The tests create their own accounts and islands and delete them afterwards, files included. `e2e/helpers.ts` refuses to run unless `.env` points at a local database.

- **Learner journey:** a visitor tries Code Reef, then signs up and goes through the setup chat. They take a captioned video lesson, get an explanation for a wrong answer, report the question, and see missed questions come back. The server awards Light and the flame. The next day fog returns and a review clears it. After days away a welcome back appears. They earn a certificate and a signed-out stranger verifies it. The admin closes the report, with a note, in the activity log.
- **Staff journey:** an instructor's forms reject bad input, a wrong file type is refused, and a video uploads and plays back through a signed link. A question is saved with its answer key and the island is sent for review. The admin publishes it from the review queue, and a learner finds it with search and filters. With the worker running, Wisp drafts a unit that can't be published until every question is checked.
- **Accounts:** a forgotten password is reset from the real email (the local Mailpit inbox), the new password works and the old one is refused, and unknown addresses get the 404 island.
- **Accessibility:** axe (WCAG 2.1 AA) on 18 pages for all four roles. Any serious or critical problem fails the test, and so does sideways scrolling at 375 px. Every page currently has zero violations.
- **Same tests, production build:** `npm run build && npx vite preview --port 5181`, then `LUMO_E2E_URL=http://localhost:5181 npm run e2e`. Preview serves the same security headers as Vercel, so this also proves the Content-Security-Policy blocks nothing the app needs.

**Lighthouse** (production build, mobile profile with slow 4G and a 4× slower CPU):

| Page        | Performance | Accessibility | Best practices | SEO |
| ----------- | ----------- | ------------- | -------------- | --- |
| `/`         | 94          | 100           | 100            | 100 |
| `/taste`    | 92          | 100           | 100            | 100 |
| `/login`    | 92          | 100           | 100            | 100 |
| `/register` | 95          | 100           | 100            | 100 |

**Security headers** (`vercel.json`): a strict Content-Security-Policy (scripts only from Lumo itself, network calls only to Supabase, no framing), plus `nosniff`, a referrer policy, a permissions policy and HSTS. Built assets are cached for a year because their file names change on every build.

## Deploy (free: Supabase free plan + Vercel Hobby)

The hosted project never gets the demo accounts; their password is in this README.

1. **Supabase:** run `npx supabase login`, create a free project (Mumbai region), then run `npx supabase link --project-ref <ref>` and `npx supabase db push --remote` to apply the migrations. Without `--remote`, this CLI version targets the local stack. No seed runs.
2. **Auth URLs:** in the Supabase dashboard, open Authentication → URL configuration and set the site URL to the Vercel address.
3. **Vercel:** from this folder, run `vercel link`. Then run `vercel env add VITE_SUPABASE_URL production` and `vercel env add VITE_SUPABASE_ANON_KEY production --type config`; the publishable key is public, and Row Level Security protects the data. Then run `vercel deploy --prod`. `.vercelignore` keeps the upload to the web app only.
4. **Your admin account:** sign up on the live site, then run `node scripts/cloud-content.mjs you@example.com` and paste its output into the Supabase SQL editor. It makes you the admin and the owner of the starter islands, with no demo accounts.
5. **Videos:** sign in to the studio and upload a lesson video (for example `video/out/for-loops.mp4`) to its lesson. The video pipeline's `--attach` option only works with the local stack.

The AI worker stays on your computer: it needs the voice model and Chrome to render videos, which Vercel can't host.

## Project layout

```
src/
  components/characters   Wisp (4 stages × 5 moods), Byte, Nova, Gloom, Guardian
  components/ui           Button, Field, Select/TextArea fields, Dialog, skeletons, Loading, ErrorPanel
  components/layout       LearnerShell (bottom tabs / side rail), StaffShell (sidebar)
  features/               welcome, auth, map, explore, me, studio, admin, toast
  lib/                    supabase client, error model, typed API (courses, studio, storage), game rules, useAsync
  routes/                 router, role guard, home per role
supabase/
  migrations/             the schema, policies, functions, storage buckets
  seed.sql                demo accounts, Code Reef, Starfall Lagoon (draft) and three more live islands
video/                    lesson videos: script → narration (Kokoro) → captions → Remotion render (see video/README.md)
e2e/                      Playwright: learner and staff journeys, accessibility on every page (axe)
scripts/
  write-env.mjs           writes .env for the local stack (public anon key only)
  cloud-content.mjs       SQL that makes your hosted account the admin and owner of the starter islands
  lighthouse.mjs          Lighthouse scores for the production build
  ai-worker.mjs           the content worker (npm run worker): write → check → verify → save → render
  ai/                     the draft format and prompt, AI providers (Gemini, stand-in), the code sandbox
  tests/database/         pgTAP tests
```
