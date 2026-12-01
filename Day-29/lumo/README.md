# Lumo

**Learn a little. Light up a lot.**

Lumo is a game-driven learning platform. Courses are **islands**, lessons are **lanterns** on a path, and a small
glowing guide called **Wisp** explains every answer in the voice you choose. The villain is forgetting: **Gloom's
fog** creeps back over ideas you haven't practised, and a two-minute review clears it (spaced repetition). Instructors
build islands in a studio, or ask Wisp to draft a whole unit (a narrated video and a checked quiz) for them to review.

- **Live:** https://lumo-alpha-seven.vercel.app
- **Capstone** of the Linkific internship (Days 25–30). Each day's version lives in its own `Day-N/lumo` folder;
  this is Day 29.

| Welcome                                                                                    | Map                                                                                | A question                                                                         |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| ![The welcome screen: Wisp asks you to bring the isles back](docs/screenshots/welcome.png) | ![An island's path of lessons, with the flame and Light](docs/screenshots/map.png) | ![A taste question, answered, with Wisp's explanation](docs/screenshots/taste.png) |

| Explore                                                                          | Course studio                                                                            | Admin                                                 | Phone                                                                   |
| -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------- |
| ![Explore with search, filters, sorting and pages](docs/screenshots/explore.png) | ![The course editor: path, cover image and Wisp's workshop](docs/screenshots/studio.png) | ![The admin activity log](docs/screenshots/admin.png) | ![The map on a phone, with the tab bar](docs/screenshots/phone-map.png) |

**Demo video** (3 min 43 s, narrated by Wisp, every role, made by Lumo's own video pipeline):

[![Watch the Lumo demo](docs/demo/poster.jpg)](docs/demo/lumo-demo.mp4)

[Watch or download the demo](docs/demo/lumo-demo.mp4) · [captions](docs/demo/lumo-demo.vtt) ·
[all screenshots](docs/SCREENSHOTS.md) · re-render it with `cd video && npm run demo`

## Features

**For learners**

- **Taste without an account:** watch an island's first lesson and answer its questions, graded on the server,
  nothing saved.
- **Meet Wisp:** a first-run chat picks your island, daily goal and Wisp's personality (cheeky, calm or coach), with an
  optional placement check.
- **Video bites and quizzes:** captioned videos with transcripts and key notes; questions one at a time (keys 1–6
  and Enter), graded by the server, with an explanation for the exact wrong option you picked. Missed questions come
  back until you get them.
- **Rewards:** Light (points), a daily flame in your own timezone (one missed day is forgiven), levels and Wisp's
  growth stages.
- **The fog (spaced repetition, FSRS):** due ideas fog their unit on the map; a review clears it.
- **Explore:** search plus topic, level, guardian and "mine / new to me" filters, three sort orders and pages, all in
  the URL.
- **Certificates** anyone can verify at a public link, a kind **welcome back** after time away, and **Report a
  problem** on any question.
- **Live notifications** (a report reviewed, a certificate earned) with an unread badge, and a **Calmer motion**
  setting.

**For instructors**

- A **course studio**: islands, units, lessons and questions with validated forms, optimistic reordering,
  video uploads with real progress, cover images cropped and compressed in the browser, and rich-text **key notes**.
- **Ask Wisp to draft a unit:** a topic becomes a narrated, animated video and a quiz. Code questions are run in a
  sandbox to check their answers, and nothing is published until a person has checked every question.

**For admins**

- **Reports** (what the learner saw and why), the **review queue** for new islands, **people and roles** (search,
  filter, sort, pages), and an **activity log**. Every sensitive action is audit-logged.

**Throughout:** works with a keyboard and screen readers (zero axe violations on every page), at phone and tablet
sizes, offline-aware, and with reduced motion. See [docs/FEATURES.md](docs/FEATURES.md) for the details.

## Tech stack

| Area           | Choice                                                                                                                |
| -------------- | --------------------------------------------------------------------------------------------------------------------- |
| Front end      | React 19, TypeScript (strict), Vite 8, Tailwind CSS 4, React Router 7                                                 |
| State          | Redux Toolkit; RTK Query for server data (caching, prefetching, optimistic updates); preferences in `localStorage`    |
| Back end       | Supabase: Postgres with Row Level Security, Auth, Storage (private bucket, signed links), Realtime                    |
| Database logic | `SECURITY DEFINER` functions for grading, rewards, roles and publishing; triggers for notifications and the audit log |
| AI and video   | Gemini (free tier) for drafts, a Node sandbox for code checks, Kokoro (local) for narration, Remotion for video       |
| Testing        | Vitest + Testing Library, pgTAP, Playwright (Chrome, Safari, Android, iPhone) + axe-core, Lighthouse                  |
| Quality        | oxlint, Prettier, bundle budgets                                                                                      |
| Hosting        | Vercel Hobby (web app) and the Supabase free plan: no cost                                                            |

## Getting started

Needs Node 20+, Docker (Colima on macOS) and about 4 GB of free memory.

```bash
cd Day-29/lumo
npm install
npm run db:start      # local Supabase (ports 54420–54424)
npm run env:local     # writes .env with the local URL and public anon key
npm run dev           # http://localhost:5180
```

With Colima, tell the Supabase CLI where Docker is first:
`export DOCKER_HOST=unix://$HOME/.colima/default/docker.sock`.

Demo accounts (local only; password `lumo-demo-123`):

| Account            | Role       | Lands on          |
| ------------------ | ---------- | ----------------- |
| `maya@lumo.local`  | learner    | the map           |
| `sam@lumo.local`   | learner    | the map           |
| `riya@lumo.local`  | instructor | the course studio |
| `admin@lumo.local` | admin      | the admin console |

To try **Ask Wisp to draft a unit**, run the content worker in a second terminal: `npm run worker`. Without a Gemini
key it uses a stand-in that needs no AI; to add a free key, see
[docs/FEATURES.md](docs/FEATURES.md#add-your-gemini-key-free-no-card).

New migrations on an existing local database (keeps your data): `npx supabase migration up`.

## Environment variables

| Variable                 | Used by                           | Notes                                                                        |
| ------------------------ | --------------------------------- | ---------------------------------------------------------------------------- |
| `VITE_SUPABASE_URL`      | the web app                       | Public. Written by `npm run env:local` locally; set in Vercel for production |
| `VITE_SUPABASE_ANON_KEY` | the web app                       | Public by design: Row Level Security protects the data                       |
| `GEMINI_API_KEY`         | the worker only, in `.env.worker` | Secret. Never in a `VITE_` variable, which would put it in the browser       |

See [.env.example](.env.example) and [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#environment-variables).

## Scripts

| Command                                                | What it does                                                                  |
| ------------------------------------------------------ | ----------------------------------------------------------------------------- |
| `npm run dev`                                          | Development server on port 5180                                               |
| `npm run build`                                        | Typecheck, then the production build in `dist/`                               |
| `npm run preview`                                      | Serve the production build (with the production security headers)             |
| `npm test`                                             | Unit and component tests (Vitest)                                             |
| `npm run db:test`                                      | Database tests (pgTAP)                                                        |
| `npm run e2e`                                          | End-to-end tests: Chrome, Safari, Android, iPhone (`e2e:firefox` for Firefox) |
| `npm run lighthouse`                                   | Lighthouse scores for the production build                                    |
| `npm run bundle`                                       | Bundle sizes and budgets for the production build                             |
| `npm run typecheck`, `lint`, `format`, `format:check`  | Code quality                                                                  |
| `npm run db:start`, `db:stop`, `db:reset`, `env:local` | The local Supabase stack (`db:reset` wipes local data)                        |
| `npm run worker`                                       | The content worker for Ask Wisp                                               |

## Quality

- **146** database tests, **66** unit and component tests, **44** end-to-end runs across Chrome, Safari, an Android
  phone and an iPhone, including edge cases, error scenarios and accessibility on every page.
- **Lighthouse** (mobile, production build): performance 93–95, accessibility, best practices and SEO 100.
- **First load:** 137 kB of JavaScript and 9 kB of CSS (gzip), enforced by budgets.
- **Security:** RLS on every table, server-side grading, a strict Content-Security-Policy, no secrets in the bundle,
  `npm audit` clean. See [docs/SECURITY.md](docs/SECURITY.md).

## Deployment

Free: Vercel Hobby for the web app, the Supabase free plan for everything else. In short: link the Supabase project
and `npx supabase db push --remote`, set the two `VITE_` variables in Vercel, `vercel deploy --prod`, then make your
account the admin with `scripts/cloud-content.mjs`. The full guide and the deployment checklist are in
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Documentation

| Document                                     | For                                                                |
| -------------------------------------------- | ------------------------------------------------------------------ |
| [docs/USER_GUIDE.md](docs/USER_GUIDE.md)     | How to use Lumo as a learner, instructor or admin                  |
| [docs/FEATURES.md](docs/FEATURES.md)         | How each feature works, in depth                                   |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Layers, state management, data flow, folders and key components    |
| [docs/API.md](docs/API.md)                   | Tables, database functions, Realtime and the app's data functions  |
| [docs/SECURITY.md](docs/SECURITY.md)         | The security model and the Day 29 review                           |
| [docs/TESTING.md](docs/TESTING.md)           | Test strategy, browsers and devices, performance results           |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)     | Environment, first deployment, updates, rollback and the checklist |
| [video/README.md](video/README.md)           | The lesson-video pipeline                                          |

## Project layout

```
src/        the React app: app/ (store, RTK Query), routes/, features/ (one folder per area), components/, lib/
supabase/   migrations (schema, policies, functions), pgTAP tests, the local seed
e2e/        Playwright journeys, cross-browser smoke, resilience and accessibility tests
test/       Vitest unit and component tests
scripts/    env writer, cloud bootstrap, Lighthouse, bundle report, the content worker and its AI providers
video/      lesson videos and the demo: script → narration → captions → Remotion render
docs/       the documentation above, and screenshots
```
