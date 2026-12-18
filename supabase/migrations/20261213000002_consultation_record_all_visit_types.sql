-- A consultation record for every visit type, with more of it for the visits
-- that need more.
--
-- Until now the structured record (diagnosis / investigations / treatment_plan)
-- was reachable only after a VIRTUAL consultation -- POST
-- /api/appointments/[id]/plan refused anything else, so a doctor finishing a
-- physical visit was pushed back to the free-text doctor_notes field. That was
-- a restriction of the route, not of the data: the columns were always on
-- appointments and always writable.
--
-- Three columns are added here, for the history a doctor takes when they are
-- not standing in their own clinic with the patient's file to hand:
--
--   presenting_complaints  what the patient came with, in their words
--   past_history           relevant past medical / surgical history
--   current_medications    what they are already taking
--
-- All three are plain nullable text. Nothing is required at the database
-- level: which fields a doctor must fill is a clinical workflow decision that
-- differs by visit type, and it is enforced in the API and the form rather
-- than frozen into a constraint. (The API requires complaints, diagnosis and
-- plan; everything else is optional, and "none" is a valid answer.)

ALTER TABLE appointments
  ADD COLUMN IF NOT EXISTS presenting_complaints text,
  ADD COLUMN IF NOT EXISTS past_history          text,
  ADD COLUMN IF NOT EXISTS current_medications   text;

COMMENT ON COLUMN appointments.presenting_complaints IS
  'What the patient presented with. Required by POST /api/appointments/[id]/plan for every visit type; '
  '"none" is an acceptable answer.';
COMMENT ON COLUMN appointments.past_history IS
  'Relevant past medical and surgical history. Collected for home visits and virtual consultations, '
  'where the doctor has no clinic file to hand. Optional.';
COMMENT ON COLUMN appointments.current_medications IS
  'What the patient is already taking. Collected for home visits and virtual consultations. Optional.';

-- Verify:
--   select column_name, is_nullable from information_schema.columns
--   where table_name = 'appointments'
--     and column_name in ('presenting_complaints','past_history','current_medications');
