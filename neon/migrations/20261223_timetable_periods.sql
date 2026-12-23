-- Study Hub cloud schema level 3: timetable periods (quarters) and teachers.
-- Not applied automatically. Run once against the production branch
-- (Neon console › SQL editor). Until it runs, the app keeps syncing with
-- level 2: periods, teachers and the lessons of new quarters stay on the
-- device only (see src/lib/services/cloudSync.js).
-- Every statement is idempotent; running it twice is harmless.

ALTER TABLE public.lessons ADD COLUMN IF NOT EXISTS teacher text NOT NULL DEFAULT '';
-- Plain text without a foreign key: the periods live in user_settings.
ALTER TABLE public.lessons ADD COLUMN IF NOT EXISTS timetable_id text;

-- [{id, name, from, to, updatedAt, deleted?}]
ALTER TABLE public.user_settings ADD COLUMN IF NOT EXISTS timetables jsonb NOT NULL DEFAULT '[]'::jsonb;

-- The Data API caches the table columns; make it look again.
NOTIFY pgrst, 'reload schema';
