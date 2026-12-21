-- Split the stored person name into first / middle / last.
--
-- Every registration flow (patient, doctor, hospital admin, ambulance operator)
-- used to ask for one "Full name" and write it to users.full_name. One box is
-- not good enough for a hospital record: staff search patients by surname, a
-- queue pass and a referral letter print "Surname, First", and
-- "Chukwuemeka Adaeze Okonkwo" typed into one field cannot be split apart
-- afterwards without guessing -- plenty of Nigerian patients have two given
-- names, and plenty have a surname that arrives first in everyday use.
--
-- full_name STAYS, and stays NOT NULL. It is what every screen, RPC, export and
-- notification template already reads, and this migration does not chase those
-- down. The apps now write both: the three parts, and the composed string.
-- Treat full_name as the display name and these as the structured truth.
--
-- Nullable on purpose: 20261013000001 added columns to this table the same way.
-- Existing rows are backfilled below, but a row written by an older app build --
-- or by the EAS APKs already on people's phones -- still only sets full_name,
-- and must not fail.

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS first_name  text CHECK (first_name  IS NULL OR char_length(first_name)  BETWEEN 1 AND 80),
  ADD COLUMN IF NOT EXISTS middle_name text CHECK (middle_name IS NULL OR char_length(middle_name) BETWEEN 1 AND 80),
  ADD COLUMN IF NOT EXISTS last_name   text CHECK (last_name   IS NULL OR char_length(last_name)   BETWEEN 1 AND 80);

COMMENT ON COLUMN public.users.first_name  IS 'Given name. Written at registration alongside full_name; backfilled by 20261218000001 for older rows.';
COMMENT ON COLUMN public.users.middle_name IS 'Optional middle name(s). NULL when not given.';
COMMENT ON COLUMN public.users.last_name   IS 'Surname. What staff search and sort by.';

-- Column-level grants, same as every other column the apps write at sign-up
-- (20260816000002 locked this table down to an explicit allow-list, so a new
-- column is unwritable until it is named here -- that mismatch has already
-- caused one incident of orphaned auth rows with no profile).
GRANT INSERT (first_name, middle_name, last_name) ON public.users TO authenticated;
GRANT UPDATE (first_name, middle_name, last_name) ON public.users TO authenticated;

-- Backfill. First word is the given name, last word the surname, anything
-- between is the middle name -- identical to splitName() in
-- packages/shared/lib/personName.ts, so the apps and the database agree about
-- what an existing name means.
--
-- A single-word full_name becomes first_name only, with last_name left NULL
-- rather than duplicated: one word is a given name far more often than a
-- surname, and a NULL is honest about not knowing.
WITH parts AS (
  SELECT id,
         regexp_split_to_array(btrim(full_name), '\s+') AS w
  FROM public.users
  WHERE full_name IS NOT NULL
    AND btrim(full_name) <> ''
    AND first_name IS NULL
    AND last_name  IS NULL
)
UPDATE public.users u
SET first_name  = p.w[1],
    last_name   = CASE WHEN array_length(p.w, 1) > 1 THEN p.w[array_length(p.w, 1)] END,
    middle_name = CASE WHEN array_length(p.w, 1) > 2
                       THEN array_to_string(p.w[2:array_length(p.w, 1) - 1], ' ') END
FROM parts p
WHERE u.id = p.id;

-- Surname lookup is the point of the exercise.
CREATE INDEX IF NOT EXISTS users_last_name_idx ON public.users (lower(last_name))
  WHERE last_name IS NOT NULL;
