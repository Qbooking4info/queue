-- Bed space columns were never granted to anon.
--
-- 20260726000004 replaced the table-level SELECT grant on hospitals with an
-- explicit column allowlist, and warned in its own comment that a column added
-- later is not automatically visible to anon. bed_space_status and
-- bed_space_updated_at were added after it and never granted, and
-- 20261213000003 has just added beds_free and beds_total.
--
-- Nothing is currently broken by that: every public read of these goes through
-- web/src/app/api/public/hospitals, which uses the service-role client, and the
-- apps' direct-Supabase fallback runs as `authenticated`, which still holds
-- table-level SELECT. This grant is so the anon fallback path reports the same
-- bed space as the cached route rather than failing the whole select, since a
-- patient choosing an emergency hospital is exactly who needs these four.
--
-- These are the numbers patients and crews are shown on purpose. Nothing here
-- is a new disclosure.

GRANT SELECT (bed_space_status, bed_space_updated_at, beds_free, beds_total)
  ON hospitals TO anon;

-- Deliberately NOT granted: bed_space_reminder_minutes. How often a desk is
-- prompted is the hospital's internal operating setting, not something a
-- patient needs or should infer staffing from.

-- Verification (read-only; run after applying)
--   select column_name from information_schema.column_privileges
--    where table_name = 'hospitals' and grantee = 'anon' and privilege_type = 'SELECT'
--    order by column_name;
