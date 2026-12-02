# Features in depth

How each part of Lumo works, in more detail than the [README](../README.md). For how to use it, see the
[user guide](USER_GUIDE.md).

## The learner loop

1. **Meet Wisp:** a new learner's first screen is a short chat: pick an island, a daily goal (3/10/20/30 min) and how Wisp should talk (cheeky, calm or coach). Learners who already know some of the topic get a two-question placement check; both right starts them at unit 2 (unit 1 stays open).
2. **The map** shows finished, current, skipped and locked lessons, the daily flame (lit or not yet today, in the learner's timezone) and Light.
3. **A lesson:** the video bite with captions and a transcript, then the questions one at a time (keys 1–6 and Enter work). The server grades each answer and only then reveals the right one; Wisp explains, including the note for the exact wrong option picked. A miss comes back at the end until it's right.
4. **Rewards:** Light (once per lesson), the flame, level-ups and Wisp's growth stage.
5. **The fog:** every idea a lesson checks is scheduled with FSRS. When one is due, Gloom's fog covers its unit on the map; a review (up to 10 ideas) clears it, +2 Light per idea that was really due. Misses come back in 10 minutes; remembered ideas move days ahead.

Wisp's explanations come from the lesson's own (instructor-checked) text, in the chosen personality.

## The course studio

| Feature                    | In Lumo                                                                                                                                    |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| CRUD                       | Courses, units, lessons and questions: create, edit, reorder (one atomic call), delete or hide                                             |
| Forms with validation      | Course, lesson and question forms check the same rules as the database, show errors next to each field and move focus to the first one     |
| Data display               | Island cards, the path (units and lessons with type, length, questions, video), question cards with the correct option and "checked" badge |
| Search and filter          | Explore: words (title, island, summary), topic and level, all in the URL; the studio list filters by status                                |
| API calls, loading, errors | Typed API layer, skeletons and loading states, one error model, toasts for every save and failure                                          |
| Real-time                  | Wisp's workshop: a generation job's progress arrives live over Supabase Realtime, and the drafted unit appears without a reload            |
| File uploads               | Lesson videos (MP4/WebM, 50 MB): drag and drop or pick, type and size checked first, real progress, cancel, duration read from the file    |

Edge cases handled: a course link that's already taken, two options that say the same thing, a removed option (the right answer and the notes move with it), an empty course sent for review, a live course (lessons can be hidden, not deleted, so learners keep their progress), a second draft job while one is running, a job nobody picks up, leaving mid-upload, a replaced video (the old file is deleted), and a failed save after upload (the new file is deleted).

## Wisp drafts a unit

An instructor with no content types a topic ("Arrays: lists of values") and Wisp drafts a whole unit: an animated video and a quiz. The worker (`npm run worker`) runs on this Mac and reports every step live in the studio:

| Step   | What happens                                                                                                                                                                                                                                                                                                |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Write  | One AI request returns the whole unit as structured JSON: unit title, a 60-second video script (scenes and lines), 3–4 questions with explanations and a note for every wrong option                                                                                                                        |
| Check  | Shape, lengths, duplicate options, valid answer index; an unusable draft gets one retry with the problems listed                                                                                                                                                                                            |
| Verify | Every "what does this print?" question is run in a sandbox (a separate Node process with the permission model on, inside an empty VM context: no files, network, `process` or modules, 1-second limit). A wrongly marked answer is corrected; a question whose code doesn't print what it claims is dropped |
| Save   | A **hidden** draft unit: learners can't see it (database policies), and every answer key is marked "needs checking"                                                                                                                                                                                         |
| Render | The [video package](../video/README.md) records the narration (Kokoro, local) and renders it with the island's guardian; one retry, then the lesson falls back to its transcript                                                                                                                            |
| Review | The instructor opens and saves each question; **Publish unit** stays disabled until all are checked (`publish_unit()` enforces it)                                                                                                                                                                          |

**Free-quota handling:** a per-minute limit is waited out; the daily limit parks the job as "waiting for quota" with the time it will try again (after Google's midnight-Pacific reset), and it resumes by itself. One request per unit keeps a whole course well inside the free tier.

### Add your Gemini key (free, no card)

1. Create a key at [aistudio.google.com](https://aistudio.google.com) → **Get API key**. The free tier needs no billing account; when the free quota is used up, requests just fail and wait. (On the free tier Google may use prompts to improve its products; Lumo's prompts contain only the course and the topic.)
2. Save it into `.env.worker` (gitignored, readable only by you) without it appearing on screen:

```bash
cd ~/Desktop/Linkific-Tasks/Day-30/lumo && read -s "k?Gemini API key: " && printf 'GEMINI_API_KEY=%s\n' "$k" > .env.worker && chmod 600 .env.worker && unset k && echo saved
```

3. Restart `npm run worker`: it says `AI = Gemini (free tier)`. Without a key it uses a stand-in that writes a generic draft with no AI, so the whole pipeline can be tried for free. Set `LUMO_RENDER=0` to skip video rendering.

## Trust and reach

- **Taste without an account** (`/taste`): a visitor picks an island, watches its first lesson and answers its first-unit questions. Grading happens on the server (`taste_check()`), nothing is saved, and only first-unit questions of live islands can be tasted.
- **Certificates anyone can check:** when every lesson of an island is finished, the map offers **Claim certificate**. It opens a public page at `/verify/<code>` that shows only the learner's name, the island and the date. The code isn't case-sensitive, and an unknown code just says "not found".
- **A kind comeback:** if the flame went out, the map greets the learner once a day, says their best flame is kept, and offers one short lesson. The header shows the real flame (0 once it's out) rather than a stale number.
- **Report a problem:** after any answer (lessons and reviews) a learner can report a question: wrong answer, confusing, upsetting, off-topic or other, with an optional note. The report saves exactly what the learner was shown.
- **Admin console:** tabs for Reports (upsetting ones first, close each with a note), the course review queue, people & roles, and the activity log. The tabs work with the arrow keys. Instructors can see reports on their own courses so they can fix them.

## Explore: filters, sorting and pages

- **Search** words, plus four filters: **topic**, **level**, **guardian** and **Show** (all islands, _My islands_, or _New to me_). There are **three sort orders**: A to Z, newest first and recently updated.
- **Pages of 6, done by the database** (`range` plus an exact count): "Showing 7–12 of 13 islands", numbered pages with gaps, Previous and Next. A new filter starts again at page 1, and a page past the end (an old link) lands on the last real page.
- **Everything lives in the URL**, so any view can be shared or bookmarked and Back works.
- **Cached per view with RTK Query:** going back is instant, the next page is fetched ahead of time, and while a new view loads the last results stay on screen, dimmed. Page decisions use only the current view's results, never the previous one's.
- **Remembered:** the chosen sort, and the Me page's **Calmer motion** switch (animations off even when the device hasn't asked) are saved on the device, and anything unreadable falls back to the defaults.
- The seed now has 13 live islands across all 6 topics, 3 levels and 3 guardians, so the filters and pages have real work to do.

## Notification centre

The bell (**Alerts** in the learner tab bar, **Notifications** in the staff sidebar) shows an unread badge and opens the latest 30.

- **Written by the database, never by the browser.** Triggers create a notification when a report is filed (for the admins and the course owner) or reviewed (for the reporter, with the admin's note and a link to the lesson). They also fire when Wisp finishes or fails a draft (for whoever asked), when a course goes to review, goes live or is sent back, and when a certificate is earned. People can read, mark read and clear only their own; only `read_at` can change from the browser.
- **Live:** new rows arrive over Realtime, with a toast. Once the channel connects it checks the list once more, so nothing written between the first load and the subscription is missed. Queries also refetch after a lost connection.
- **RTK Query** (`src/app/api.ts`) caches the list once for every component, and marks read or clears **optimistically**: the screen changes at once and rolls back with a message if the server refuses. Signing out drops the whole cache.
- **New tables start with no privileges**, locally as on the hosted project, so every migration must state its own grants. `08_privileges` checks this.

## Cover images and lesson notes

- **Cover images:** in the course editor, choose or drag in a PNG, JPEG or WebP. The browser crops it to 16:9, shrinks it to at most 1280×720 and re-encodes it as WebP, so a several-MB photo becomes about 100 KB. It **previews instantly** while a progress bar tracks the upload. The file goes into the course's own folder in the private bucket; the database refuses a path in another course's folder. Explore shows covers through signed links, one batched request per page. Replacing or removing a cover deletes the old file.
- **Rich-text lesson notes:** a _Key notes_ editor on every lesson. It has **Write** and **Preview** tabs, a toolbar (bold, italic, code, heading, lists, link), ⌘/Ctrl + B, I and K, and a counter (5,000 characters, also enforced by the database). Notes are stored as a small Markdown subset and rendered straight into React elements: **no HTML is ever injected**, and links work only for `https:`, `http:` and `mailto:`. Learners see them under the lesson video.

## Optimistic studio and admin lists

- **Optimistic reordering:** moving a unit or lesson shows at once and is announced to screen readers ("Moved “First check” to position 1"). The server catches up in the background; if it refuses, the order snaps back with a message. The optimistic order is tied to the data it was based on, so fresh data replaces it automatically.
- **Admin people list:** search by name or handle, filter by role, sort by name, newest or most Light, 10 per page with an exact count. **Activity log:** filter by kind of action, 10 per page. Both use RTK Query, and changing a role invalidates the cached people and activity pages so both show it at once. A shared `Pager` serves Explore, People and Activity.
- **Responsive:** the accessibility suite checks every page at phone (375 px) **and tablet (768 px)** width for sideways scrolling, and scans the open notification panel and the new studio editors.

## Screens, motion and toasts

- **Every state has a screen.** A branded boot screen matches the HTML shell, so there's no flash. Pages download behind a thin glowing bar while the sidebar or tab bar stays put, and Wisp appears only if a load takes longer than 0.4 s. The **404** is an island lost in the fog with a way home, and a crash shows **"Gloom got into the gears"** with Reload, instead of a blank page.
- **Sign-in screens:** night isles beside the form on wide screens, with the form first on a phone. Registering suggests a handle from your name, checks each field when you leave it, and shows a **password-strength meter** with one concrete tip. **Forgot password** emails a one-time link to `/reset-password`. It answers the same whether or not the email has an account, so it can't be used to find out who's registered.
- **Motion:** pages rise in, the stones on the path and the island cards arrive one after another, cards lift under the pointer, dialogs pop open, and placeholders shimmer. Everything is short and soft, and turned off for people who ask for reduced motion. Fades start at 0.001 opacity, not 0, so Chrome can still measure Largest Contentful Paint.
- **Notifications:** toasts slide in and show a countdown bar. They **pause while hovered or focused**, so nobody loses a message mid-read, and errors stay twice as long. An **offline banner** appears when the connection drops, with a note when it's back.

The security rules behind all of this are in [SECURITY.md](SECURITY.md), and the tables and functions in [API.md](API.md).
