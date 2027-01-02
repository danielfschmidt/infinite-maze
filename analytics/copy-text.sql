-- Apply in one transaction. Preserve every existing activity type.
ALTER TABLE public.maze_activity
  DROP CONSTRAINT maze_activity_kind_check,
  ADD CONSTRAINT maze_activity_kind_check
  CHECK (kind IN ('signup','level','enter','explore','manual','3d','map','copy_text'));
