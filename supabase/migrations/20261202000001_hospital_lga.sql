-- ── Local Government Area on hospitals ─────────────────────────────────────
--
-- Nigerians give a location as state and LGA. "Lagos" narrows nothing -- it is
-- twenty million people and twenty LGAs -- and a patient looking for a hospital
-- they can actually reach is asking "which one is in Surulere", not "which one
-- is in Lagos".
--
-- `hospitals` has `city` and `state` and no LGA, so the search filters built
-- today offer state and city. City is a near-miss rather than a substitute:
-- many Lagos entries name an LGA in the city field already ("Ikeja",
-- "Surulere"), while others name a neighbourhood that is not an LGA at all
-- ("Lekki", "Yaba"), so the column cannot be read as an LGA and must not be
-- relabelled as one.
--
-- Nullable, with no default and no backfill, because an LGA cannot be derived
-- from what is on the row:
--
--   * City is unreliable, as above -- "Lekki" spans Eti-Osa, and guessing would
--     file hospitals under the wrong authority.
--   * Coordinates would need an LGA boundary set this project does not have,
--     and `latitude`/`longitude` are themselves null on some rows.
--
-- So it is populated by the hospitals themselves, through the hospital app's
-- settings screen, or by an operator working from a list. Until a row has one,
-- it is absent from LGA filtering rather than mis-filed -- which is why
-- /api/public/areas derives its options from the data and returns an empty
-- `lgas` array while nothing has been filled in: a filter offering an LGA with
-- nothing in it is worse than no filter.
--
-- CHECK rather than a lookup table against all 774 LGAs: a table would need to
-- be seeded and kept current against boundary changes, and its only job would
-- be rejecting typos. A length bound plus the app's own picker is proportionate
-- for something a hospital sets once.

ALTER TABLE hospitals
  ADD COLUMN IF NOT EXISTS lga text;

ALTER TABLE hospitals
  DROP CONSTRAINT IF EXISTS hospitals_lga_length;
ALTER TABLE hospitals
  ADD CONSTRAINT hospitals_lga_length
  CHECK (lga IS NULL OR char_length(btrim(lga)) BETWEEN 2 AND 80);

COMMENT ON COLUMN hospitals.lga IS
  'Local Government Area. Set by the hospital; never derived from city or coordinates. Null means not stated, and such a row is excluded from LGA filtering rather than guessed at.';

-- Case-insensitive, because this is free text like `city` and `state` and the
-- same LGA will arrive spelled several ways. Partial: a null LGA is never
-- searched for.
CREATE INDEX IF NOT EXISTS hospitals_lga_lower
  ON hospitals (lower(btrim(lga)))
  WHERE lga IS NOT NULL;

-- `city` and `state` are filtered the same way and had no index at all, so the
-- area filters would have table-scanned every hospital on every keystroke.
CREATE INDEX IF NOT EXISTS hospitals_state_lower
  ON hospitals (lower(btrim(state)));
CREATE INDEX IF NOT EXISTS hospitals_city_lower
  ON hospitals (lower(btrim(city)));
