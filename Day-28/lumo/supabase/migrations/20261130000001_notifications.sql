-- Lumo Day 28: the notification centre.
--
-- Notifications are written by the database itself, from triggers on the events people care about, so nothing in
-- the browser can forge one and nothing is missed if a tab is closed:
--   * a learner's report is reviewed            → the reporter
--   * a report is filed                          → the admins, and the course's owner (so they can fix it)
--   * Wisp finishes or fails a draft             → whoever asked for it
--   * a course is sent for review / goes live / is sent back → the admins / the owner
--   * a certificate is earned                    → the learner
-- Each person reads, marks read and deletes only their own. New rows stream to the bell over Realtime.

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in (
    'report_reviewed', 'report_filed', 'draft_ready', 'draft_failed',
    'course_in_review', 'course_live', 'course_returned', 'certificate'
  )),
  title text not null check (char_length(title) between 1 and 120),
  body text not null default '' check (char_length(body) <= 300),
  link text check (link is null or (link like '/%' and char_length(link) <= 200)),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_recent_idx on public.notifications (user_id, created_at desc);
create index notifications_user_unread_idx on public.notifications (user_id) where read_at is null;

alter table public.notifications enable row level security;
create policy "people read their own notifications" on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));
create policy "people mark their own notifications read" on public.notifications
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "people clear their own notifications" on public.notifications
  for delete to authenticated using (user_id = (select auth.uid()));

-- Only "read" can change from the browser; the content is the server's. Revoke the local stack's default grants
-- first (hosted projects start with none), then grant exactly this.
revoke all on public.notifications from anon, authenticated, service_role;
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant select, insert, update, delete on public.notifications to service_role;

alter publication supabase_realtime add table public.notifications;

-- From now on, new tables start with no privileges locally too, the same as on the hosted project, so a migration
-- can't accidentally rely on (or leak through) the local default. Every table states its own grants.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- Writing notifications (internal only)
-- ---------------------------------------------------------------------------------------------------------------
create function public.notify(p_user uuid, p_kind text, p_title text, p_body text, p_link text) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, kind, title, body, link)
  select p_user, p_kind, left(p_title, 120), left(coalesce(p_body, ''), 300), p_link
  where p_user is not null
$$;
revoke execute on function public.notify(uuid, text, text, text, text) from public, anon, authenticated;

create function public.notify_admins(p_kind text, p_title text, p_body text, p_link text, p_except uuid default null)
returns void language sql security definer set search_path = '' as $$
  select public.notify(id, p_kind, p_title, p_body, p_link)
  from public.profiles where role = 'admin' and id is distinct from p_except
$$;
revoke execute on function public.notify_admins(text, text, text, text, uuid) from public, anon, authenticated;

-- Reports: filed (admins + owner) and reviewed (reporter).
create function public.on_flag_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_course public.courses;
  v_lesson uuid;
begin
  select * into v_course from public.courses where id = new.course_id;
  select q.lesson_id into v_lesson from public.questions q where q.id = new.question_id;
  if tg_op = 'INSERT' then
    perform public.notify_admins('report_filed', 'New report on ' || coalesce(v_course.island_name, 'a course'),
      initcap(replace(new.category, '_', ' ')) || coalesce(': ' || nullif(new.learner_text, ''), ''), '/admin', new.user_id);
    if v_course.owner_id is distinct from new.user_id then
      perform public.notify(v_course.owner_id, 'report_filed', 'A learner reported a question on ' || v_course.island_name,
        'Open the lesson in the studio to take a look.', '/studio/' || v_course.id);
    end if;
  elsif new.status <> old.status and new.status <> 'open' then
    perform public.notify(new.user_id, 'report_reviewed', 'Your report was reviewed',
      case new.status
        when 'adjusted' then 'Thanks! The question was fixed.'
        when 'approved' then 'Thanks! We checked it and the question is right as it is.'
        else 'Thanks! It has been passed on for a closer look.'
      end || coalesce(' Note: ' || new.admin_note, ''),
      case when v_lesson is not null then '/learn/' || v_lesson end);
  end if;
  return new;
end;
$$;
create trigger notify_on_flag after insert or update of status on public.wisp_flags
  for each row execute function public.on_flag_change();

-- Wisp's drafts: done or failed → whoever asked.
create function public.on_job_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_island text := (select island_name from public.courses where id = new.course_id);
begin
  if new.status is not distinct from old.status then return new; end if;
  if new.status = 'succeeded' then
    perform public.notify(new.requested_by, 'draft_ready',
      'Wisp drafted “' || coalesce(new.result ->> 'unit_title', 'a new unit') || '”',
      'Check its questions on ' || coalesce(v_island, 'your island') || ', then publish it.', '/studio/' || new.course_id);
  elsif new.status = 'failed' then
    perform public.notify(new.requested_by, 'draft_failed', 'Wisp couldn’t finish a draft',
      coalesce(nullif(new.error, ''), 'Something went wrong. Try again in a moment.'), '/studio/' || new.course_id);
  end if;
  return new;
end;
$$;
create trigger notify_on_job after update of status on public.generation_jobs
  for each row execute function public.on_job_change();

-- Course review: sent for review → admins; published → owner; sent back → owner.
create function public.on_course_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is not distinct from old.status then return new; end if;
  if new.status = 'in_review' then
    perform public.notify_admins('course_in_review', new.island_name || ' is waiting for review',
      new.title, '/admin', new.owner_id);
  elsif new.status = 'live' then
    perform public.notify(new.owner_id, 'course_live', new.island_name || ' is live!',
      'Learners can find it in Explore now.', '/studio/' || new.id);
  elsif new.status = 'draft' and old.status = 'in_review' and new.owner_id is distinct from (select auth.uid()) then
    perform public.notify(new.owner_id, 'course_returned', new.island_name || ' was sent back to draft',
      'An admin wants a few changes before it goes live.', '/studio/' || new.id);
  end if;
  return new;
end;
$$;
create trigger notify_on_course_status after update of status on public.courses
  for each row execute function public.on_course_status();

-- Certificates → the learner.
create function public.on_certificate() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.notify(new.user_id, 'certificate',
    'Certificate earned: ' || coalesce((select island_name from public.courses where id = new.course_id), 'an island'),
    'Share the link: anyone can verify it.', '/verify/' || new.code);
  return new;
end;
$$;
create trigger notify_on_certificate after insert on public.certificates
  for each row execute function public.on_certificate();

revoke execute on function public.on_flag_change(), public.on_job_change(), public.on_course_status(),
  public.on_certificate() from public, anon, authenticated;
