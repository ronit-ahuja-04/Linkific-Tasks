import { useEffect, useState } from 'react';
import { ActivityPanel, ReportsPanel, ReviewPanel } from './AdminPanels';
import { errorMessage, usePeopleQuery, useSetRoleMutation } from '../../app/api';
import { useAppSelector } from '../../app/hooks';
import { ErrorPanel, Field, Loading, Pager, SelectField, cardClasses } from '../../components/ui';
import { PEOPLE_PAGE_SIZE, type PeopleSort } from '../../lib/api/people';
import type { Role } from '../../lib/types';
import { showing } from '../../lib/pages';

const ROLES: Role[] = ['learner', 'instructor', 'admin'];

/** People and roles (Day 28: search, role filter, sorting and pages). Role changes go through set_user_role():
 * admin-only, logged, never the last admin. */
function PeoplePanel() {
  const me = useAppSelector((s) => s.auth.profile);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [role, setRoleFilter] = useState<Role | ''>('');
  const [sort, setSort] = useState<PeopleSort>('name');
  const [page, setPage] = useState(1);
  const people = usePeopleQuery({ q, role, sort, page });
  const [changeRole] = useSetRoleMutation();
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  // Search once typing pauses.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQ(text.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [text]);

  const lastPage = Math.max(1, Math.ceil((people.currentData?.total ?? 0) / PEOPLE_PAGE_SIZE));
  const items = people.data?.items ?? [];

  const change = async (id: string, name: string, next: Role) => {
    setSavingId(id);
    setMessage(null);
    const result = await changeRole({ userId: id, role: next });
    setMessage(
      'error' in result
        ? { tone: 'error', text: errorMessage(result.error) }
        : { tone: 'ok', text: `${name} is now ${/^[aeiou]/.test(next) ? 'an' : 'a'} ${next}.` },
    );
    setSavingId(null);
  };

  return (
    <div className="flex flex-col gap-4">
      <div role="search" className="grid grid-cols-2 gap-3 sm:grid-cols-[2fr_1fr_1fr]">
        <div className="col-span-2 sm:col-span-1">
          <Field
            label="Search people"
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Name or @handle"
            maxLength={60}
          />
        </div>
        <SelectField
          label="Role"
          value={role}
          onChange={(e) => {
            setRoleFilter(e.target.value as Role | '');
            setPage(1);
          }}
          options={[
            { value: '', label: 'Everyone' },
            ...ROLES.map((r) => ({ value: r, label: r[0]!.toUpperCase() + r.slice(1) + 's' })),
          ]}
        />
        <SelectField
          label="Sort by"
          value={sort}
          onChange={(e) => {
            setSort(e.target.value as PeopleSort);
            setPage(1);
          }}
          options={[
            { value: 'name', label: 'Name' },
            { value: 'newest', label: 'Newest first' },
            { value: 'light', label: 'Most Light' },
          ]}
        />
      </div>
      <div aria-live="polite">
        {message && (
          <p
            className={[
              'm-0 rounded-2xl px-4 py-3 font-bold',
              message.tone === 'ok'
                ? 'bg-lagoon-soft text-lagoon-ink'
                : 'bg-ember-soft text-ember-ink',
            ].join(' ')}
          >
            {message.text}
          </p>
        )}
      </div>
      {people.data && (
        <p role="status" className="m-0 text-sm font-bold text-dusk">
          {showing(page, PEOPLE_PAGE_SIZE, items.length, people.data.total, 'person', 'people')}
        </p>
      )}
      {people.isLoading && <Loading label="Loading people…" />}
      {people.isError && (
        <ErrorPanel
          title="Couldn’t load people"
          message={errorMessage(people.error)}
          onRetry={() => void people.refetch()}
        />
      )}
      {people.data && items.length === 0 && (
        <p className={cardClasses('m-0 p-6 text-dusk')}>Nobody matches that. Try another name.</p>
      )}
      {items.length > 0 && (
        <div
          aria-busy={people.isFetching || undefined}
          className={cardClasses(
            `overflow-x-auto p-2 transition-opacity ${people.isFetching ? 'opacity-60' : ''}`,
          )}
        >
          <table className="w-full min-w-[560px] border-collapse text-left">
            <thead>
              <tr className="text-sm text-dusk">
                <th scope="col" className="px-3 py-2">
                  Name
                </th>
                <th scope="col" className="px-3 py-2">
                  Handle
                </th>
                <th scope="col" className="px-3 py-2">
                  Light
                </th>
                <th scope="col" className="px-3 py-2">
                  Role
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((person) => (
                <tr key={person.id} className="border-t-2 border-mist">
                  <td className="px-3 py-3 font-extrabold">
                    {person.display_name}
                    {person.id === me?.id && (
                      <span className="ml-2 text-sm font-bold text-dusk">(you)</span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-dusk">@{person.handle}</td>
                  <td className="px-3 py-3 tabular-nums">{person.light}</td>
                  <td className="px-3 py-3">
                    <label className="sr-only" htmlFor={`role-${person.id}`}>
                      Role for {person.display_name}
                    </label>
                    <select
                      id={`role-${person.id}`}
                      value={person.role}
                      disabled={savingId === person.id}
                      onChange={(e) =>
                        void change(person.id, person.display_name, e.target.value as Role)
                      }
                      className="min-h-11 rounded-xl border-2 border-line-strong bg-white px-3 font-bold capitalize"
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={page} lastPage={lastPage} onPage={setPage} label="People pages" />
      <p className="m-0 text-sm text-dusk">
        Only admins can change roles, every change is logged, and Lumo always keeps at least one
        admin.
      </p>
    </div>
  );
}

const TABS = [
  { id: 'reports', label: 'Reports' },
  { id: 'review', label: 'Review queue' },
  { id: 'people', label: 'People & roles' },
  { id: 'activity', label: 'Activity' },
] as const;
type Tab = (typeof TABS)[number]['id'];

/** The admin's desk: what learners reported (wellbeing first), courses waiting to go live, roles, and the log. */
export function AdminPage() {
  const [tab, setTab] = useState<Tab>('reports');
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <span className="text-sm font-bold text-dusk">Admin</span>
        <h1 className="m-0 text-3xl font-bold">Keeping the isles safe</h1>
      </div>
      <div role="tablist" aria-label="Admin sections" className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            id={`tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            onClick={() => setTab(t.id)}
            onKeyDown={(e) => {
              const i = TABS.findIndex((x) => x.id === tab);
              const next = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : null;
              if (next === null) return;
              const target = TABS[(next + TABS.length) % TABS.length]!;
              setTab(target.id);
              document.getElementById(`tab-${target.id}`)?.focus();
            }}
            tabIndex={tab === t.id ? 0 : -1}
            className={[
              'min-h-11 rounded-full border-2 px-4 text-sm font-extrabold',
              tab === t.id
                ? 'border-violet bg-violet text-white'
                : 'border-line-strong bg-white text-ink hover:border-violet',
            ].join(' ')}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'reports' && <ReportsPanel />}
        {tab === 'review' && <ReviewPanel />}
        {tab === 'people' && <PeoplePanel />}
        {tab === 'activity' && <ActivityPanel />}
      </div>
    </div>
  );
}
