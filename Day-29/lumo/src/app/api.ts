import { createApi, fakeBaseQuery } from '@reduxjs/toolkit/query/react';
import { toastAdded } from '../features/toast/toastSlice';
import {
  NOTIFICATION_LIMIT,
  clearNotification,
  listNotifications,
  markNotificationsRead,
  watchNotifications,
} from '../lib/api/notifications';
import { exploreCourses, type ExplorePage, type ExploreQuery } from '../lib/api/courses';
import { myEnrollments } from '../lib/api/learn';
import { peoplePage, setRole, type PeopleSort } from '../lib/api/people';
import { activityPage, type AuditEntry } from '../lib/api/trust';
import type { Paged } from '../lib/pages';
import { toAppError, type ErrorKind } from '../lib/errors';
import type { AppNotification, Profile, Role } from '../lib/types';

/**
 * Server state with RTK Query (Day 28). The data functions stay in src/lib/api (plain supabase-js calls); this layer
 * adds what plain fetching lacks:
 *   * caching: one request per key, shared by every component, kept warm for five minutes;
 *   * optimistic updates: the screen changes at once, and rolls back with a message if the server says no;
 *   * Realtime: new rows are written straight into the cache.
 */
async function run<T>(load: () => Promise<T>): Promise<{ data: T } | { error: ApiError }> {
  try {
    return { data: await load() };
  } catch (error) {
    // Redux state must stay plain data, so the AppError travels as its fields.
    const { kind, message, code } = toAppError(error);
    return { error: { kind, message, code } };
  }
}

/** A failed request as stored in the cache: the AppError's fields, already in human words. */
export interface ApiError {
  kind: ErrorKind;
  message: string;
  code?: string;
}

/** The human message of a query error (or a fallback). */
export function errorMessage(error: unknown): string {
  return typeof error === 'object' &&
    error &&
    'message' in error &&
    typeof error.message === 'string'
    ? error.message
    : 'Something went wrong. Please try again.';
}

export const api = createApi({
  reducerPath: 'api',
  baseQuery: fakeBaseQuery<ApiError>(),
  keepUnusedDataFor: 300,
  // Back online after a drop: fetch again, since anything sent while offline (Realtime included) was missed.
  refetchOnReconnect: true,
  tagTypes: ['People', 'Activity'],
  endpoints: (build) => ({
    /** The admin's people list, one page per search/filter/sort combination. */
    people: build.query<
      Paged<Profile>,
      { q: string; role: Role | ''; sort: PeopleSort; page: number }
    >({
      queryFn: (args) => run(() => peoplePage(args)),
      providesTags: ['People'],
    }),

    /** The audit log, one page per action filter. Fresh when reopened after 30 s. */
    activity: build.query<Paged<AuditEntry>, { action: string; page: number }>({
      queryFn: (args) => run(() => activityPage(args)),
      providesTags: ['Activity'],
    }),

    /** Changing a role refreshes every cached people page and the log (which records the change). */
    setRole: build.mutation<void, { userId: string; role: Role }>({
      queryFn: ({ userId, role }) => run(() => setRole(userId, role)),
      invalidatesTags: ['People', 'Activity'],
    }),

    /** One page of Explore. Every filter combination is its own cache entry, so Back is instant. */
    explore: build.query<ExplorePage, ExploreQuery>({
      queryFn: (args) => run(() => exploreCourses(args)),
      keepUnusedDataFor: 120,
    }),

    /** The islands this person has started (for Explore's "My islands" / "New to me"). */
    startedIslands: build.query<string[], string>({
      queryFn: () => run(async () => (await myEnrollments()).map((e) => e.course_id)),
    }),

    /** The signed-in person's latest notifications (the user id keys the cache, so accounts never mix). */
    notifications: build.query<AppNotification[], string>({
      queryFn: () => run(listNotifications),
      async onCacheEntryAdded(
        userId,
        { cacheDataLoaded, cacheEntryRemoved, updateCachedData, dispatch },
      ) {
        try {
          await cacheDataLoaded;
        } catch {
          return; // the list failed to load; nothing to keep live
        }
        const arrived = (notification: AppNotification) => {
          let added = false;
          updateCachedData((draft) => {
            if (draft.some((n) => n.id === notification.id)) return;
            added = true;
            draft.unshift(notification);
            draft.sort((a, b) => b.created_at.localeCompare(a.created_at));
            draft.splice(NOTIFICATION_LIMIT);
          });
          if (added && !notification.read_at) dispatch(toastAdded('info', notification.title));
        };
        // Once the live channel is open, look once more: anything written between the first load and the
        // subscription would otherwise be missed until the next reload.
        const stop = watchNotifications(userId, arrived, () => {
          listNotifications().then(
            (latest) => latest.forEach(arrived),
            () => {},
          );
        });
        await cacheEntryRemoved;
        stop();
      },
    }),

    /** Mark some (or all unread) read: instant on screen, undone if the server refuses. */
    markNotificationsRead: build.mutation<void, { userId: string; ids?: string[] }>({
      queryFn: ({ ids }) => run(() => markNotificationsRead(ids)),
      async onQueryStarted({ userId, ids }, { dispatch, queryFulfilled }) {
        const now = new Date().toISOString();
        const patch = dispatch(
          api.util.updateQueryData('notifications', userId, (draft) => {
            for (const n of draft) if (!n.read_at && (!ids || ids.includes(n.id))) n.read_at = now;
          }),
        );
        try {
          await queryFulfilled;
        } catch {
          patch.undo();
          dispatch(toastAdded('error', 'Couldn’t mark that as read. Try again.'));
        }
      },
    }),

    clearNotification: build.mutation<void, { userId: string; id: string }>({
      queryFn: ({ id }) => run(() => clearNotification(id)),
      async onQueryStarted({ userId, id }, { dispatch, queryFulfilled }) {
        const patch = dispatch(
          api.util.updateQueryData('notifications', userId, (draft) =>
            draft.filter((n) => n.id !== id),
          ),
        );
        try {
          await queryFulfilled;
        } catch {
          patch.undo();
          dispatch(toastAdded('error', 'Couldn’t clear that notification. Try again.'));
        }
      },
    }),
  }),
});

export const {
  usePeopleQuery,
  useActivityQuery,
  useSetRoleMutation,
  useExploreQuery,
  useStartedIslandsQuery,
  useNotificationsQuery,
  useMarkNotificationsReadMutation,
  useClearNotificationMutation,
} = api;
