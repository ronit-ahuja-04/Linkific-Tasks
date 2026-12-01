# Architecture

How Lumo is put together: the layers, where state lives, how a request travels, and what each folder and component
is for. For the database API see [API.md](API.md); for the security model see [SECURITY.md](SECURITY.md).

## The big picture

```
 Browser (React 19 SPA, served by Vercel)                       Supabase (Postgres + Auth + Storage + Realtime)
 ┌───────────────────────────────────────────────┐              ┌──────────────────────────────────────────────┐
 │ routes/      AppRouter, RequireRole           │              │ Auth: email + password, sessions (JWT)       │
 │ features/    one folder per screen            │   HTTPS      │ PostgREST: tables behind Row Level Security  │
 │ components/  ui, characters, motion, rich     │ ───────────▶ │ RPC: SECURITY DEFINER functions (grading,    │
 │ app/         Redux store + RTK Query cache    │              │      rewards, roles, publishing, reports)    │
 │ lib/api/     typed data functions             │ ◀─────────── │ Triggers: notifications, audit log           │
 │ lib/supabase the one client (lazy-loaded)     │  WebSocket   │ Storage: private bucket, signed links        │
 └───────────────────────────────────────────────┘  (Realtime)  │ Realtime: notifications, generation jobs     │
                                                                 └──────────────────────────────────────────────┘
                                                                                    ▲
                                    Content worker (Node, runs on a computer, not Vercel)
                                    scripts/ai-worker.mjs: Gemini → checks → code sandbox → Remotion video
```

**The browser is never trusted.** It holds only the public anon key and the signed-in person's token. Every rule
that matters (who can see a draft, whether an answer is right, how much Light a lesson is worth, who can change a
role) is enforced by Postgres: Row Level Security on every table, and `SECURITY DEFINER` functions for anything that
changes scores, roles or status. The React app only decides what to _show_.

## Layers in the browser

| Layer     | Folder                 | Job                                                                                                                                                            |
| --------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Entry     | `src/main.tsx`         | Creates the Redux store (with saved preferences), renders `<App>` inside the router                                                                            |
| Shell     | `src/App.tsx`          | Restores the session, mirrors auth changes into Redux, mounts the router, toasts and the offline banner                                                        |
| Routing   | `src/routes/`          | `AppRouter` (every route; all but the first screens are lazy-loaded), `RequireRole` (sends people to sign-in or their home), `home.ts` (where each role lands) |
| Screens   | `src/features/<area>/` | One folder per area: welcome, auth, map, learn, review, explore, me, studio, admin, taste, certificate, notifications, onboarding, errors                      |
| Shared UI | `src/components/`      | Design-system pieces with no data access                                                                                                                       |
| State     | `src/app/`             | The Redux store, typed hooks and the RTK Query API                                                                                                             |
| Data      | `src/lib/api/`         | Typed functions over supabase-js; every error becomes an `AppError`                                                                                            |
| Rules     | `src/lib/`             | Pure logic with unit tests: errors, images, rich text, pages, game rules, slugs, time                                                                          |

### How a request travels

Take "a learner filters Explore by guardian":

1. `ExplorePage` writes `?guardian=nova` to the URL (the URL is the source of truth for the view).
2. It calls `useExploreQuery({ q, topic, level, guardian, show, sort, page })`.
3. RTK Query (`src/app/api.ts`) returns the cached result if this exact view was loaded in the last 2 minutes;
   otherwise it calls `exploreCourses()` in `src/lib/api/courses.ts`.
4. `exploreCourses()` awaits the lazily loaded Supabase client and builds one PostgREST query: filters, sort,
   `range()` for the page and `count: 'exact'`. Postgres applies RLS (only live islands for learners).
5. Covers are turned into signed links in one batched Storage call (`withCoverUrls`).
6. The page renders, and RTK Query prefetches the next page in the background.

Errors at any step become an `AppError` with a kind (`offline`, `auth`, `forbidden`, `not_found`, `validation`,
`conflict`, `server`) and a sentence a person can act on (`src/lib/errors.ts`). Screens show them with `ErrorPanel`,
which offers **Try again** only when trying again could help.

## State management

| State                                     | Where                                                          | Why there                                                                                          |
| ----------------------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Session and profile                       | Redux `auth` slice                                             | Read by the router, shells and many screens                                                        |
| Toasts                                    | Redux `toast` slice                                            | Any code can raise one; one `Toaster` shows them                                                   |
| Preferences (Explore sort, Calmer motion) | Redux `prefs` slice, saved to `localStorage` (`lumo:prefs:v1`) | Survive reloads; validated on load, so bad data falls back to defaults                             |
| Server data used in several places        | RTK Query cache (`api` slice)                                  | Explore, the admin lists and notifications: caching, prefetching, optimistic updates, invalidation |
| Server data for one screen                | `useAsync` in the screen                                       | Map, lesson, studio editors: loaded once per visit, with a retry                                   |
| Form drafts, dialogs, tabs                | React `useState`                                               | Local to one component                                                                             |
| The current view (filters, page, tab)     | The URL                                                        | Shareable, bookmarkable, and Back works                                                            |

**RTK Query endpoints** (`src/app/api.ts`): `explore`, `startedIslands`, `people`, `activity`, `notifications`
(queries) and `setRole`, `markNotificationsRead`, `clearNotification` (mutations).

- Unused data stays cached for 5 minutes (Explore views for 2), and everything refetches after a lost connection.
- `setRole` invalidates the `People` and `Activity` tags, so both lists show a role change at once.
- Marking notifications read and clearing them are **optimistic**: the cache is patched first, and the patch is
  undone with a message if the server refuses.
- The `notifications` query opens a Realtime channel for as long as anything uses it, merges new rows into the
  cache, and re-checks the list once the channel connects, so nothing written in between is missed.
- Signing out resets the whole API cache, so the next person never sees the last one's data.
- Errors are stored as plain `{ kind, message, code }` objects, because Redux state must be serializable.

**Studio reordering** is optimistic without RTK Query: `PathEditor` keeps the moved order alongside the data it was
based on, shows it at once, and drops it when fresh data arrives or the server refuses (the order snaps back).

## Performance design

- **Route-level code splitting:** only the welcome, sign-in, register and map screens are in the first bundle; every
  other screen is its own chunk (`React.lazy` in `AppRouter`).
- **The Supabase client is lazy-loaded** (`src/lib/supabase.ts`): `supabase()` returns a promise, and the library
  (about 54 kB gzip) downloads after the first paint. Listeners that start and stop synchronously use `subscribe()`.
- **Vendor chunks** (`react`, `state`, `supabase`) change less often than app code, so they stay cached across deploys.
- **Fonts:** Latin and extended Latin only, never inlined into the CSS, `font-display: swap`.
- **Images:** covers are cropped, resized (at most 1280×720) and re-encoded as WebP in the browser before upload,
  have explicit dimensions, and load lazily in lists.
- **Budgets:** `npm run bundle` fails if first-load JavaScript passes 150 kB gzip, first-load CSS 15 kB, or any
  lazy chunk 60 kB.

## Folder guide

```
src/
  main.tsx, App.tsx       entry and app shell
  app/                    store.ts (Redux store), api.ts (RTK Query), hooks.ts (typed hooks)
  routes/                 AppRouter.tsx, RequireRole.tsx, home.ts
  components/
    ui/                   Button, Field, SelectField/TextAreaField, Dialog, Pager, Skeleton, States
    characters/           Wisp (4 growth stages × 5 moods), Byte, Nova, Gloom, Guardian (all inline SVG)
    layout/               LearnerShell (bottom tabs on phones, side rail on wide screens), StaffShell (sidebar)
    motion/               StarField, PageTransition, TopProgress, Delayed, RouteLoading, BootScreen
    rich/                 RichText (safe renderer), RichTextEditor (toolbar, shortcuts, Write/Preview)
  features/
    welcome/              the landing page
    auth/                 sign-in, register (strength meter, handle suggestion), forgot/reset password, auth slice
    onboarding/           the first-run chat with Wisp (island, daily goal, personality, placement)
    map/                  an island's path: lessons, fog, flame, certificate claim, comeback greeting
    learn/                LessonPlayer (video, notes, questions), QuizRunner, Rewards, ReportDialog
    review/               clearing the fog (spaced-repetition review)
    explore/              search, filters, sorting and pages
    me/                   profile, stats, certificates, Calmer motion
    taste/                the no-account taste of an island
    certificate/          the public verify page
    studio/               course list and editors: CourseForm, PathEditor, LessonForm, QuestionForm,
                          VideoPanel, CoverPicker, NotesPanel, JobsPanel (Ask Wisp)
    admin/                reports, review queue, people and roles, activity log
    notifications/        the bell, panel and list
    toast/, prefs/, errors/   toasts and the offline banner, saved preferences, 404 and crash screens
  lib/
    supabase.ts           the one client, loaded on first use; subscribe() for listeners
    api/                  auth, courses, learn, studio, storage, trust (certificates, reports, audit), people,
                          notifications
    errors.ts             AppError and the mapping from Supabase/Postgres/network errors
    image.ts              cover crop and resize; richText.ts the Markdown subset; pages.ts pagination maths
    game/                 levels, the path's lesson states, Wisp's growth and lines
supabase/
  migrations/             schema, RLS policies, functions, triggers, storage buckets, grants
  tests/database/         pgTAP tests (146)
  seed.sql                local demo accounts and 13 live islands
e2e/                      Playwright journeys, cross-browser smoke, resilience, accessibility
test/                     Vitest unit and component tests
scripts/                  env writer, cloud bootstrap SQL, Lighthouse, bundle report, the content worker
video/                    lesson videos: script → Kokoro narration → captions → Remotion render
```

## Key components

| Component                                            | What it does                                                                                                                                             |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AppRouter`                                          | Declares every route; wraps them in an `ErrorBoundary` (reset on navigation) and `Suspense` with a top progress bar                                      |
| `RequireRole`                                        | Shows the boot screen while the session is checked, sends signed-out people to `/login` (remembering where they were going) and the wrong role to `/map` |
| `LearnerShell` / `StaffShell`                        | Navigation that stays put while pages load; the bell lives here                                                                                          |
| `Button`                                             | Seven variants (glow, violet, lagoon, ember, ghost, dark, plain) and sizes; `buttonClasses()` lets a `<Link>` look identical                             |
| `Field`, `SelectField`, `TextAreaField`              | Label, hint, error and `aria-describedby` wired up; errors use `role="alert"`                                                                            |
| `Dialog`                                             | Native `<dialog>`: focus trap, Escape to close, focus returned to the opener                                                                             |
| `Pager`                                              | Numbered pages with gaps, Previous/Next, `aria-current="page"`                                                                                           |
| `ErrorPanel`, `Loading`, `Skeleton`, `CardSkeletons` | Loading and error states for every data screen (empty states are written per screen)                                                                     |
| `RichText`                                           | Parses the Markdown subset into React elements; never injects HTML; only `https:`, `http:`, `mailto:` links                                              |
| `RichTextEditor`                                     | Toolbar, ⌘/Ctrl + B/I/K, Write/Preview tabs, character counter                                                                                           |
| `CoverPicker`                                        | Drag or choose an image, crop/resize/WebP in the browser, instant preview, upload progress                                                               |
| `PathEditor`                                         | Units and lessons with optimistic reordering and screen-reader announcements                                                                             |
| `QuizRunner`                                         | One question at a time, keys 1–6 and Enter, server grading, missed questions come back                                                                   |
| `NotificationCenter`                                 | The bell with an unread badge, the panel, optimistic read/clear                                                                                          |
| `ConnectionBanner`                                   | The offline banner, and a toast when the connection is back                                                                                              |
