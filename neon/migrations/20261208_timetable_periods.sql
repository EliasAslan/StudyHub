-- Study Hub cloud schema level 3: date-scoped weekly timetable periods.
-- Apply once to support syncing timetable periods across devices. Until the
-- table exists, the app continues to keep periods locally.
-- Every statement is idempotent.

CREATE TABLE IF NOT EXISTS public.timetable_periods (
  user_id uuid NOT NULL DEFAULT auth.uid(),
  id text NOT NULL,
  name text NOT NULL DEFAULT '',
  start_date date NOT NULL,
  end_date date NOT NULL,
  lessons jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at bigint NOT NULL DEFAULT 0,
  updated_at bigint NOT NULL DEFAULT 0,
  deleted_at bigint,
  PRIMARY KEY (user_id, id),
  CONSTRAINT timetable_periods_dates_check CHECK (start_date <= end_date),
  CONSTRAINT timetable_periods_lessons_check CHECK (jsonb_typeof(lessons) = 'array')
);

CREATE INDEX IF NOT EXISTS timetable_periods_user_dates_idx
  ON public.timetable_periods (user_id, start_date, end_date);

ALTER TABLE public.timetable_periods ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS studyhub_own_rows ON public.timetable_periods;
CREATE POLICY studyhub_own_rows ON public.timetable_periods
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.timetable_periods TO authenticated;
