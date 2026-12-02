import { toAppError } from '../errors';
import { supabase } from '../supabase';
import type { Paged } from '../pages';
import type { Profile, Role } from '../types';
import { searchPattern } from './courses';

/** Admin only (checked in the database), logged in the audit log, refuses to remove the last admin. */
export async function setRole(userId: string, role: Role): Promise<void> {
  const { error } = await (await supabase()).rpc('set_user_role', { p_user: userId, p_role: role });
  if (error) throw toAppError(error);
}

export const PEOPLE_PAGE_SIZE = 10;
export type PeopleSort = 'name' | 'newest' | 'light';

const PEOPLE_SORTS: Record<PeopleSort, { column: string; ascending: boolean }> = {
  name: { column: 'display_name', ascending: true },
  newest: { column: 'created_at', ascending: false },
  light: { column: 'light', ascending: false },
};

/** People for the admin: search by name or handle, filter by role, three sorts, pages (Day 28). */
export async function peoplePage({
  q = '',
  role = '',
  sort = 'name',
  page = 1,
}: {
  q?: string;
  role?: Role | '';
  sort?: PeopleSort;
  page?: number;
}): Promise<Paged<Profile>> {
  let query = (await supabase()).from('profiles').select('*', { count: 'exact' });
  const pattern = searchPattern(q);
  if (pattern) query = query.or(`display_name.ilike.${pattern},handle.ilike.${pattern}`);
  if (role) query = query.eq('role', role);
  const { column, ascending } = PEOPLE_SORTS[sort];
  const from = (Math.max(1, page) - 1) * PEOPLE_PAGE_SIZE;
  const { data, error, count } = await query
    .order(column, { ascending })
    .order('id', { ascending: true })
    .range(from, from + PEOPLE_PAGE_SIZE - 1);
  if (error?.code === 'PGRST103')
    return { items: [], total: (await peoplePage({ q, role, sort })).total };
  if (error) throw toAppError(error);
  return { items: data as Profile[], total: count ?? 0 };
}
