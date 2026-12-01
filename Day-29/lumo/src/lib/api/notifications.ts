import { toAppError } from '../errors';
import { subscribe, supabase } from '../supabase';
import type { AppNotification } from '../types';

/** The notification centre (Day 28). Rows are written by database triggers; RLS shows each person only their own. */

const COLUMNS = 'id, kind, title, body, link, read_at, created_at';
export const NOTIFICATION_LIMIT = 30;

export async function listNotifications(): Promise<AppNotification[]> {
  const { data, error } = await (
    await supabase()
  )
    .from('notifications')
    .select(COLUMNS)
    .order('created_at', { ascending: false })
    .limit(NOTIFICATION_LIMIT);
  if (error) throw toAppError(error);
  return data as AppNotification[];
}

/** Mark some (or, with no ids, all unread) notifications read. */
export async function markNotificationsRead(ids?: string[]): Promise<void> {
  let query = (await supabase())
    .from('notifications')
    .update({ read_at: new Date().toISOString() });
  query = ids ? query.in('id', ids) : query.is('read_at', null);
  const { error } = await query;
  if (error) throw toAppError(error);
}

export async function clearNotification(id: string): Promise<void> {
  const { error } = await (await supabase()).from('notifications').delete().eq('id', id);
  if (error) throw toAppError(error);
}

/** New notifications for this person, as they're written (Realtime applies the same RLS as a read). */
export function watchNotifications(
  userId: string,
  onInsert: (notification: AppNotification) => void,
  onReady?: () => void,
): () => void {
  return subscribe((client) => {
    const channel = client
      .channel(`notifications:${userId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          if (payload.new && 'id' in payload.new) onInsert(payload.new as AppNotification);
        },
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') onReady?.();
      });
    return () => {
      void client.removeChannel(channel);
    };
  });
}
