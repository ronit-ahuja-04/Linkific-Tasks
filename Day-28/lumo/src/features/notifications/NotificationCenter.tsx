import {
  Award,
  Bell,
  CheckCheck,
  ClipboardCheck,
  Flag,
  Rocket,
  Sparkles,
  TriangleAlert,
  Undo2,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useClearNotificationMutation,
  useMarkNotificationsReadMutation,
  useNotificationsQuery,
} from '../../app/api';
import { useAppSelector } from '../../app/hooks';
import { Wisp } from '../../components/characters';
import { Button, Dialog, ErrorPanel, Skeleton } from '../../components/ui';
import { toAppError } from '../../lib/errors';
import { timeAgo } from '../../lib/time';
import type { AppNotification, NotificationKind } from '../../lib/types';

const ICONS: Record<NotificationKind, { icon: LucideIcon; className: string }> = {
  report_reviewed: { icon: Flag, className: 'bg-lagoon-soft text-lagoon-ink' },
  report_filed: { icon: Flag, className: 'bg-ember-soft text-ember-ink' },
  draft_ready: { icon: Sparkles, className: 'bg-glow-soft text-glow-ink' },
  draft_failed: { icon: TriangleAlert, className: 'bg-ember-soft text-ember-ink' },
  course_in_review: { icon: ClipboardCheck, className: 'bg-violet-soft text-violet-ink' },
  course_live: { icon: Rocket, className: 'bg-lagoon-soft text-lagoon-ink' },
  course_returned: { icon: Undo2, className: 'bg-glow-soft text-glow-ink' },
  certificate: { icon: Award, className: 'bg-glow-soft text-glow-ink' },
};

/** The bell: unread count on a badge, and the list in a dialog. `look` matches the shell it sits in. */
export function NotificationCenter({ look }: { look: 'learner' | 'staff' }) {
  const userId = useAppSelector((s) => s.auth.profile?.id);
  const [open, setOpen] = useState(false);
  const query = useNotificationsQuery(userId ?? '', { skip: !userId });
  const unread = query.data?.filter((n) => !n.read_at).length ?? 0;
  if (!userId) return null;

  const label = unread ? `Notifications, ${unread} unread` : 'Notifications';
  const badge = unread > 0 && (
    <span
      key={unread}
      aria-hidden="true"
      className="absolute -top-1.5 left-1/2 ml-1 flex h-5 min-w-5 animate-pop items-center justify-center rounded-full bg-ember px-1 text-[11px] font-black text-white ring-2 ring-white"
    >
      {unread > 9 ? '9+' : unread}
    </span>
  );

  return (
    <>
      {look === 'learner' ? (
        <button
          type="button"
          aria-label={label}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          className="flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-extrabold text-dusk hover:text-ink md:min-h-12 md:flex-row md:justify-start md:gap-3 md:rounded-2xl md:px-3 md:text-base"
        >
          <span className="relative">
            <Bell aria-hidden="true" className="h-6 w-6" />
            {badge}
          </span>
          Alerts
        </button>
      ) : (
        <button
          type="button"
          aria-label={label}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          className="flex min-h-11 items-center gap-3 rounded-xl px-3 font-extrabold text-moon hover:text-white"
        >
          <span className="relative">
            <Bell aria-hidden="true" className="h-5 w-5" />
            {badge}
          </span>
          Notifications
        </button>
      )}
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Notifications"
        description={unread ? `${unread} unread` : 'You’re all caught up.'}
      >
        <NotificationList userId={userId} onNavigate={() => setOpen(false)} />
      </Dialog>
    </>
  );
}

function NotificationList({ userId, onNavigate }: { userId: string; onNavigate: () => void }) {
  const query = useNotificationsQuery(userId);
  const [markRead] = useMarkNotificationsReadMutation();
  const [clear] = useClearNotificationMutation();
  const navigate = useNavigate();

  if (query.isLoading) {
    return (
      <div role="status" aria-label="Loading notifications" className="flex flex-col gap-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-3">
            <Skeleton className="h-10 w-10 rounded-full" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          </div>
        ))}
      </div>
    );
  }
  if (query.isError) {
    return (
      <ErrorPanel
        title="Couldn’t load your notifications"
        message={toAppError(query.error).message}
        onRetry={() => void query.refetch()}
      />
    );
  }
  const items = query.data ?? [];
  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-8 text-center">
        <Wisp size={80} mood="happy" decorative glow={false} />
        <p className="m-0 font-display text-xl font-semibold">All quiet on the isles</p>
        <p className="m-0 max-w-xs text-dusk">
          Reviews of your reports, finished drafts and certificates will show up here.
        </p>
      </div>
    );
  }

  const open = (n: AppNotification) => {
    if (!n.read_at) void markRead({ userId, ids: [n.id] });
    if (n.link) {
      onNavigate();
      navigate(n.link);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex justify-end">
        <Button
          variant="plain"
          size="sm"
          disabled={!items.some((n) => !n.read_at)}
          onClick={() => void markRead({ userId })}
        >
          <CheckCheck aria-hidden="true" className="h-4 w-4" />
          Mark all as read
        </Button>
      </div>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {items.map((n, i) => {
          const { icon: Icon, className } = ICONS[n.kind];
          return (
            <li
              key={n.id}
              className={`stagger flex animate-enter items-start gap-2 rounded-2xl border-2 p-2 ${n.read_at ? 'border-line bg-white' : 'border-violet-soft bg-violet-soft/40'}`}
              style={{ '--i': i } as CSSProperties}
            >
              <button
                type="button"
                onClick={() => open(n)}
                className="flex flex-1 items-start gap-3 rounded-xl p-1 text-left hover:bg-mist/60"
              >
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${className}`}
                >
                  <Icon aria-hidden="true" className="h-5 w-5" />
                </span>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="flex items-center gap-2 font-extrabold">
                    {!n.read_at && (
                      <span className="h-2 w-2 shrink-0 rounded-full bg-violet">
                        <span className="sr-only">Unread: </span>
                      </span>
                    )}
                    {n.title}
                  </span>
                  {n.body && <span className="text-sm text-dusk">{n.body}</span>}
                  <time dateTime={n.created_at} className="text-xs font-bold text-dusk">
                    {timeAgo(n.created_at)}
                  </time>
                </span>
              </button>
              <button
                type="button"
                aria-label={`Clear “${n.title}”`}
                onClick={() => void clear({ userId, id: n.id })}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-dusk hover:bg-mist"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
