-- Return each doctor's photo from the hospital staff roster.
--
-- Doctors upload a picture from their own app (pickAndUploadDoctorPhoto writes
-- both users.avatar_url and doctors.avatar_url, the latter precisely so people
-- who cannot read that doctor's users row can still see the face). The staff
-- roster already returns avatar_url for admin/front-desk staff but never did
-- for doctors, so the hospital app drew initials for them and the uploaded
-- photo went unused.
--
-- Additive only: one extra key in the `doctors` objects. No signature change,
-- no new permission, and existing callers that ignore the key are unaffected.
-- Everything else below is byte-identical to 20260914000001.

CREATE OR REPLACE FUNCTION public.get_hospital_staff_roster(p_hospital_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_user_id uuid;
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required'
      USING ERRCODE = '42501';
  END IF;

  SELECT id INTO v_user_id FROM users WHERE auth_id = auth.uid();

  IF NOT EXISTS (
    SELECT 1 FROM hospital_admins ha
    WHERE ha.hospital_id = p_hospital_id AND ha.user_id = v_user_id
    UNION
    SELECT 1 FROM clinic_admins ca
    WHERE ca.hospital_id = p_hospital_id AND ca.user_id = v_user_id AND ca.is_active = true
  ) THEN
    RAISE EXCEPTION 'Not authorised to view this hospital''s staff'
      USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'staff', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', x.id, 'full_name', x.full_name, 'email', x.email,
        'role', x.role, 'clinic_name', x.clinic_name, 'avatar_url', x.avatar_url
      )), '[]'::jsonb)
      FROM (
        SELECT u.id, u.full_name, u.email, ha.role, NULL::text AS clinic_name, u.avatar_url
        FROM hospital_admins ha
        JOIN users u ON u.id = ha.user_id
        WHERE ha.hospital_id = p_hospital_id
        UNION ALL
        SELECT u.id, u.full_name, u.email, ca.role, hc.name AS clinic_name, u.avatar_url
        FROM clinic_admins ca
        JOIN users u ON u.id = ca.user_id
        LEFT JOIN hospital_clinics hc ON hc.id = ca.clinic_id
        WHERE ca.hospital_id = p_hospital_id AND ca.is_active = true
      ) x
    ),
    'doctors', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', d.id, 'full_name', d.full_name, 'title', d.title,
        'specialty_name', sp.name,
        'clinic_id', d.clinic_id,
        'is_active', d.is_active,
        -- The one addition. doctors.avatar_url first, because that is the copy
        -- written specifically to be readable by people outside the doctor's
        -- own account; users.avatar_url is the fallback for a doctor whose
        -- photo predates that column being mirrored.
        'avatar_url', COALESCE(d.avatar_url, u.avatar_url),
        'availability_status', COALESCE(d.availability_status, 'off_duty'),
        'display_status', CASE
          WHEN NOT d.is_active THEN 'inactive'
          WHEN d.hospital_id IS DISTINCT FROM COALESCE(
            u.active_hospital_id,
            (SELECT d2.hospital_id FROM doctors d2
               WHERE d2.user_id = d.user_id AND d2.is_active = true
               ORDER BY d2.created_at ASC LIMIT 1)
          ) THEN 'inactive'
          ELSE COALESCE(d.availability_status, 'off_duty')
        END,
        'email', u.email
      ) ORDER BY d.full_name), '[]'::jsonb)
      FROM doctors d
      LEFT JOIN specialties sp ON sp.id = d.specialty_id
      LEFT JOIN users u ON u.id = d.user_id
      WHERE d.hospital_id = p_hospital_id
    )
  ) INTO v_result;

  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_hospital_staff_roster(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_hospital_staff_roster(uuid) TO authenticated;

-- Verification (read-only; run after applying, as a hospital admin)
--   select jsonb_path_query_array(
--            get_hospital_staff_roster('<hospital-uuid>'), '$.doctors[*].avatar_url');
