-- Prevent duplicate weekly bonuses across the clinic reference and dental app.
-- Existing duplicates must be reviewed before this migration can be applied.
CREATE UNIQUE INDEX IF NOT EXISTS incentive_weekly_attendance_unique_idx
  ON incentive_records (recipient_user_id, clinic_id, week_start_date)
  WHERE type = 'WEEKLY_ATTENDANCE_500' AND week_start_date IS NOT NULL;
