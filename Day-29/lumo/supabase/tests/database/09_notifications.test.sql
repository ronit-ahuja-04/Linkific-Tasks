-- Day 28: notifications are written by triggers, and each person sees and changes only their own.
begin;
select plan(14);

create temporary table ids on commit drop as
select (select q.id from public.questions q join public.lessons l on l.id = q.lesson_id
          join public.units u on u.id = l.unit_id
        where u.course_id = 'c0000000-0000-4000-8000-000000000001' and u.published and l.deleted_at is null
        limit 1) as q;
grant select on ids to authenticated;

-- Maya (learner) reports a question on Code Reef (owned by Riya).
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select public.report_content((select q from ids), 'integrity', 'N-test: B looks right');
reset role;

select is((select count(*) from public.notifications where user_id = 'a0000000-0000-4000-8000-000000000004' and kind = 'report_filed'
           and created_at >= now() - interval '1 minute'), 1::bigint, 'the admin hears about a new report');
select is((select count(*) from public.notifications where user_id = 'a0000000-0000-4000-8000-000000000003' and kind = 'report_filed'
           and created_at >= now() - interval '1 minute'), 1::bigint, 'so does the course owner');
select is((select count(*) from public.notifications where user_id = 'a0000000-0000-4000-8000-000000000001' and kind = 'report_filed'),
          0::bigint, 'the reporter isn''t told about their own report');

-- The admin reviews it: Maya is told, with a link to the lesson.
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
set local role authenticated;
select public.review_flag((select id from public.wisp_flags where learner_text = 'N-test: B looks right'), 'adjusted', 'Fixed the wording');
reset role;
select ok((select body like 'Thanks! The question was fixed.%Fixed the wording' and link like '/learn/%'
           from public.notifications where user_id = 'a0000000-0000-4000-8000-000000000001' and kind = 'report_reviewed'
           order by created_at desc limit 1), 'the reporter hears the outcome, with the note and a link to the lesson');

-- Maya's view.
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*) from public.notifications where user_id <> 'a0000000-0000-4000-8000-000000000001'), 0::bigint,
          'learners see only their own notifications');
select lives_ok($$ update public.notifications set read_at = now() where kind = 'report_reviewed' $$, 'they can mark them read');
select ok((select bool_and(read_at is not null) from public.notifications where kind = 'report_reviewed'), '…and it sticks');
select throws_ok($$ update public.notifications set title = 'Forged' $$, '42501', null, 'but can''t rewrite what they say');
select throws_ok($$ insert into public.notifications (user_id, kind, title) values ('a0000000-0000-4000-8000-000000000001', 'certificate', 'Free cert') $$,
                 '42501', null, 'nor create their own');
select throws_ok($$ select public.notify('a0000000-0000-4000-8000-000000000002', 'certificate', 'Hi', '', null) $$,
                 '42501', null, 'nor call the internal notify()');
select lives_ok($$ delete from public.notifications where kind = 'report_reviewed' $$, 'they can clear their own');
reset role;

-- Riya sends a course for review: the admin is told. The worker finishes a draft: Riya is told.
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
set local role authenticated;
update public.courses set status = 'in_review' where id = 'c0000000-0000-4000-8000-000000000002';
reset role;
select is((select count(*) from public.notifications where user_id = 'a0000000-0000-4000-8000-000000000004' and kind = 'course_in_review'
           and title like 'Starfall Lagoon%'), 1::bigint, 'sending a course for review tells the admins');

insert into public.generation_jobs (id, course_id, requested_by, kind, status, input)
values ('e9000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000003', 'outline', 'running', '{"topic":"Stars"}');
update public.generation_jobs set status = 'succeeded', result = '{"unit_title":"Reading the stars"}' where id = 'e9000000-0000-4000-8000-000000000001';
select is((select title from public.notifications where user_id = 'a0000000-0000-4000-8000-000000000003' and kind = 'draft_ready'
           order by created_at desc limit 1), 'Wisp drafted “Reading the stars”', 'a finished draft tells whoever asked for it');

-- A certificate tells the learner, with its public link.
insert into public.lesson_progress (user_id, lesson_id)
select 'a0000000-0000-4000-8000-000000000002', l.id from public.lessons l join public.units u on u.id = l.unit_id
where u.course_id = 'c0000000-0000-4000-8000-000000000005' and u.published and l.deleted_at is null on conflict do nothing;
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;
select public.claim_certificate('c0000000-0000-4000-8000-000000000005');
select ok((select link like '/verify/%' from public.notifications where kind = 'certificate'), 'earning a certificate notifies the learner');

select * from finish();
rollback;
