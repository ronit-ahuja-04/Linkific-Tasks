-- Lumo Day 28: course cover images and lesson notes.
--
--   * courses.cover_path: an image in the private course-media bucket, inside that course's own folder
--     (<course id>/cover/…), so the existing storage policies apply: editors upload, anyone who can see the course
--     reads it through a short-lived signed link, and drafts never leak.
--   * lessons.notes: the lesson's key notes, written in the studio's rich-text editor and stored as a small,
--     safe subset of Markdown (rendered by the app without ever injecting HTML).
-- Both columns are covered by the existing table grants (editors update courses and lessons; RLS decides which).

alter table public.courses add column cover_path text
  check (cover_path is null or (cover_path like id::text || '/cover/%' and char_length(cover_path) <= 200));

alter table public.lessons add column notes text not null default ''
  check (char_length(notes) <= 5000);
