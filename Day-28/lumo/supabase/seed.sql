-- Local seed (`npm run db:reset`). Demo accounts, all with the password: lumo-demo-123
--   Learner:    maya@lumo.local   (@maya)
--   Learner:    sam@lumo.local    (@sam)
--   Instructor: riya@lumo.local   (@riya)
--   Admin:      admin@lumo.local  (@admin)
-- They exist only in the local database. The cloud project gets its own accounts.

do $$
declare
  v_maya  uuid := 'a0000000-0000-4000-8000-000000000001';
  v_sam   uuid := 'a0000000-0000-4000-8000-000000000002';
  v_riya  uuid := 'a0000000-0000-4000-8000-000000000003';
  v_admin uuid := 'a0000000-0000-4000-8000-000000000004';
  v_reef  uuid := 'c0000000-0000-4000-8000-000000000001';
  v_lagoon uuid := 'c0000000-0000-4000-8000-000000000002';
  v_u1 uuid; v_u2 uuid;
  v_l uuid; v_q uuid;
  r record;
begin
  for r in
    select * from (values
      (v_maya,  'maya@lumo.local',  'maya',  'Maya Iyer'),
      (v_sam,   'sam@lumo.local',   'sam',   'Sam Okafor'),
      (v_riya,  'riya@lumo.local',  'riya',  'Riya Menon'),
      (v_admin, 'admin@lumo.local', 'admin', 'Lumo Admin')
    ) as t(id, email, handle, display_name)
  loop
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change
    ) values (
      '00000000-0000-0000-0000-000000000000', r.id, 'authenticated', 'authenticated', r.email,
      extensions.crypt('lumo-demo-123', extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}',
      jsonb_build_object('handle', r.handle, 'display_name', r.display_name, 'timezone', 'Asia/Kolkata'),
      now(), now(), '', '', '', ''
    );
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), r.id, r.id::text, jsonb_build_object('sub', r.id::text, 'email', r.email), 'email', now(), now(), now());
  end loop;

  update public.profiles set role = 'instructor' where id = v_riya;
  update public.profiles set role = 'admin' where id = v_admin;

  -- Code Reef: live, owned by Riya.
  insert into public.courses (id, slug, title, island_name, guardian, topic, level, summary, owner_id, status)
  values (v_reef, 'javascript-foundations', 'JavaScript Foundations', 'Code Reef', 'byte', 'code', 'beginner',
    'Variables, loops and functions in 90-second bites, taught by Byte the robot crab.', v_riya, 'live');

  insert into public.units (course_id, position, title, summary) values
    (v_reef, 1, 'Variables', 'Boxes with names: let, const and strings.') returning id into v_u1;
  insert into public.units (course_id, position, title, summary) values
    (v_reef, 2, 'Loops that know when to stop', 'for, while, and the moment a loop ends.') returning id into v_u2;

  insert into public.lessons (unit_id, position, kind, title, summary, duration_seconds, xp) values
    (v_u1, 1, 'video', 'Boxes with names', 'What a variable is, in 90 seconds.', 88, 10);

  insert into public.lessons (unit_id, position, kind, title, summary, xp) values
    (v_u1, 2, 'quiz', 'let or const?', 'Pick the right box.', 15) returning id into v_l;
  insert into public.questions (lesson_id, position, prompt, code, options, concept) values
    (v_l, 1, 'Which line throws an error?', E'const a = 1;\na = 2;', '["const a = 1;", "a = 2;", "Neither"]', 'let vs const')
    returning id into v_q;
  insert into public.answer_keys (question_id, correct_index, explanation, mistakes, verified) values
    (v_q, 1, 'A const can be set once. Giving it a new value throws a TypeError.',
     '{"0": "Declaring a const is fine; changing it later is the problem.", "2": "Reassigning a const always throws."}', true);

  insert into public.lessons (unit_id, position, kind, title, summary, duration_seconds, xp) values
    (v_u2, 1, 'video', 'For-loops in 90 seconds', 'Start, check, step.', 92, 10);

  insert into public.lessons (unit_id, position, kind, title, summary, xp) values
    (v_u2, 2, 'quiz', 'What prints?', 'Read a loop like the computer does.', 15) returning id into v_l;
  insert into public.questions (lesson_id, position, prompt, code, options, concept) values
    (v_l, 1, 'What will this print?', E'for (let i = 0; i < 3; i++) {\n  console.log(i)\n}', '["0 1 2", "1 2 3", "0 1 2 3"]', 'for-loop bounds')
    returning id into v_q;
  insert into public.answer_keys (question_id, correct_index, explanation, mistakes, verified) values
    (v_q, 0, 'i starts at 0, and the loop stops the moment i < 3 is false.',
     '{"1": "The loop starts where you tell it: i = 0, not 1.", "2": "When i is 3, i < 3 is false, so 3 is never printed."}', true);
  insert into public.questions (lesson_id, position, prompt, code, options, concept) values
    (v_l, 2, 'What does this print?', E'let i = 5;\nwhile (i < 3) { console.log(i); i++ }', '["5", "nothing", "5 6 7", "3 4"]', 'while checks first')
    returning id into v_q;
  insert into public.answer_keys (question_id, correct_index, explanation, mistakes, verified) values
    (v_q, 1, 'A while loop checks before the first lap. 5 < 3 is false, so it never starts.',
     '{"0": "The body never runs: the check fails before the first lap.", "2": "The check fails straight away, so nothing repeats.", "3": "i starts at 5, not 3, and the loop never runs."}', true);

  insert into public.lessons (unit_id, position, kind, title, summary, xp) values
    (v_u2, 3, 'guardian', 'Byte''s loop gauntlet', 'Mixed questions from the whole unit.', 30);

  -- Starfall Lagoon: Riya's draft, invisible to learners.
  insert into public.courses (id, slug, title, island_name, guardian, topic, level, summary, owner_id, status, ai_generated)
  values (v_lagoon, 'data-basics', 'Data Basics', 'Starfall Lagoon', 'nova', 'data', 'beginner',
    'Read the stars, then your own spreadsheets.', v_riya, 'draft', true);
end;
$$;

-- More live islands (owned by the admin), so Explore's search, filters, sorting and pages have something to find.
do $$
declare
  v_admin uuid := 'a0000000-0000-4000-8000-000000000004';
  r record;
  v_u uuid; v_l uuid; v_q uuid;
begin
  for r in
    select * from (values
      ('c0000000-0000-4000-8000-000000000003'::uuid, 'charts-that-tell-the-truth', 'Charts That Tell the Truth', 'Chart Cove', 'nova', 'data', 'intermediate',
       'Pick the right chart, spot a misleading axis, and tell a story with numbers.',
       'Reading a chart', 'Axes, scales and the story they tell.',
       'Where does the axis start?', '["At zero, for bar charts", "Wherever looks dramatic", "At the smallest value"]', 0,
       'Bars compare lengths, so a bar chart''s axis must start at zero or the comparison lies.', 'bar chart baselines'),
      ('c0000000-0000-4000-8000-000000000004'::uuid, 'colour-for-screens', 'Colour for Screens', 'Palette Peaks', 'mystery', 'design', 'beginner',
       'Contrast, palettes and colour that works for everyone, one swatch at a time.',
       'Contrast first', 'Why text needs contrast, and how much.',
       'What contrast ratio does body text need (WCAG AA)?', '["2:1", "4.5:1", "10:1"]', 1,
       'WCAG AA asks for at least 4.5:1 for normal-size text.', 'text contrast'),
      ('c0000000-0000-4000-8000-000000000005'::uuid, 'money-basics', 'Money Basics', 'Coin Keys', 'byte', 'money', 'beginner',
       'Budgets, interest and why small amounts grow, explained with treasure maps.',
       'Where money goes', 'Needs, wants and the 50/30/20 split.',
       'In a 50/30/20 budget, what is the 20 for?', '["Rent", "Fun", "Saving and paying off debt"]', 2,
       'The 20% goes to the future you: savings and paying off debt.', '50/30/20 budget'),
      ('c0000000-0000-4000-8000-000000000006'::uuid, 'spanish-first-words', 'Spanish First Words', 'Hola Harbour', 'nova', 'languages', 'beginner',
       'Greetings, thanks and goodbyes, one friendly word at a time.',
       'Greetings', 'Hello, thank you and goodbye.',
       'How do you say “thank you” in Spanish?', '["Gracias", "Por favor", "De nada"]', 0,
       'Gracias means thank you; por favor is please, and de nada is you’re welcome.', 'spanish greetings'),
      ('c0000000-0000-4000-8000-000000000007'::uuid, 'sleep-and-memory', 'Sleep and Memory', 'Dream Dunes', 'mystery', 'mind', 'beginner',
       'Why a good night’s sleep is the best study session you never notice.',
       'Why sleep helps', 'Sleep files the day away.',
       'When does your brain strengthen the day’s new memories most?', '["During sleep", "Only while studying", "Never after the day ends"]', 0,
       'During sleep, especially deep sleep, the brain replays and strengthens what you learned.', 'sleep consolidation'),
      ('c0000000-0000-4000-8000-000000000008'::uuid, 'sql-basics', 'SQL Basics', 'Query Quay', 'byte', 'code', 'intermediate',
       'Ask a database questions with SELECT, FROM and WHERE.',
       'Choosing rows', 'SELECT, FROM and WHERE.',
       'Which clause keeps only the rows that match a condition?', '["WHERE", "ORDER BY", "SELECT"]', 0,
       'WHERE filters rows; ORDER BY only sorts them, and SELECT picks columns.', 'sql where'),
      ('c0000000-0000-4000-8000-000000000009'::uuid, 'typography-basics', 'Typography Basics', 'Serif Shoals', 'mystery', 'design', 'beginner',
       'Size, spacing and line length: the quiet rules of readable text.',
       'Readable text', 'Size, line length and spacing.',
       'About how many characters per line read most comfortably?', '["20", "45 to 75", "150"]', 1,
       'Lines of roughly 45 to 75 characters are easiest to read; much longer lines tire the eye.', 'line length'),
      ('c0000000-0000-4000-8000-000000000010'::uuid, 'saving-and-interest', 'Saving and Interest', 'Compound Cove', 'byte', 'money', 'intermediate',
       'Why money left to grow earns interest on its interest.',
       'Interest on interest', 'Why savings grow faster over time.',
       '₹1,000 earns 10% compound interest a year. What is it worth after 2 years?', '["₹1,200", "₹1,210", "₹1,100"]', 1,
       'Year one makes it ₹1,100. Year two adds 10% of ₹1,100, which is ₹110, so ₹1,210.', 'compound interest'),
      ('c0000000-0000-4000-8000-000000000011'::uuid, 'averages-that-mislead', 'Averages That Mislead', 'Median Marsh', 'nova', 'data', 'intermediate',
       'Mean, median and the one big number that skews them.',
       'Mean vs median', 'When the average lies.',
       'Incomes of 10, 12, 14 and 200: which best describes a typical person?', '["The mean", "The median", "The largest value"]', 1,
       'One huge value drags the mean up to 59; the median, 13, stays typical.', 'mean vs median'),
      ('c0000000-0000-4000-8000-000000000012'::uuid, 'focus-habits', 'Focus Habits', 'Pomodoro Point', 'mystery', 'mind', 'beginner',
       'Short sprints of focus, short rests, and how to protect them.',
       'Work in sprints', 'Short focus, short rest.',
       'How long is a classic Pomodoro focus sprint?', '["5 minutes", "25 minutes", "2 hours"]', 1,
       'A classic Pomodoro is 25 minutes of focus followed by a 5-minute break.', 'pomodoro'),
      ('c0000000-0000-4000-8000-000000000013'::uuid, 'french-numbers', 'French Numbers', 'Bonjour Bay', 'nova', 'languages', 'beginner',
       'Count from un to dix, then into the market.',
       'Counting to ten', 'Un, deux, trois…',
       'What is “trois” in English?', '["Two", "Three", "Four"]', 1,
       'Un, deux, trois: one, two, three.', 'french numbers'),
      ('c0000000-0000-4000-8000-000000000014'::uuid, 'git-essentials', 'Git Essentials', 'Commit Crags', 'byte', 'code', 'advanced',
       'Stage, commit and push: saving snapshots of your work safely.',
       'Saving snapshots', 'Stage, commit, push.',
       'Which command records your staged changes in the history?', '["git add", "git commit", "git push"]', 1,
       'git add stages changes, git commit records the snapshot, and git push sends it to a remote.', 'git commit')
    ) as t(id, slug, title, island, guardian, topic, level, summary, unit_title, unit_summary, prompt, options, correct, explanation, concept)
  loop
    insert into public.courses (id, slug, title, island_name, guardian, topic, level, summary, owner_id, status)
    values (r.id, r.slug, r.title, r.island, r.guardian, r.topic, r.level, r.summary, v_admin, 'live')
    on conflict (id) do nothing;
    if not found then continue; end if;
    insert into public.units (course_id, position, title, summary) values (r.id, 1, r.unit_title, r.unit_summary) returning id into v_u;
    insert into public.lessons (unit_id, position, kind, title, summary, duration_seconds, xp)
    values (v_u, 1, 'video', r.unit_title || ' in 90 seconds', r.unit_summary, 90, 10);
    insert into public.lessons (unit_id, position, kind, title, summary, xp)
    values (v_u, 2, 'quiz', 'Quick check', 'One question to lock it in.', 15) returning id into v_l;
    insert into public.questions (lesson_id, position, prompt, options, concept)
    values (v_l, 1, r.prompt, r.options::jsonb, r.concept) returning id into v_q;
    insert into public.answer_keys (question_id, correct_index, explanation, verified)
    values (v_q, r.correct, r.explanation, true);
  end loop;
end;
$$;

-- Spread the islands' creation dates, so "Newest first" has a real order.
update public.courses set created_at = now() - ((15 - right(id::text, 2)::int) * interval '1 day')
where id::text like 'c0000000-0000-4000-8000-0000000000%';

-- The demo accounts skip the first-run setup chat (new sign-ups see it).
update public.profiles set onboarded_at = now() where onboarded_at is null;
