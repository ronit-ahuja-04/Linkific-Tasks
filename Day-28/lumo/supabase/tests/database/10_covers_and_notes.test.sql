-- Day 28: cover images stay inside their course's folder; lesson notes are bounded; only editors change either.
begin;
select plan(6);

select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
set local role authenticated;
select lives_ok(
  $$ update public.courses set cover_path = 'c0000000-0000-4000-8000-000000000001/cover/a.webp'
     where id = 'c0000000-0000-4000-8000-000000000001' $$,
  'the owner sets a cover inside the course''s own folder');
select throws_ok(
  $$ update public.courses set cover_path = 'c0000000-0000-4000-8000-000000000003/cover/a.webp'
     where id = 'c0000000-0000-4000-8000-000000000001' $$,
  '23514', null, 'a cover can''t point into another course''s files');
select lives_ok(
  $$ update public.lessons set notes = '**Start**, check, step.'
     where id = (select l.id from public.lessons l join public.units u on u.id = l.unit_id
                 where u.course_id = 'c0000000-0000-4000-8000-000000000001' limit 1) $$,
  'the owner writes lesson notes');
select throws_ok(
  $$ update public.lessons set notes = repeat('a', 5001)
     where id = (select l.id from public.lessons l join public.units u on u.id = l.unit_id
                 where u.course_id = 'c0000000-0000-4000-8000-000000000001' limit 1) $$,
  '23514', null, 'notes are limited to 5,000 characters');
reset role;

-- Maya (a learner) can read both, but her updates change nothing.
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
update public.courses set cover_path = null where id = 'c0000000-0000-4000-8000-000000000001';
select is((select cover_path from public.courses where id = 'c0000000-0000-4000-8000-000000000001'),
          'c0000000-0000-4000-8000-000000000001/cover/a.webp', 'a learner can''t remove a cover');
select ok((select count(*) > 0 from public.lessons where notes = '**Start**, check, step.'), 'learners read the notes');

select * from finish();
rollback;
