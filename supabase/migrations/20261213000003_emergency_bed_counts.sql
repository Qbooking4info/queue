-- Bed space, as a number, and only from the emergency department.
--
-- Two things were wrong with what came before.
--
-- 1. hospitals.bed_space_status was one of four words ('enough' | 'limited' |
--    'very_limited' | 'none'). A patient deciding whether to travel to a
--    hospital in an emergency, and a crew deciding where to drive, were being
--    told "limited" -- which is 3 beds at a 10-bed clinic and 300 at a
--    1000-bed one. The number is what they actually need.
--
-- 2. hospital_beds (20261121000004) made every hospital-scoped user keep a
--    per-bed board of every ward in the building, and derived that word from
--    it. Nobody in a Nigerian hospital is going to keep a live per-bed
--    register in a phone app, and bed space only ever mattered here for one
--    question: can the emergency department take this patient now. So the
--    general bed board stops driving anything, and the emergency department
--    (or, for a single-clinic hospital, the hospital itself) enters two
--    numbers instead.
--
-- Who may write them is unchanged and already enforced in
-- web/src/app/api/hospitals/[id]/bed-space/route.ts: hospital_admin,
-- super_admin, or clinic_admin/front_desk assigned to the hospital's
-- emergency clinic.

ALTER TABLE hospitals
  ADD COLUMN IF NOT EXISTS beds_free  int,
  ADD COLUMN IF NOT EXISTS beds_total int,
  -- How often whoever is at the emergency desk is asked to refresh the
  -- numbers. They choose the interval; they cannot choose "never", which is
  -- why there is no null and no zero here. 300 minutes (5 h) is the ceiling.
  ADD COLUMN IF NOT EXISTS bed_space_reminder_minutes int NOT NULL DEFAULT 15;

DO $$ BEGIN
  ALTER TABLE hospitals ADD CONSTRAINT hospitals_beds_free_nonneg  CHECK (beds_free  IS NULL OR beds_free  >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE hospitals ADD CONSTRAINT hospitals_beds_total_nonneg CHECK (beds_total IS NULL OR beds_total >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE hospitals ADD CONSTRAINT hospitals_beds_free_lte_total
    CHECK (beds_free IS NULL OR beds_total IS NULL OR beds_free <= beds_total);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE hospitals ADD CONSTRAINT hospitals_bed_reminder_interval
    CHECK (bed_space_reminder_minutes IN (10, 15, 60, 120, 180, 300));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

COMMENT ON COLUMN hospitals.beds_free IS
  'Free emergency beds right now, as entered by the emergency department. NULL means never reported -- which is shown to patients as "not reported", never as zero and never as plenty.';
COMMENT ON COLUMN hospitals.beds_total IS
  'Emergency beds in total, so "2" can be read as 2 of 10 rather than as a bare number.';
COMMENT ON COLUMN hospitals.bed_space_reminder_minutes IS
  'Minutes between bed-space prompts at the emergency desk: 10, 15, 60, 120, 180 or 300. The desk picks the interval; it cannot switch the prompt off.';

-- ---------------------------------------------------------------------------
-- The word, now derived from the numbers
-- ---------------------------------------------------------------------------
--
-- Every existing reader (patient hospital list, ambulance destination picker,
-- dispatch ranking) still reads bed_space_status, so it keeps its meaning and
-- is simply computed from beds_free/beds_total. Thresholds are the same
-- proportions 20261121000004 used, so nothing changes meaning under anyone.
CREATE OR REPLACE FUNCTION hospitals_derive_bed_space()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.beds_free IS NULL OR NEW.beds_total IS NULL OR NEW.beds_total = 0 THEN
    -- Nothing reported: leave bed_space_status exactly as it is. A hospital
    -- that has not adopted the numbers yet is not silently reset to 'unknown'.
    RETURN NEW;
  END IF;

  NEW.bed_space_status := CASE
    WHEN NEW.beds_free = 0                                     THEN 'none'
    WHEN NEW.beds_free::numeric / NEW.beds_total <= 0.10        THEN 'very_limited'
    WHEN NEW.beds_free::numeric / NEW.beds_total <= 0.30        THEN 'limited'
    ELSE 'enough'
  END;

  IF TG_OP = 'INSERT'
     OR NEW.beds_free  IS DISTINCT FROM OLD.beds_free
     OR NEW.beds_total IS DISTINCT FROM OLD.beds_total THEN
    NEW.bed_space_updated_at := now();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS hospitals_derive_bed_space ON hospitals;
CREATE TRIGGER hospitals_derive_bed_space
  BEFORE INSERT OR UPDATE OF beds_free, beds_total ON hospitals
  FOR EACH ROW EXECUTE FUNCTION hospitals_derive_bed_space();

-- ---------------------------------------------------------------------------
-- The general bed board stops driving anything
-- ---------------------------------------------------------------------------
--
-- The table and its rows are left alone -- this drops only its claim on
-- bed_space_status, which the numbers above now own. Two writers for one
-- column is how a desk's entry silently reverts.
DROP TRIGGER IF EXISTS hospital_beds_refresh_space ON hospital_beds;

COMMENT ON TABLE hospital_beds IS
  'DEPRECATED (20261213000003). The per-bed ward board is no longer written or read by any app, and no longer derives hospitals.bed_space_status -- emergency bed space is hospitals.beds_free / hospitals.beds_total, entered by the emergency department. Rows are retained, not migrated.';

-- Verification (read-only; run after applying)
--   select id, name, beds_free, beds_total, bed_space_status, bed_space_reminder_minutes from hospitals limit 5;
--   -- setting beds_free=2, beds_total=10 on one hospital should leave bed_space_status='limited'
--   -- and move bed_space_updated_at; setting beds_free=0 should give 'none'.
--   select tgname from pg_trigger where tgrelid = 'hospital_beds'::regclass and not tgisinternal;
