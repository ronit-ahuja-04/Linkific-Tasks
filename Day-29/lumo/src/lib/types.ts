/** Row shapes of the Lumo schema (supabase/migrations/20261128000001_lumo_schema.sql). */
export type Role = 'learner' | 'instructor' | 'admin';
export type CourseStatus = 'draft' | 'in_review' | 'live' | 'archived';
export type LessonKind = 'video' | 'quiz' | 'practice' | 'guardian';
export type Guardian = 'byte' | 'nova' | 'mystery';
export type Topic = 'code' | 'data' | 'design' | 'money' | 'languages' | 'mind';

export interface Profile {
  id: string;
  handle: string;
  display_name: string;
  role: Role;
  timezone: string;
  daily_goal_minutes: number;
  wisp_persona: 'cheeky' | 'calm' | 'coach';
  light: number;
  flame_days: number;
  best_flame: number;
  last_goal_date: string | null;
  embers: number;
  /** Null until the learner has finished the first-run setup chat with Wisp. */
  onboarded_at: string | null;
}

export interface Course {
  id: string;
  slug: string;
  title: string;
  island_name: string;
  guardian: Guardian;
  topic: Topic;
  level: 'beginner' | 'intermediate' | 'advanced';
  summary: string;
  owner_id: string;
  status: CourseStatus;
  version: number;
  ai_generated: boolean;
  updated_at: string;
  /** Cover image in the course-media bucket (Day 28). */
  cover_path: string | null;
  /** A short-lived signed link to the cover, filled in where covers are shown. */
  cover_url?: string | null;
}

export interface Lesson {
  id: string;
  unit_id: string;
  position: number;
  kind: LessonKind;
  title: string;
  summary: string;
  duration_seconds: number | null;
  xp: number;
  /** The ideas this lesson's questions check (for fog on the map). Present on map loads. */
  concepts?: string[];
}

export interface Unit {
  id: string;
  course_id: string;
  position: number;
  title: string;
  summary: string;
  lessons: Lesson[];
}

export interface CourseMap extends Course {
  units: Unit[];
}

export type Level = Course['level'];

/** A lesson as the studio sees it: media, hidden state and how many questions it has. */
export interface StudioLesson extends Lesson {
  video_path: string | null;
  /** WebVTT captions for the video, next to it in the course-media bucket. */
  captions_path: string | null;
  transcript: string | null;
  /** Key notes, in Lumo's small Markdown subset (Day 28). */
  notes: string;
  deleted_at: string | null;
  question_count: number;
  /** Questions whose answer key no person has checked yet (AI drafts). */
  unchecked_count: number;
}

export interface StudioUnit extends Omit<Unit, 'lessons'> {
  lessons: StudioLesson[];
  /** False for a unit Wisp drafted that hasn't been published: learners can't see it. */
  published: boolean;
  ai_drafted: boolean;
}

export interface StudioCourse extends Course {
  units: StudioUnit[];
}

export interface Question {
  id: string;
  lesson_id: string;
  position: number;
  prompt: string;
  code: string | null;
  options: string[];
  concept: string;
}

export interface AnswerKey {
  correct_index: number;
  explanation: string;
  /** Option index (as a string) to the note shown when a learner picks that wrong option. */
  mistakes: Record<string, string>;
  verified: boolean;
}

export interface QuestionWithKey extends Question {
  key: AnswerKey | null;
}

export type JobStatus =
  'queued' | 'running' | 'waiting_quota' | 'succeeded' | 'failed' | 'cancelled';
export type JobKind = 'outline' | 'lesson' | 'quiz' | 'video';

export interface GenerationJob {
  id: string;
  course_id: string;
  kind: JobKind;
  status: JobStatus;
  progress: number;
  message: string;
  error: string | null;
  attempts: number;
  created_at: string;
  updated_at: string;
  input: { topic?: string; notes?: string };
  /** What the worker made: the unit, question counts, what the code check dropped, whether the video rendered. */
  result: {
    unit_title?: string;
    questions_kept?: number;
    questions_dropped?: { prompt: string; reason: string }[];
    answers_corrected?: number;
    video?: string;
    model?: string;
  } | null;
  /** When a job waiting for AI quota will try again. */
  run_after: string | null;
}

// ---------------------------------------------------------------------------------------------------------------
// The learner loop (M3)
// ---------------------------------------------------------------------------------------------------------------

/** A question as a learner sees it: never the answer key. */
export interface LearnQuestion {
  id: string;
  prompt: string;
  code: string | null;
  options: string[];
  concept: string;
}

/** What the server says after an answer (lesson or review). */
export interface Grade {
  correct: boolean;
  correct_index: number;
  explanation: string;
  mistake: string | null;
}

export interface LessonCompletion {
  xp_awarded: number;
  light: number;
  flame_days: number;
  first_time: boolean;
}

export interface Enrollment {
  course_id: string;
  start_unit: number;
  last_opened_at: string;
}

export interface ReviewItem extends LearnQuestion {
  course_id: string;
  island_name: string;
}

export interface ReviewGrade extends Grade {
  next_due_at: string;
  light_awarded: number;
}

/** Day 28: written by database triggers, one per person; only `read_at` changes from the browser. */
export type NotificationKind =
  | 'report_reviewed'
  | 'report_filed'
  | 'draft_ready'
  | 'draft_failed'
  | 'course_in_review'
  | 'course_live'
  | 'course_returned'
  | 'certificate';

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  link: string | null;
  read_at: string | null;
  created_at: string;
}
