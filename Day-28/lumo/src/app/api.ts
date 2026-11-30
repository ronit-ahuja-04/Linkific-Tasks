import { createApi, fakeBaseQuery } from '@reduxjs/toolkit/query/react';
import { toastAdded } from '../features/toast/toastSlice';
import {
  NOTIFICATION_LIMIT,
  clearNotification,
  listNotifications,
  markNotificationsRead,
  watchNotifications,
} from '../lib/api/notifications';
import { toAppError, type AppError } from '../lib/errors';
import type { AppNotification } from '../lib/types';

/**
 * Server state with RTK Query (Day 28). The data functions stay in src/lib/api (plain supabase-js calls); this layer
 * adds what plain fetching lacks:
 *   * caching: one request per key, shared by every component, kept warm for five minutes;
 *   * optimistic updates: the screen changes at once, and rolls back with a message if the server says no;
 *   * Realtime: new rows are written straight into the cache.
 */
async function run<T>(load: () => Promise<T>): Promise<{ data: T } | { error: AppError }> {
  try {
    return { data: await load() };
  } catch (error) {
    return { error: toAppError(error) };
  }
}

export const api = createApi({
  reducerPath: 'api',
  baseQuery: fakeBaseQuery<AppError>(),
  keepUnusedDataFor: 300,
  // Back online after a drop: fetch again, since anything sent while offline (Realtime included) was missed.
  refetchOnReconnect: true,
  endpoints: (build) => ({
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
  useNotificationsQuery,
  useMarkNotificationsReadMutation,
  useClearNotificationMutation,
} = api;
