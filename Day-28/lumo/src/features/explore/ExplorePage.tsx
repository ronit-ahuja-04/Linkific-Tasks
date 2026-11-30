import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, errorMessage, useExploreQuery, useStartedIslandsQuery } from '../../app/api';
import { useAppDispatch, useAppSelector } from '../../app/hooks';
import { Guardian, Wisp } from '../../components/characters';
import { CardSkeletons, ErrorPanel, Field, SelectField, cardClasses } from '../../components/ui';
import {
  EXPLORE_PAGE_SIZE,
  type ExploreQuery,
  type ExploreShow,
  type ExploreSort,
} from '../../lib/api/courses';
import type { Course, Level, Topic } from '../../lib/types';
import { exploreSortChosen } from '../prefs/prefsSlice';
import { GUARDIANS, LEVELS, TOPICS } from '../studio/options';

const SORTS: { value: ExploreSort; label: string }[] = [
  { value: 'az', label: 'A to Z' },
  { value: 'newest', label: 'Newest first' },
  { value: 'updated', label: 'Recently updated' },
];
const SHOWS: { value: ExploreShow; label: string }[] = [
  { value: 'all', label: 'All islands' },
  { value: 'mine', label: 'My islands' },
  { value: 'new', label: 'New to me' },
];
const KEYS = ['q', 'topic', 'level', 'guardian', 'sort', 'show', 'page'] as const;
type Key = (typeof KEYS)[number];

const isTopic = (v: string | null): v is Topic => TOPICS.some((t) => t.value === v);
const isLevel = (v: string | null): v is Level => LEVELS.some((l) => l.value === v);
const isGuardian = (v: string | null): v is Course['guardian'] =>
  GUARDIANS.some((g) => g.value === v);
const isSort = (v: string | null): v is ExploreSort => SORTS.some((s) => s.value === v);
const isShow = (v: string | null): v is ExploreShow => SHOWS.some((s) => s.value === v);

/** Waits until typing pauses, so the database isn't asked on every keystroke. */
function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

/** Page numbers with gaps: 1 … 4 5 6 … 12. */
function pageList(current: number, last: number): (number | 'gap')[] {
  const pages = new Set([1, last, current - 1, current, current + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= last).sort((a, b) => a - b);
  const out: (number | 'gap')[] = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1]! > 1) out.push('gap');
    out.push(p);
  });
  return out;
}

/**
 * Islands you can explore (Day 28): search, filter by topic, level, guardian and your own progress, sort three
 * ways, and page through the results. Everything lives in the URL, so a view can be shared or bookmarked and Back
 * works. Results are cached per view, the next page is fetched ahead of time, and the sort you choose is remembered.
 */
export function ExplorePage() {
  const dispatch = useAppDispatch();
  const userId = useAppSelector((s) => s.auth.profile?.id);
  const savedSort = useAppSelector((s) => s.prefs.exploreSort);
  const [params, setParams] = useSearchParams();

  const get = (key: Key) => params.get(key);
  const topic = isTopic(get('topic')) ? (get('topic') as Topic) : '';
  const level = isLevel(get('level')) ? (get('level') as Level) : '';
  const guardian = isGuardian(get('guardian')) ? (get('guardian') as Course['guardian']) : '';
  const sort: ExploreSort = isSort(get('sort')) ? (get('sort') as ExploreSort) : savedSort;
  const show: ExploreShow = isShow(get('show')) ? (get('show') as ExploreShow) : 'all';
  const page = Math.max(1, Number.parseInt(get('page') ?? '1', 10) || 1);
  const [text, setText] = useState(get('q') ?? '');
  const q = useDebounced(text.trim(), 250);

  // React Router applies URL changes in a transition, so `params` can be a render behind when clicks come
  // quickly. Every write starts from the newest params we know about, kept in a ref.
  const latest = useRef(params);
  useEffect(() => {
    latest.current = params;
  }, [params]);
  const write = useCallback(
    (key: Key | null, value: string, replace = false) => {
      const next = key ? new URLSearchParams(latest.current) : new URLSearchParams();
      if (key && value) next.set(key, value);
      else if (key) next.delete(key);
      // A new search or filter starts again at page 1.
      if (key !== 'page') next.delete('page');
      latest.current = next;
      setParams(next, { replace });
    },
    [setParams],
  );

  // Mirror the search into the URL once typing has settled (replace, so keystrokes don't fill the history).
  const settled = q === text.trim();
  useEffect(() => {
    if (settled && (latest.current.get('q') ?? '') !== q) write('q', q, true);
  }, [q, settled, write]);

  const started = useStartedIslandsQuery(userId ?? '', { skip: !userId || show === 'all' });
  const args: ExploreQuery = {
    q,
    topic,
    level,
    guardian,
    sort,
    page,
    show,
    startedIds: show === 'all' ? [] : (started.data ?? []),
  };
  const waiting = show !== 'all' && !started.data;
  const result = useExploreQuery(args, { skip: waiting });
  const total = result.data?.total ?? 0;
  // Decisions about pages use `currentData` (this exact view); `data` may still be the previous view's results,
  // kept on screen while the new ones load.
  const current = result.currentData;
  const lastPage = Math.max(1, Math.ceil((current?.total ?? 0) / EXPLORE_PAGE_SIZE));

  // Fetch the next page in the background, so "Next" feels instant.
  const prefetch = api.usePrefetch('explore');
  useEffect(() => {
    if (current && page < lastPage) prefetch({ ...args, page: page + 1 });
    // args is rebuilt every render; its parts are the real inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, page, lastPage, q, topic, level, guardian, sort, show, started.data, prefetch]);

  // A page number past the end (after a filter shrank the results) goes back to the last real page.
  useEffect(() => {
    if (current && page > lastPage) write('page', String(lastPage), true);
  }, [current, page, lastPage, write]);

  const filtered = Boolean(q || topic || level || guardian || show !== 'all');
  const first = (page - 1) * EXPLORE_PAGE_SIZE + 1;
  const items = result.data?.items ?? [];
  const goTo = (p: number) => {
    write('page', p === 1 ? '' : String(p));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const clearAll = () => {
    setText('');
    write(null, '');
  };

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 px-5 py-8">
      <h1 className="m-0 text-3xl font-bold">New islands on the horizon</h1>

      <div role="search" className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-[2fr_1fr_1fr_1fr]">
          <div className="col-span-2 lg:col-span-1">
            <Field
              label="Search islands"
              type="search"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Loops, budgets, colour…"
              maxLength={60}
              rightSlot={<Search aria-hidden="true" className="mr-2 h-5 w-5 text-dusk" />}
            />
          </div>
          <SelectField
            label="Level"
            value={level}
            onChange={(e) => write('level', e.target.value)}
            options={[{ value: '', label: 'Any level' }, ...LEVELS]}
          />
          <SelectField
            label="Guardian"
            value={guardian}
            onChange={(e) => write('guardian', e.target.value)}
            options={[
              { value: '', label: 'Any guardian' },
              ...GUARDIANS.map((g) => ({ value: g.value, label: g.label })),
            ]}
          />
          <div className="col-span-2 lg:col-span-1">
            <SelectField
              label="Sort by"
              value={sort}
              onChange={(e) => {
                const value = e.target.value as ExploreSort;
                dispatch(exploreSortChosen(value)); // remembered for next time
                write('sort', value === 'az' ? '' : value);
              }}
              options={SORTS}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="group" aria-label="Topic" className="flex flex-wrap gap-2">
            {[{ value: '', label: 'All topics' }, ...TOPICS].map((t) => (
              <button
                key={t.value || 'all'}
                type="button"
                aria-pressed={topic === t.value}
                onClick={() => write('topic', t.value)}
                className={[
                  'min-h-11 rounded-full border-2 px-4 text-sm font-extrabold transition-colors',
                  topic === t.value
                    ? 'border-violet bg-violet text-white'
                    : 'border-line-strong bg-white text-ink hover:border-violet',
                ].join(' ')}
              >
                {t.label}
              </button>
            ))}
          </div>
          {userId && (
            <div
              role="group"
              aria-label="Show"
              className="inline-flex rounded-full border-2 border-line-strong bg-white p-1"
            >
              {SHOWS.map((s) => (
                <button
                  key={s.value}
                  type="button"
                  aria-pressed={show === s.value}
                  onClick={() => write('show', s.value === 'all' ? '' : s.value)}
                  className={[
                    'min-h-9 rounded-full px-3 text-sm font-extrabold transition-colors',
                    show === s.value ? 'bg-night text-white' : 'text-dusk hover:text-ink',
                  ].join(' ')}
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {(result.isLoading || waiting) && !result.data && (
        <CardSkeletons count={EXPLORE_PAGE_SIZE} label="Scanning the horizon" />
      )}
      {(result.isError || started.isError) && (
        <ErrorPanel
          title="Couldn’t load islands"
          message={errorMessage(result.error ?? started.error)}
          onRetry={() => void (started.isError ? started.refetch() : result.refetch())}
        />
      )}
      {result.data && !result.isError && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p role="status" className="m-0 text-sm font-bold text-dusk">
              {total === 0
                ? 'No islands found'
                : `Showing ${first}–${first + items.length - 1} of ${total} island${total === 1 ? '' : 's'}`}
            </p>
            {filtered && total > 0 && (
              <button
                type="button"
                onClick={clearAll}
                className="inline-flex min-h-11 items-center gap-1 text-sm font-extrabold text-violet-ink"
              >
                <X aria-hidden="true" className="h-4 w-4" /> Clear filters
              </button>
            )}
          </div>
          {total === 0 ? (
            <div className={cardClasses('flex flex-col items-center gap-3 p-8 text-center')}>
              <Wisp size={88} mood="think" decorative />
              <p className="m-0 text-dusk">
                {show === 'mine'
                  ? 'You haven’t started an island yet. Pick one from All islands.'
                  : 'Nothing on the horizon for that. Try fewer words or another filter.'}
              </p>
              {filtered && (
                <button
                  type="button"
                  onClick={clearAll}
                  className="inline-flex min-h-11 items-center gap-2 font-extrabold text-violet-ink"
                >
                  <X aria-hidden="true" className="h-4 w-4" /> Clear search and filters
                </button>
              )}
            </div>
          ) : (
            <ul
              aria-busy={result.isFetching || undefined}
              className={`m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(260px,100%),1fr))] gap-4 p-0 transition-opacity ${result.isFetching ? 'opacity-60' : ''}`}
            >
              {items.map((course, i) => (
                <li
                  key={course.id}
                  className={cardClasses(
                    'stagger lift flex animate-enter flex-col gap-3 overflow-hidden p-5',
                  )}
                  style={{ '--i': i } as CSSProperties}
                >
                  {course.cover_url && (
                    <img
                      src={course.cover_url}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="-mx-5 -mt-5 mb-1 aspect-video w-[calc(100%+2.5rem)] max-w-none bg-night object-cover"
                    />
                  )}
                  <div className="flex items-center gap-3">
                    <Guardian guardian={course.guardian} size={56} decorative />
                    <div className="flex flex-col">
                      <h2 className="m-0 text-xl font-semibold">{course.island_name}</h2>
                      <span className="text-sm text-dusk">
                        {course.title} · <span className="capitalize">{course.level}</span>
                      </span>
                    </div>
                  </div>
                  <p className="m-0 flex-1 text-dusk">{course.summary}</p>
                  <Link
                    to={`/map?island=${course.slug}`}
                    className="font-extrabold text-violet-ink"
                    aria-label={`Open the map of ${course.island_name}`}
                  >
                    Open the map
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {lastPage > 1 && (
            <nav aria-label="Pages" className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => goTo(page - 1)}
                disabled={page <= 1}
                className="inline-flex min-h-11 items-center gap-1 rounded-xl px-3 font-extrabold text-violet-ink hover:bg-violet-soft disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft aria-hidden="true" className="h-5 w-5" />
                <span className="sr-only sm:not-sr-only">Previous</span>
              </button>
              {pageList(page, lastPage).map((p, i) =>
                p === 'gap' ? (
                  <span key={`gap-${i}`} aria-hidden="true" className="px-1 text-dusk">
                    …
                  </span>
                ) : (
                  <button
                    key={p}
                    type="button"
                    onClick={() => goTo(p)}
                    aria-label={`Page ${p}`}
                    aria-current={p === page ? 'page' : undefined}
                    className={[
                      'min-h-11 min-w-11 rounded-xl font-extrabold transition-colors',
                      p === page
                        ? 'bg-violet text-white'
                        : 'text-ink hover:bg-violet-soft hover:text-violet-ink',
                    ].join(' ')}
                  >
                    {p}
                  </button>
                ),
              )}
              <button
                type="button"
                onClick={() => goTo(page + 1)}
                disabled={page >= lastPage}
                className="inline-flex min-h-11 items-center gap-1 rounded-xl px-3 font-extrabold text-violet-ink hover:bg-violet-soft disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span className="sr-only sm:not-sr-only">Next</span>
                <ChevronRight aria-hidden="true" className="h-5 w-5" />
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
