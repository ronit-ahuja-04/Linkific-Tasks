import { toAppError } from '../errors';
import { supabase } from '../supabase';
import type { Course, CourseMap, Lesson, Level, Topic, Unit } from '../types';

const COURSE_COLUMNS =
  'id, slug, title, island_name, guardian, topic, level, summary, owner_id, status, version, ai_generated, updated_at, cover_path';

/** Courses the current viewer can see (RLS decides: live ones for everyone, plus own drafts for staff). */
export async function listVisibleCourses(): Promise<Course[]> {
  const { data, error } = await (
    await supabase()
  )
    .from('courses')
    .select(COURSE_COLUMNS)
    .is('deleted_at', null)
    .order('created_at', { ascending: true });
  if (error) throw toAppError(error);
  return data as Course[];
}

export async function listOwnedCourses(ownerId: string): Promise<Course[]> {
  const { data, error } = await (
    await supabase()
  )
    .from('courses')
    .select(COURSE_COLUMNS)
    .eq('owner_id', ownerId)
    .is('deleted_at', null)
    .order('updated_at', { ascending: false });
  if (error) throw toAppError(error);
  return data as Course[];
}

/** One course with its units and lessons, in path order. */
export async function getCourseMap(slug: string): Promise<CourseMap> {
  const { data, error } = await (
    await supabase()
  )
    .from('courses')
    .select(
      `${COURSE_COLUMNS}, units(id, course_id, position, title, summary, lessons(id, unit_id, position, kind, title, summary, duration_seconds, xp, questions(concept)))`,
    )
    .eq('slug', slug)
    .is('deleted_at', null)
    .single();
  if (error) throw toAppError(error);
  type RawLesson = Lesson & { questions: { concept: string }[] };
  const course = data as unknown as Course & { units: (Unit & { lessons: RawLesson[] })[] };
  const units = [...course.units]
    .sort((a, b) => a.position - b.position)
    .map((u) => ({
      ...u,
      lessons: [...u.lessons]
        .sort((a, b) => a.position - b.position)
        .map(({ questions, ...l }) => ({
          ...l,
          concepts: [...new Set(questions.map((q) => q.concept))],
        })),
    }));
  const [withCover] = await withCoverUrls([course]);
  return { ...withCover!, units };
}

export interface CourseSearch {
  q?: string;
  topic?: Topic | '';
  level?: Level | '';
}

/**
 * Words people type become an ILIKE pattern. PostgREST's or=() syntax treats , ( ) and quotes specially, and
 * ILIKE treats % _ \ as wildcards, so those are dropped: searching is for words, not patterns.
 */
export function searchPattern(q: string): string | null {
  const cleaned = q
    .replace(/[%_\\,()"'*:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return cleaned ? `%${cleaned}%` : null;
}

/** Live islands for Explore, searched and filtered by the database (title, island name or summary). */
export async function searchCourses({
  q = '',
  topic = '',
  level = '',
}: CourseSearch): Promise<Course[]> {
  let query = (await supabase())
    .from('courses')
    .select(COURSE_COLUMNS)
    .eq('status', 'live')
    .is('deleted_at', null);
  const pattern = searchPattern(q);
  if (pattern) {
    query = query.or(
      `title.ilike.${pattern},island_name.ilike.${pattern},summary.ilike.${pattern}`,
    );
  }
  if (topic) query = query.eq('topic', topic);
  if (level) query = query.eq('level', level);
  const { data, error } = await query.order('island_name', { ascending: true }).limit(60);
  if (error) throw toAppError(error);
  return data as Course[];
}

/** Add short-lived links to the covers (one request for the whole list; RLS on storage decides who may read). */
export async function withCoverUrls<T extends Course>(courses: T[]): Promise<T[]> {
  const paths = courses.map((c) => c.cover_path).filter((p): p is string => Boolean(p));
  if (paths.length === 0) return courses.map((c) => ({ ...c, cover_url: null }));
  const { data } = await (
    await supabase()
  ).storage
    .from('course-media')
    .createSignedUrls(paths, 3600);
  const urls = new Map((data ?? []).map((d) => [d.path, d.signedUrl]));
  return courses.map((c) => ({
    ...c,
    cover_url: c.cover_path ? (urls.get(c.cover_path) ?? null) : null,
  }));
}

export type ExploreSort = 'az' | 'newest' | 'updated';
export type ExploreShow = 'all' | 'mine' | 'new';
export const EXPLORE_PAGE_SIZE = 6;

export interface ExploreQuery extends CourseSearch {
  guardian?: Course['guardian'] | '';
  sort?: ExploreSort;
  /** 1-based. */
  page?: number;
  /** For "My islands" / "New to me": the islands this person has started. */
  show?: ExploreShow;
  startedIds?: string[];
}

export interface ExplorePage {
  items: Course[];
  /** Matches across all pages (from the database's exact count). */
  total: number;
}

const SORTS: Record<ExploreSort, { column: string; ascending: boolean }> = {
  az: { column: 'island_name', ascending: true },
  newest: { column: 'created_at', ascending: false },
  updated: { column: 'updated_at', ascending: false },
};

/**
 * Explore (Day 28): search, four filters, three sort orders and pages, all done by the database, which also
 * returns the exact number of matches so the page can say "7–12 of 13".
 */
export async function exploreCourses({
  q = '',
  topic = '',
  level = '',
  guardian = '',
  sort = 'az',
  page = 1,
  show = 'all',
  startedIds = [],
}: ExploreQuery): Promise<ExplorePage> {
  if (show === 'mine' && startedIds.length === 0) return { items: [], total: 0 };
  let query = (await supabase())
    .from('courses')
    .select(COURSE_COLUMNS, { count: 'exact' })
    .eq('status', 'live')
    .is('deleted_at', null);
  const pattern = searchPattern(q);
  if (pattern) {
    query = query.or(
      `title.ilike.${pattern},island_name.ilike.${pattern},summary.ilike.${pattern}`,
    );
  }
  if (topic) query = query.eq('topic', topic);
  if (level) query = query.eq('level', level);
  if (guardian) query = query.eq('guardian', guardian);
  if (show === 'mine') query = query.in('id', startedIds);
  if (show === 'new' && startedIds.length)
    query = query.not('id', 'in', `(${startedIds.join(',')})`);
  const { column, ascending } = SORTS[sort];
  const from = (Math.max(1, page) - 1) * EXPLORE_PAGE_SIZE;
  const { data, error, count } = await query
    .order(column, { ascending })
    .order('id', { ascending: true }) // a stable order, so no island appears on two pages
    .range(from, from + EXPLORE_PAGE_SIZE - 1);
  // A page past the end (an old link, or results that shrank) isn't an error: it's an empty page. Report the real
  // total so the page can move back to the last one that exists.
  if (error?.code === 'PGRST103') {
    const { total } = await exploreCourses({
      q,
      topic,
      level,
      guardian,
      sort,
      page: 1,
      show,
      startedIds,
    });
    return { items: [], total };
  }
  if (error) throw toAppError(error);
  return { items: await withCoverUrls(data as Course[]), total: count ?? 0 };
}
