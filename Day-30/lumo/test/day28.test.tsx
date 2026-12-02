import { describe, expect, it, vi, beforeEach } from 'vitest';
import { api } from '../src/app/api';
import { createAppStore } from '../src/app/store';
import { timeAgo } from '../src/lib/time';
import type { AppNotification } from '../src/lib/types';

const remote = vi.hoisted(() => ({
  listNotifications: vi.fn(),
  markNotificationsRead: vi.fn(),
  clearNotification: vi.fn(),
  watchNotifications: vi.fn(() => () => {}),
  NOTIFICATION_LIMIT: 30,
}));
vi.mock('../src/lib/api/notifications', () => remote);

const note = (id: string, read = false): AppNotification => ({
  id,
  kind: 'report_reviewed',
  title: `Note ${id}`,
  body: '',
  link: null,
  read_at: read ? '2026-11-30T09:00:00Z' : null,
  created_at: '2026-11-30T09:00:00Z',
});

async function loaded() {
  const store = createAppStore();
  remote.listNotifications.mockResolvedValue([note('a'), note('b'), note('c', true)]);
  await store.dispatch(api.endpoints.notifications.initiate('u1'));
  const unread = () =>
    api.endpoints.notifications
      .select('u1')(store.getState())
      .data?.filter((n) => !n.read_at).length;
  return { store, unread };
}

beforeEach(() => vi.clearAllMocks());

describe('notifications cache (RTK Query)', () => {
  it('loads once and shares the result', async () => {
    const { store } = await loaded();
    await store.dispatch(api.endpoints.notifications.initiate('u1'));
    expect(remote.listNotifications).toHaveBeenCalledTimes(1);
  });

  it('marks read optimistically, before the server answers', async () => {
    const { store, unread } = await loaded();
    let answer!: () => void;
    remote.markNotificationsRead.mockReturnValue(new Promise<void>((r) => (answer = r)));
    const pending = store.dispatch(api.endpoints.markNotificationsRead.initiate({ userId: 'u1' }));
    expect(unread()).toBe(0); // already updated on screen
    answer();
    await pending;
    expect(unread()).toBe(0);
  });

  it('rolls back and says so when the server refuses', async () => {
    const { store, unread } = await loaded();
    remote.markNotificationsRead.mockRejectedValue(new Error('offline'));
    await store.dispatch(
      api.endpoints.markNotificationsRead.initiate({ userId: 'u1', ids: ['a'] }),
    );
    expect(unread()).toBe(2);
    expect(store.getState().toast.at(-1)).toMatchObject({ tone: 'error' });
  });

  it('clears a notification optimistically', async () => {
    const { store } = await loaded();
    remote.clearNotification.mockResolvedValue(undefined);
    await store.dispatch(api.endpoints.clearNotification.initiate({ userId: 'u1', id: 'b' }));
    const ids = api.endpoints.notifications
      .select('u1')(store.getState())
      .data?.map((n) => n.id);
    expect(ids).toEqual(['a', 'c']);
  });
});

describe('timeAgo', () => {
  const now = new Date('2026-11-30T12:00:00Z').getTime();
  it('reads naturally', () => {
    expect(timeAgo('2026-11-30T11:59:40Z', now)).toBe('just now');
    expect(timeAgo('2026-11-30T11:55:00Z', now)).toBe('5 minutes ago');
    expect(timeAgo('2026-11-29T12:00:00Z', now)).toBe('yesterday');
    expect(timeAgo('2026-11-09T12:00:00Z', now)).toBe('3 weeks ago');
  });
});

describe('saved preferences', () => {
  it('come back after a reload, and anything unreadable falls back to defaults', async () => {
    const { loadPrefs, savePrefs, defaultPrefs } = await import('../src/features/prefs/prefsSlice');
    savePrefs({ exploreSort: 'newest', motion: 'reduce' });
    expect(loadPrefs()).toEqual({ exploreSort: 'newest', motion: 'reduce' });
    localStorage.setItem(
      'lumo:prefs:v1',
      JSON.stringify({ exploreSort: 'drop table', motion: '<script>' }),
    );
    expect(loadPrefs()).toEqual(defaultPrefs);
    localStorage.setItem('lumo:prefs:v1', '{not json');
    expect(loadPrefs()).toEqual(defaultPrefs);
  });
});
