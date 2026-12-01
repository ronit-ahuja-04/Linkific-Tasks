# API

Lumo has no server of its own. The browser talks to Supabase through three surfaces, and every one of them is
protected by Postgres:

1. **Tables** through PostgREST, filtered by Row Level Security (RLS) policies.
2. **RPC functions** (`supabase.rpc(...)`) for anything that grades, awards, publishes or changes a role. They run as
   `SECURITY DEFINER` with their own checks, and only the ones listed below are executable by clients.
3. **Realtime** channels for notifications and generation jobs, which apply the same RLS as a read.

The app never calls Supabase directly from a component. It goes through the typed functions in `src/lib/api/`
(section 3), which turn every failure into an `AppError` with a kind and a readable message (`src/lib/errors.ts`).

## 1. Tables

| Table                            | Holds                                                               | Who can read                                       | Who can write (from the browser)                                             |
| -------------------------------- | ------------------------------------------------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------- |
| `profiles`                       | Name, handle, role, Light, flame, goal, Wisp persona                | Signed in: everyone's public fields                | Your own name, handle, timezone, goal and persona only (column grants)       |
| `courses`                        | Islands: title, island name, guardian, topic, level, status, cover  | Visitors: live; owner and admins: all              | Instructors: their own drafts; status through the rules below                |
| `units`                          | A course's units, ordered                                           | As the course (hidden drafted units: editors only) | Course editors                                                               |
| `lessons`                        | Video or quiz lessons, media path, captions, transcript, notes      | As the unit                                        | Course editors (live lessons can be hidden, not deleted)                     |
| `questions`                      | Prompt, code, options, concept                                      | As the lesson                                      | Through `save_question()` only                                               |
| `answer_keys`                    | Correct option, explanation, a note per wrong option, verified flag | **Nobody** but editors                             | Through `save_question()` only                                               |
| `attempts`                       | Every graded answer                                                 | Your own                                           | Through `submit_answer()` / `review_answer()` only                           |
| `lesson_progress`, `enrollments` | Finished lessons, islands started, goal                             | Your own                                           | Through `complete_lesson()` / `finish_onboarding()` only                     |
| `memory_items`                   | The FSRS schedule per learner and idea (the fog)                    | Your own                                           | Through the grading functions only                                           |
| `certificates`                   | Earned certificates with a public code                              | Your own (anyone through `verify_certificate()`)   | Through `claim_certificate()` only                                           |
| `wisp_flags`                     | Reports about questions                                             | Admins; instructors for their own courses          | Through `report_content()` / `review_flag()` only                            |
| `generation_jobs`                | Ask Wisp draft jobs and their live progress                         | Course editors                                     | Editors queue and cancel; the worker (service role) writes progress          |
| `notifications`                  | Per-person notifications                                            | Your own                                           | Mark read (`read_at` only) and delete your own; rows are written by triggers |
| `audit_log`                      | Role changes, publishing, report reviews, deletions                 | Admins                                             | Written by functions only                                                    |

**Storage:** one private bucket, `course-media`, with files under `<course id>/…` (lesson videos, captions,
`<course id>/cover/…` for covers). A file is readable by anyone who can see its course, through short-lived signed
links; only the course's editors can upload, replace or delete. The bucket limits files to 50 MB.

## 2. RPC functions (callable from the browser)

| Function                                                           | Who                    | What it does                                                                                     | Returns                                                                    |
| ------------------------------------------------------------------ | ---------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| `submit_answer(p_question, p_choice)`                              | Signed in              | Grades an answer on the server, records the attempt, schedules the idea                          | `correct, correct_index, explanation, mistake`                             |
| `complete_lesson(p_lesson)`                                        | Signed in              | Finishes a lesson if every question has a correct attempt; awards Light once and bumps the flame | `xp_awarded, light, flame_days, first_time`                                |
| `due_reviews(p_limit)`                                             | Signed in              | The ideas due for review (the fog), up to 10                                                     | rows of question data (no keys)                                            |
| `review_answer(p_question, p_choice)`                              | Signed in              | Grades a review answer, reschedules it with FSRS, +2 Light if it was really due                  | `correct, correct_index, explanation, mistake, next_due_at, light_awarded` |
| `fog_concepts(p_course)`                                           | Signed in              | Which ideas of an island are fogged                                                              | `concept, due_at`                                                          |
| `finish_onboarding(p_course, p_goal, p_persona, p_start_unit)`     | Signed in              | Saves the setup chat's choices and enrols the learner                                            | —                                                                          |
| `taste_check(p_question, p_choice)`                                | **Anyone**             | Grades a first-unit question of a live island without saving anything                            | `correct, correct_index, explanation, mistake`                             |
| `claim_certificate(p_course)`                                      | Signed in              | Issues a certificate if every visible lesson is finished                                         | the certificate code                                                       |
| `verify_certificate(p_code)`                                       | **Anyone**             | Checks a code; returns only the name, island, date and lesson count                              | one row or none                                                            |
| `report_content(p_question, p_category, p_note)`                   | Signed in              | Files a report with what the learner saw (at most 20 a day)                                      | —                                                                          |
| `review_flag(p_flag, p_status, p_note)`                            | Admins                 | Closes a report with a note; audit-logged; notifies the reporter                                 | —                                                                          |
| `save_question(...)`                                               | Course editors         | Saves a question and its answer key in one transaction, checking the options                     | the question id                                                            |
| `reorder_units(p_course, p_ids)`, `reorder_lessons(p_unit, p_ids)` | Course editors         | Reorders in one atomic call                                                                      | —                                                                          |
| `publish_unit(p_unit)`                                             | Course editors         | Publishes a Wisp-drafted unit, refusing while any answer key is unchecked                        | —                                                                          |
| `delete_course(p_course)`                                          | Owner (drafts), admins | Soft-deletes a course; audit-logged                                                              | —                                                                          |
| `cancel_job(p_job)`                                                | Course editors         | Cancels a queued or running Wisp draft                                                           | —                                                                          |
| `set_user_role(p_user, p_role)`                                    | Admins                 | Changes a role; audit-logged; refuses to remove the last admin                                   | —                                                                          |

Internal helpers (`notify`, `notify_admins`, `bump_flame`, `can_edit_course`, `can_view_course`, `is_admin`,
trigger functions) can't be called by clients.

**Triggers that write notifications:** a report filed (admins and the course owner) or reviewed (the reporter), a
Wisp draft that succeeded or failed (whoever asked), a course sent to review, published or returned, and a
certificate earned.

## 3. The app's data functions (`src/lib/api/`)

Every function is `async`, awaits the lazily loaded client (`supabase()` in `src/lib/supabase.ts`) and throws an
`AppError` on failure. Listeners return an unsubscribe function synchronously.

| Module             | Functions                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `auth.ts`          | `currentProfile()`, `signIn(email, password)`, `signUp({ email, password, displayName, handle, timezone })`, `signOut()`, `onAuthChange(listener)`, `requestPasswordReset(email)`, `updatePassword(password)`, `loadProfile(userId)`                                                                                                                                                                                                                                            |
| `courses.ts`       | `listVisibleCourses()`, `listOwnedCourses(ownerId)`, `getCourseMap(slug)`, `searchCourses({ q, topic, level })`, `exploreCourses({ q, topic, level, guardian, show, sort, page, startedIds })` (6 per page with an exact count), `withCoverUrls(courses)`, `searchPattern(q)`                                                                                                                                                                                                   |
| `learn.ts`         | `getPlayableLesson(id)`, `submitAnswer(questionId, choice)`, `completeLesson(lessonId)`, `completedLessonIds()`, `myEnrollments()`, `finishOnboarding(input)`, `fogConcepts(courseId)`, `dueReviews()`, `reviewAnswer(questionId, choice)`, `myStats(userId)`                                                                                                                                                                                                                   |
| `studio.ts`        | Courses: `createCourse`, `updateCourse`, `setCourseStatus`, `deleteCourse`, `getStudioCourse`. Units: `createUnit`, `updateUnit`, `deleteUnit`, `publishUnit`, `reorderUnits`. Lessons: `createLesson`, `updateLesson` (including notes), `setLessonHidden`, `deleteLesson`, `reorderLessons`, `getStudioLesson`. Questions: `saveQuestion`, `deleteQuestion`. Wisp: `listJobs`, `queueJob`, `cancelJob`, `watchJobs(courseId, onChange)`. Covers: `uploadCover`, `removeCover` |
| `storage.ts`       | `checkFile(file, kind)`, `lessonFilePath(...)`, `uploadWithProgress(...)` (real progress, cancellable), `signedUrl(bucket, path, seconds)`, `removeFile(bucket, path)`                                                                                                                                                                                                                                                                                                          |
| `trust.ts`         | `claimCertificate`, `verifyCertificate`, `myCertificates`, `tasteCheck`, `reportContent`, `listFlags`, `reviewFlag`, `coursesInReview`, `activityPage({ action, page })`                                                                                                                                                                                                                                                                                                        |
| `people.ts`        | `peoplePage({ q, role, sort, page })` (10 per page), `setRole(userId, role)`                                                                                                                                                                                                                                                                                                                                                                                                    |
| `notifications.ts` | `listNotifications()` (latest 30), `markNotificationsRead(ids?)`, `clearNotification(id)`, `watchNotifications(userId, onInsert, onReady)`                                                                                                                                                                                                                                                                                                                                      |

### Example

```ts
import { exploreCourses } from '../lib/api/courses';

// Page 2 of intermediate islands guarded by Nova, newest first.
const { items, total } = await exploreCourses({
  guardian: 'nova',
  level: 'intermediate',
  sort: 'newest',
  page: 2,
});
```

In components, prefer the RTK Query hooks from `src/app/api.ts` where one exists (`useExploreQuery`,
`usePeopleQuery`, `useActivityQuery`, `useNotificationsQuery`, `useSetRoleMutation`,
`useMarkNotificationsReadMutation`, `useClearNotificationMutation`): they add caching, prefetching and optimistic
updates.

## 4. Errors

| Kind         | When                                                               | Message shown                                                    |
| ------------ | ------------------------------------------------------------------ | ---------------------------------------------------------------- |
| `offline`    | The browser is offline or the request never reached the server     | "You're offline. Nothing was sent; try again when you're back."  |
| `auth`       | Wrong password, expired session                                    | "That email and password don't match." / "Please sign in again." |
| `forbidden`  | RLS or a function refused (Postgres `42501`)                       | "You don't have permission to do that."                          |
| `not_found`  | No row, or not visible to you                                      | "That doesn't exist (or isn't visible to you)."                  |
| `validation` | A check constraint (`23514`) or a function's own check             | The specific problem                                             |
| `conflict`   | A unique value is taken (`23505`), such as a course link or handle | "That handle is taken." and similar                              |
| `server`     | Anything else                                                      | "Something went wrong on our side. Please try again."            |
