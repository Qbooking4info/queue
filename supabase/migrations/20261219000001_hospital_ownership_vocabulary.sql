-- Widen hospital ownership, and let a private facility name its proprietor.
--
-- 20260828000003 split ownership onto its own axis with five values
-- (private | federal | state | mission | ngo). Two real Nigerian cases had
-- nowhere to go and were being recorded as 'private', which is wrong in a way
-- that matters to a patient searching for care, because they cannot walk into
-- either one:
--
--   * the clinic a company runs for its own staff -- an oil terminal, a
--     factory, a bank head office;
--   * the clinic a school or university runs for its students.
--
-- The wider set follows the Federal Ministry of Health's Health Facility
-- Registry, which splits public ownership by tier (federal / state / LGA, plus
-- military and paramilitary) and private ownership by kind (for-profit,
-- faith-based, NGO, organisation). Matching that vocabulary keeps Queue's
-- records aligned with the national register instead of a parallel scheme.
--
-- Widening a CHECK cannot invalidate an existing row: every one of the five old
-- values is still legal, so there is nothing to backfill and no row to rewrite.
-- The vocabulary is mirrored in packages/shared/lib/hospitalOwnership.ts.

ALTER TABLE public.hospitals DROP CONSTRAINT IF EXISTS hospitals_ownership_check;
ALTER TABLE public.hospitals ADD CONSTRAINT hospitals_ownership_check
  CHECK (ownership IS NULL OR ownership IN (
    'private', 'company', 'school',
    'federal', 'state', 'lga', 'military',
    'mission', 'ngo'
  ));

COMMENT ON COLUMN public.hospitals.ownership IS
  'Who runs the facility, per the FMoH Health Facility Registry vocabulary. Nullable -- not asked of hospitals onboarded before 2026-08-28. See hospitals_ownership_check and packages/shared/lib/hospitalOwnership.ts.';

-- The proprietor, for the categories that have one. Entirely optional, and
-- deliberately not a foreign key to users: the owner of a private hospital is
-- very often not a Queue account, and demanding that they become one to be
-- recorded would mean the field simply goes unfilled.
ALTER TABLE public.hospitals
  ADD COLUMN IF NOT EXISTS owner_name  text CHECK (owner_name  IS NULL OR char_length(owner_name)  BETWEEN 1 AND 120),
  ADD COLUMN IF NOT EXISTS owner_phone text CHECK (owner_phone IS NULL OR char_length(owner_phone) BETWEEN 1 AND 32),
  ADD COLUMN IF NOT EXISTS owner_email text CHECK (owner_email IS NULL OR char_length(owner_email) BETWEEN 3 AND 160);

COMMENT ON COLUMN public.hospitals.owner_name  IS 'Proprietor, for private/company/school/faith-based/NGO facilities. Optional; never asked of a government facility.';
COMMENT ON COLUMN public.hospitals.owner_phone IS 'Proprietor contact phone. Optional.';
COMMENT ON COLUMN public.hospitals.owner_email IS 'Proprietor contact email. Optional.';

-- These are written by the onboarding API with the service-role key, never by
-- the client, so no column grant to `authenticated` is added here on purpose.
