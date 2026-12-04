-- Close out approvals nobody ever decided.
--
-- A booking that needs approval carries approval_status = 'pending_approval'
-- until a human approves or rejects it. Nothing ever closed that out when the
-- booking died some other way: process_missed_appointments() moves `status` to
-- 'no_show', a patient cancelling moves it to 'cancelled', and in both cases
-- approval_status stayed 'pending_approval' for ever.
--
-- The consequence was not cosmetic. The hospital's "To approve" figure counts
-- that column alone, so it kept reporting work that could not be done -- 10
-- bookings on this database, the oldest from August, every one of them already
-- cancelled or missed. Staff who tried to act on them were told the booking was
-- no longer awaiting approval, and the figure did not move, so the same dead
-- rows were offered again the next day.
--
-- 'expired' is the terminal value for this: nobody decided, and the date has
-- gone. It is deliberately not 'rejected', which is a decision a hospital made
-- and a patient was told about.

-- ── 1. A booking that closes takes its undecided approval with it ───────────
--
-- As a trigger rather than a change to each writer: the status can reach a
-- terminal value from the nightly sweep, the patient's own cancellation, the
-- front desk, or the API, and every one of those paths has to close the
-- approval or the figure drifts again.

create or replace function public.expire_approval_on_close()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if new.approval_status = 'pending_approval'
     and new.status in ('cancelled', 'no_show', 'completed')
  then
    new.approval_status := 'expired';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_expire_approval_on_close on public.appointments;
create trigger trg_expire_approval_on_close
  before update of status on public.appointments
  for each row
  execute function public.expire_approval_on_close();

-- ── 2. A date that has passed with nobody deciding closes it too ────────────
--
-- The trigger covers a booking that reaches a terminal status. This covers the
-- one that does not: still 'pending' on a date that has gone. Strictly before
-- today, so a booking for today stays actionable all day.

create or replace function public.expire_stale_approvals()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_count integer;
begin
  update appointments
     set approval_status = 'expired',
         updated_at = now()
   where approval_status = 'pending_approval'
     and (status in ('cancelled', 'no_show', 'completed')
          or appointment_date < current_date);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Cron is the only caller. Nothing in any client should be able to mass-close
-- approvals, so no role is granted execute on it.
revoke all on function public.expire_stale_approvals() from public, anon, authenticated;

-- 03:05, just behind process_missed_appointments() at 03:00, so the bookings it
-- has just marked missed are closed out in the same pass rather than a day later.
select cron.schedule(
  'expire-stale-approvals',
  '5 3 * * *',
  $$select public.expire_stale_approvals();$$
);

-- ── 3. The rows already stuck ───────────────────────────────────────────────
select public.expire_stale_approvals() as rows_expired;

-- ── Verification ────────────────────────────────────────────────────────────
-- Expect: pending_approval left only on bookings that are live AND dated today
-- or later; everything else moved to 'expired'.
--
--   select approval_status, count(*) from appointments group by 1 order by 2 desc;
--
--   select count(*) as should_be_zero
--     from appointments
--    where approval_status = 'pending_approval'
--      and (status in ('cancelled','no_show','completed')
--           or appointment_date < current_date);
