# Repair campaign — status

**Last updated:** 2026-12-10 WAT · **Overall:** in progress · **Current batch:** 2 (critical security + safety) — code done, awaiting approval to apply migrations and deploy.

## RESUME HERE

**2026-12-10 - "new row violates row-level security policy for care_plan_task_logs".**
Reported from the patient app's floating care-plan prompt. Diagnosed, fixed, and
**`20261210000001` IS APPLIED to production** with explicit approval.

### The database is UTC and every user is WAT

`keepOccurrence` sends `done_on` as the DEVICE's local date, which is right -- that is the
day the dose belongs to. Both INSERT policies on `care_plan_task_logs` checked it with
`done_on BETWEEN current_date - 1 AND current_date`, a **UTC** window. Nigeria is UTC+1, so
between 00:00 and 01:00 WAT the phone has rolled over to the new day and the database has
not: the app sends tomorrow's date by the server's reckoning, and RLS refuses the row.

Measured on production at the moment it was reported, 2026-12-09 23:12 UTC:

| | |
|---|---|
| `done_on` the phone sent | `2026-12-10` |
| `current_date` (UTC) | `2026-12-09` |
| `(now() at time zone 'Africa/Lagos')::date` | `2026-12-10` |
| passes the old policy | **false** |
| passes the new policy | **true** |

One hour in twenty-four, every day, and the worst hour to lose -- somebody ticking a bedtime
dose just after midnight is exactly who the feature is for. It is invisible to any daytime
testing, which is why it shipped. The caregiver tick policy had the identical bug.

### The fix

`public.queue_today()` returns `(now() AT TIME ZONE 'Africa/Lagos')::date`. STABLE, and
**not** SECURITY DEFINER: it reads the clock and touches no table, so there is no privilege
to borrow. EXECUTE revoked from `PUBLIC`/`anon`, granted to `authenticated` and
`service_role`. Both INSERT policies recreated against it.

Nothing was widened. The window is still exactly "today or yesterday" -- counted where the
patient lives. The two DELETE policies keep `current_date` on purpose: they are lower bounds
only, and a device date runs at most a day *ahead* of UTC, never behind, so a lower bound is
satisfied more easily rather than less. Same reasoning leaves `patient_readings`'
`taken_on >= current_date - 7` and its `<= current_date + 1` check alone, the latter already
carrying a day of slack.

**Use `queue_today()` anywhere a date sent by a device is compared against "today".**

### How it was applied, and verified

`scripts/apply-one-migration.sh 20261210000001 --apply`, dry run first. It asks the database
which migrations are pending and held `20261122000001` and `20261202000001` back -- both are
still pending and were not sent.

Before applying, the live policy expressions were dumped from `pg_policy` and matched their
migration files exactly, so recreating them reverted no drift. After:

- both INSERT policies contain `queue_today` and neither contains `CURRENT_DATE`
- `queue_today` grants are `postgres=X | authenticated=X | service_role=X`

The `--read-only` verify role (`supabase_read_only_user`) cannot call `queue_today()`, which
is expected and harmless -- it is not an app role. The end-to-end confirmation is the patient
tapping Done; the chain above is catalog fact plus the arithmetic, not a live insert.

### Still pending, untouched

`20261122000001` (booking window + fee stamp, needs `--include-all`) and `20261202000001`
(hospital LGA). Both were explicitly held back.

## Earlier

**2026-12-09 - consultation and care-plan UX, seven requested changes.** Feature work.
Nothing committed. No migrations; nothing here needs the database changed.

All four apps typecheck. `packages/shared` jest: **227 passed, 19 suites** (was 193/17 --
two new suites, 34 new tests). Both the doctor and patient apps were bundled from the
running dev servers (HTTP 200, 9.4 MB / 10.0 MB) to prove every new module compiles.
**Not** verified on a device or in a browser: there is no browser driver on this machine,
so nothing below has been looked at, only typechecked, tested and bundled.

### 1. The consultation screen opens in two stages

`PatientConsultScreen` showed the clinical note fields before anyone had started the
consultation. Findings, the diagnosis and the plan now appear only once it is under way
(`showClinical`); before that the screen is the patient as they arrived -- who they are,
why they came, vitals -- with a notice saying what opens when.

Virtual visits are exempt, and not arbitrarily: `canStart` excludes them because the call
screen is where a virtual consultation begins, so gating on `in_progress` would have locked
a video consultation's notes behind a button that is not on the screen.

### 2. Findings are no longer the same box as the plan

The field labelled "Findings and plan" asked for both, which is how a treatment plan ended
up as prose inside a note nothing downstream can read -- a pharmacy cannot dispense from a
paragraph, a laboratory cannot attach a result to one, a patient cannot tick it off. It is
now "Examination findings" and holds history and examination only. The plan is rows, on its
own screen: medications, investigations, care-plan activities.

### 3. Keyboard: one fix, 19 form screens, all four apps

`Body` (components/q/kit.tsx) now grows its scroll content by the keyboard's height on
Android, and defaults `keyboardShouldPersistTaps="handled"`.

Why the padding and not KeyboardAvoidingView: Android has been edge-to-edge since SDK 54,
so `adjustResize` in the manifest no longer shrinks the window. The app keeps its full
height and the keyboard is drawn over the bottom of it, which made anything within a
keyboard's height of the bottom not merely hidden but **impossible to scroll to** -- the
content ended where the keyboard began. Android-only deliberately: the screens that need it
already wrap `Body` in a KeyboardAvoidingView with `behavior="padding"` on iOS and
`undefined` on Android, so iOS would otherwise pay for the keyboard twice.

Every screen in the repo with a `TextInput` in a scroll view uses `Body` (checked: zero use
a bare `ScrollView`), so this covers all of them. Sheets were fixed the same way on
2026-12-07.

### 4. Care-plan duration is a number and a unit

Chips reading "2 weeks / 4 weeks / 8 weeks / 12 weeks / Ongoing" are now a number box plus
a dropdown of days / weeks / months / Ongoing (`InlineSelect`, new in the kit).

The arithmetic is in **`packages/shared/lib/carePlanDraft.ts`**, not beside the fields that
render it, because the component file imports ThemeContext which imports AsyncStorage, which
is a null native module under jest -- logic living next to the fields is logic that cannot
be tested. Months are calendar months: 3 months from 15 March is 15 June, and 1 month from
31 March is 30 April, clamped rather than rolled into May. 21 tests.

`CarePlanFields.tsx` re-exports it all, and asserts with `satisfies`-style conditional types
that `TaskDraft extends Schedule` and `DraftTaskPayload extends NewCarePlanTask`, so drift
between the local shapes and the two real contracts is a compile error rather than a payload
the server silently drops.

### 5. The plan is one destination, and physical visits reach it

`ConsultationPlanScreen` was effectively virtual-only in practice: the video call screen
`replace`s into it when a call ends, while a physical visit reached it through a small
secondary "Plan" button in the bottom bar or a row that only appeared once the consultation
was already completed. It now has a labelled "The plan" row in the body of the consultation,
and the bottom-bar button is gone -- two routes to one screen, one above the other, read as
two destinations.

The care plan is a **section inside it** rather than a separate screen. A consultation ends
in one decision and splitting it across two destinations meant the care plan was the half
that got skipped. `CarePlanComposeScreen` still exists and is still reachable from the
appointment list; both render the same `CarePlanFields`, so a change lands in both or
neither. One "Send to patient" saves the written fields and creates the care plan; if the
care plan fails after the notes have saved, the alert says exactly that, because "could not
save" there would read as though the whole plan was lost.

### 6. Dropdowns that fill the fields in

`packages/shared/lib/clinicalCatalog.ts`: 36 diagnoses with ICD-10 codes, 44 medications,
46 investigations grouped into six, 29 care-plan activities grouped into six. Hidden
`search` words carry brand and old names, so "septrin", "augmentin", "apollo", "waist pain"
and "rvs" all find the right row; every term must match, in any order, so "amox 625" and
"625 amox" both work.

`PickSheet` is a bottom sheet, not a native picker, for two reasons: a native picker on
Android shows one line at a time, useless for scanning forty for a half-remembered name;
and a picker returns a value where this returns a whole row -- one tap on a drug fills the
name, dose, frequency and duration at once.

**The drug sheet carries a caution, and this needs a clinician's sign-off before it is
used on real patients.** The regimens are the ordinary published adult ones, which is
exactly what makes them safe to show a prescriber and unsafe to apply without one reading
them: nothing in the app knows the patient's weight, kidney function, pregnancy status or
allergies. The sheet says so above the list. Every field a pick fills stays editable.

### 7. Care plans group and fold (patient app)

`CarePlansScreen` printed one heading per plan, so two hospital plans meant "From your
hospital" twice, reading as two sections rather than two plans from one place. Now one
heading per source, and each plan folds (`Collapse`, new in the kit). One open at a time,
the first open by default, and the open one survives a pull-to-refresh. A closed plan keeps
`3/5 today` in its heading, so folding never hides whether anything is outstanding.

### Also fixed, not asked for

`PlanField` in `ConsultationPlanScreen` was declared inside the component, so it was a new
component type on every render: React threw the `TextInput` away and mounted a replacement
after each keystroke, and the field lost focus and shut the keyboard one character at a
time. Hoisted to module scope. Nothing about it needed the closure.

### Carried over, unchanged by this batch

`care_plan_tasks.measure` would let "Check blood pressure" collect a reading instead of
offering a tick box, and the catalogue already records which activity collects which
measure. It is **not sent**: the column exists only in the unapplied `20261122000001`, and
`/api/care-plans` whitelists task fields, so it would be dropped server-side without a word.
A test asserts the omission so nobody "fixes" it into a silent no-op. Finishing it needs
that migration plus a route change.

## Earlier

**2026-12-01 - booking for a patient from the staff side, and more than one live booking
per hospital.** Feature work, not repair. Nothing committed. Two things were asked for,
and the first turned out to be a database rule rather than a screen.

### A patient may hold more than one live booking

Nothing in the app limited this. `check_duplicate_active_booking()`, from
`20260801000001`, allowed exactly ONE live non-emergency booking per patient per hospital
(per clinic at a `clinic_model = 'multi'` hospital) on **any date**. The patient's own
Appointments screen was already built for many -- grouped Today / This week / Later with a
count on the tab -- so there was nothing to change there; the rule was the whole problem.

`supabase/migrations/20261201000001_multiple_active_bookings.sql` adds
`appointment_date` to the conflict scope and changes nothing else. Same-date duplicates are
still refused, which is what the rule was actually protecting against -- a double-tap, a
retry after a dropped confirm, one patient holding two slots in a day. Different dates now
go through.

It was blocking three things, one of them a live bug:

- A course of treatment. "Come back in three weeks" could not be booked while this week's
  visit was still open.
- **The doctor's own follow-up button.** `POST /api/appointments/[id]/follow-up` inserts
  the next visit while the source appointment is still `in_progress`, so the trigger
  rejected the insert and the doctor got a raw Postgres exception at the end of a consult.
  This has been shipped and broken.
- A front desk booking a second department, at any hospital not marked `multi`.

The migration also adds the `SET search_path = public` the original lacked.

On the patient's home screen, `countUpcomingAppointments()` (new, head-only count, same
date and status window as `getNextAppointment` so the two cannot disagree) drives a
"2 more visits booked" link under the next-visit card. Without it a patient booked a
three-visit course would see the soonest and have no way to know the rest existed.

### 2026-12-04 (later) - 20261129000001 IS APPLIED

**Applied to production**, with the user's explicit approval, after they ran
`npx supabase login` and put the DB password in `.claude/settings.local.json`
(gitignored, untracked). Verified: all 7 tables exist, plus
`care_plan_tasks.measure`, `care_plan_task_logs.reading_id`,
`appointments.attendance_intent` and `attendance_intent_at`.

So these now work live, with no further code change -- the capability probes from
2026-12-03 simply start returning true: vitals tracking with its alarms, the care-plan
screen (which was blank), ticking tasks off (which silently failed), the two-day
appointment reminder, and caregiver mode.

**Still pending, deliberately: `20261122000001`, `20261201000001`, `20261202000001`.**

**A near miss worth recording.** `migration list --remote` showed FOUR pending migrations,
not three: `20261122000001` had been forgotten in these notes. It is older than the
approved one, and `apply-one-migration.sh` held back only migrations NEWER than its
target -- so it would have applied `20261122000001` silently alongside. That migration
backfills `end_time` on ~102 existing appointment rows, inserts an `app_config` row, and
replaces two triggers and three RLS policies. Exactly what the approval existed to catch.
Caught by listing before pushing; the user then chose to apply only the approved one.
`20261129000001` does not depend on it (it only reads `appointments.end_time`, a column
`20261121000003` already added), so applying one without the other is sound.

**Both general scripts rewritten, and the heuristic removed rather than patched.** They now
ask the database which migrations are pending and hold back every pending one that is not
the target. Migration ORDER is not migration STATE, which is the assumption that failed.
Also: dry run is now the default (`--apply` / `-Apply` to write), a target that is not
pending is refused with a reason, and a leftover `.migrations-held` directory aborts the
run rather than compounding a half-finished one. Tested against the exact failing case --
targeting `20261201000001` with the older `20261122000001` pending now holds that back and
pushes one file.

The PowerShell version also had a real bug: `$ErrorActionPreference = 'Stop'` plus the
CLI writing its "Target: project ..." banner to **stderr** made a successful command fatal,
which is the Windows PowerShell 5.1 native-stderr trap. Native calls are now wrapped so
only genuine cmdlet failures abort.

**Two CLI details worth keeping.** `db push` defaults to the LOCAL Docker stack -- without
`--remote` it silently targets the wrong database (or none). And it refuses to mutate a
hosted project from an agent run without `--yes`
(`HostedMutationConsentRequiredError`); a read-only `db query` wants `--read-only` for the
same reason.

**Types: checked, not regenerated.** `database.ts` carried hand-written blocks for the
seven tables, written before the migration was applied, with a note saying to regenerate
and compare rather than overwrite. Done: generated from the live schema and compared column
by column. **All seven identical** -- every column name and type -- all four added columns
present, and no drift anywhere else (85 tables both sides). So the files were left alone;
regenerating would have been a formatting-only diff of about 12,800 lines. Only the now-
false comment was replaced, in both copies.

### 2026-12-04 - vitals tracking, and the migration finally has approval

**The predicted failure arrived.** Recording a vital showed the patient
`Could not find the table 'public.patient_readings' in the schema cache` -- a sentence
about our deployment, shown to somebody holding a blood-pressure cuff. Translated now in
`saveReading`, at the one place every caller passes through rather than in each screen's
catch: *"Recording vitals is not switched on yet. Your reading was not saved -- write it
down and your clinic can enter it."* Detected on PostgREST's `PGRST205` / `42P01` **and**
on the message text, because the code is the reliable half and the text is the readable
half, and PostgREST versions have moved between them.

**Approval given for `20261129000001` -- and I could not run it.** The project is linked
(`qzodmkgyzguzzyovjpfx`) and the CLI is present, but there is no `SUPABASE_ACCESS_TOKEN`
in this environment and reading the repo's env files is refused by a permission guard. So
it stays unapplied, now with the user's consent rather than for want of it.

`scripts/apply-one-migration.sh` exists for when they run it. Plain `supabase db push`
applies EVERY pending migration, which here would also apply `20261201000001` and
`20261202000001` -- neither of which was approved. The script holds back only migrations
**newer** than the target (anything older is either applied already or a real
prerequisite, and hiding it would break the push), and restores them from a `trap` that
fires on success, failure and Ctrl-C alike, so an interrupted run cannot leave the repo
missing files.

**Vitals tracking, as its own thing.** New `My vitals` screen
(`apps/client/screens/TrackVitalsScreen.tsx`), reached from its own row above the plans on
Care plans. Pick a vital, pick how often, then one tap to enter a value; entering shows
**Taken: Today at 2:30 pm**, editable to any past date and time.

Its own door, above the plans, because tracking your own blood pressure is something a
patient decides to do and often has no prescribed plan at all -- so a patient without a
plan had nowhere to put a reading, and a patient with one had to know that "task" and
"vital" were the same idea.

**A tracked vital is a care-plan task with a `measure`,** in the hidden own-goals plan
(`packages/shared/lib/vitals.ts`). Not a shortcut: a tracked vital IS a recurring task that
asks for a number, so the cadence rules, reminder times, alarm scheduling, adherence maths
and RLS all come from the existing implementation. A `tracked_vitals` table would have been
a second copy of all of that, drifting from the first. The patient sees none of it.

**The alarm now says what to do with the result.** `ReminderSlot` carries an optional
`measure`, and `syncCarePlanReminders` branches on it: *"Time to check your blood
pressure"* / *"Tap to enter the reading once you have it."* instead of the generic "Care
plan" + task title. Same high-importance channel, which already wakes the screen and
sounds. A reminder to take a tablet only has to name the tablet; a reminder to measure
something has to say what to do with the number, or it ends up on a scrap of paper.

`addOwnGoal` gained `measure`, written **only** when the column exists -- naming it
unconditionally would have stopped a patient adding ANY goal, not just a vital.

**Until the migration is applied** the screen shows one amber notice and withholds the
"Track something" button, rather than letting every save fail.

### 2026-12-03 - the care plan screen was blank, and the cause was wider than it looked

**Reported:** care plans set for a patient do not appear. The home screen shows one
("hydrotherapy"); opening Care plans shows nothing.

**Cause: code shipped against a migration that was never applied.**
`CarePlansScreen` selects `care_plan_tasks.measure`, a column from
`20261129000001`. PostgREST rejects the WHOLE select when one embedded column is unknown,
and the screen's `if (error) { setPlans([]) }` branch turned that into an empty list. Every
plan the patient had went invisible.

The home screen still showing one is what identified it, not what contradicted it:
`carePlanSummary.ts` queries the same table with the same `status = 'active'` filter and
simply does not ask for `measure`. Its filters are in fact *stricter* (it also bounds
`starts_on` and `ends_on`), so anything it returns the list query's filters would return
too. **The only difference between the query that works and the query that does not is that
one column.**

**Two more failures from the same cause, not yet reported because they were unreachable:**

- **Every tick failed.** `keepOccurrence` writes `reading_id`, also from that migration, so
  marking anything done was broken too -- invisible behind a blank screen.
- **The appointment reminder never appeared.** `appointmentPrompts` selects
  `attendance_intent`, same migration. The two-day "are you coming?" work from
  2026-12-02 was inert in production the moment it shipped.

That last one sits oddly against the user saying they saw a coming/not-coming option, so
either they saw it elsewhere (appointment detail, or the staff side) or the column does
exist. **Not resolvable from here** -- there is no way to query production from this
machine.

**The fix is correct either way: capability probes.** `lib/carePlanColumns.ts` probes
`measure`, `patient_readings` and `attendance_intent` once per session and caches the
result; the queries adapt. Column present -> selects it exactly as before. Column absent ->
degrades instead of blanking. Nothing here changes when the migration lands; the probes
just start returning true. A network failure during a probe is treated as "absent", because
the narrow shape always works and a cached false positive would blank the screen for the
rest of the session.

Also: "No plan yet" and "could not load your plans" are now different screens. A patient
whose doctor set a plan last week, told they have none, concludes the doctor never did it.

**Recording, asked for in the same message.** Tapping a plan now offers **Record something**
at the top of the card -- a plan is read once and acted on daily, so the daily action should
not be buried among its task rows. Pick a task, then confirm or change **when**.

`packages/shared/components/care/RecordTaskSheet.tsx` is new. The existing
`RecordAndTickSheet` (per task, per slot, opened from a task row) stays and is a different
door; both now go through the same `keepOccurrence`, and both got the date and time.

The time defaults to now and is editable, date included. This is the part worth keeping:
somebody ticking off this morning's dose at bedtime, or entering a blood pressure they
wrote on paper yesterday, is recording something true about a **different moment**, and
stamping it `now` turns the adherence chart into a record of when they opened the app.
`care_plan_task_logs` has had `done_on` and `done_at` since `20261013000006` -- no schema
change was needed, the code simply never set them. `keepOccurrence` now takes `doneOn` /
`doneAt` and passes `takenAt` through to the reading.

The calendar offers no future date: a tick is a claim about something that has happened.
Back-dating onto a day already recorded hits the `(task_id, done_on, slot)` unique index,
which previously returned silently as a double-tap -- it now says "that one is already
recorded for that day", because a deliberate back-date and a double tap deserve different
answers.

**The number half still needs the migration.** Readings write to `patient_readings`; until
it exists the sheet says so and records that the task was done rather than taking a
measurement and losing it.

**This changes the standing of `20261129000001`.** It is not a feature waiting to ship --
unapplied, it was actively breaking the care plan screen, every tick, and the appointment
reminder. The probes stop the breakage; the features stay dormant until it is applied.

### 2026-12-02 (later still) - real filters on both searches

"Find a doctor" offered three chips (all / sees patients online / does home visits) and
"Find care" offered four single-choice ones. A chip row cannot carry specialty, state, LGA,
city and distance, and a single-choice row could not even express "open now AND accepts
HMO". Both now open one shared sheet,
`packages/shared/components/search/SearchFilterSheet.tsx`; the row that remains shows what
IS applied, which is what the space is worth.

| Filter | Doctors | Hospitals |
|---|---|---|
| Specialty | yes | no -- it is a property of the doctors inside, and "Browse by specialty" already exists above the list |
| Where: state -> city, and LGA | yes | yes |
| Distance: 2 / 5 / 10 / 25 km | yes | yes |
| Sees patients online · Does home visits | yes | no |
| Open now · Virtual care · Accepts HMO · Emergency slots | no | yes |

One sheet rather than two because the two searches ask mostly the same questions, and a
patient who learns it on one should not meet a different one on the other. The filter
button carries a count; toggles are now multi-select, so every selected one must hold.

**Every option returns results.** New `GET /api/public/areas` derives states and cities from
the hospitals actually registered, not from a list of Nigeria's 36 states and 774 LGAs. A
patient who picks Zamfara and gets an empty list learns nothing about whether Queue covers
Zamfara or whether the app is broken; each option carries its count. `city`/`state` are
free text filled in per hospital, so options are grouped on a trimmed lower-cased key and
labelled with the **commonest** spelling rather than the first seen.

**Distance is only offered when it can be honoured.** Without location the row explains
itself and offers to ask, instead of appearing as a filter that silently does nothing. A
doctor has no position of their own -- theirs is wherever they practise -- so the doctor
search payload now carries each hospital's `city`, `state`, `latitude`, `longitude`, and a
doctor's distance is the nearest of them. Anything with no coordinates is **excluded** from
a distance filter rather than assumed near, and the list is only re-sorted by distance when
distance was actually asked for; otherwise it keeps alphabetical order, which is what
somebody scanning for a name expects.

**The sheet collects and the footer applies**, so one answer is not four network
round-trips, and "Clear all" is one tap.

Server-side: `state` and `city` on `/api/public/doctors/search`, matching if **any** of the
doctor's hospitals is there -- a doctor practising in Lagos and Ogun appears under either,
not neither. LGA and distance are settled client-side, where the coords already are.

`DisplayHospital` gained `state`; it had `city` only, which cannot narrow Nigeria.

**LGA is the one thing asked for that is not visible yet, and I did not fake it.**
`hospitals` has `city` and `state` and no LGA. City is a near-miss rather than a
substitute: many Lagos rows already name an LGA ("Ikeja", "Surulere") while others name a
neighbourhood that is not one ("Lekki" spans Eti-Osa), so the column must not be
relabelled. `20261202000001_hospital_lga.sql` is written and **not applied** -- nullable,
no backfill, because an LGA cannot be derived (city is unreliable, and coordinates would
need an LGA boundary set this project does not have). It also adds the `state`/`city`
indexes that never existed, without which the area filters table-scan every hospital. The
LGA row renders only when the endpoint returns any, so today it is absent rather than
empty, and no client change is needed when the column arrives. It then needs hospitals to
fill it in -- the hospital app's settings screen, or an operator with a list.

### 2026-12-02 (later) - reminders, virtual-care naming, home visits, a booking cap

Four asks. Two of them turned out to be things already built that nobody could find, which
is worth saying plainly rather than reporting as new features.

**The two-day reminder already existed; answering it once silenced it forever.** The
floating prompt, its two-day window, and coming / move it / can't come were all there.
`appointmentPrompts` filtered out any appointment with an `attendance_intent` -- so the
"are you coming?" a patient answers at the moment a hospital books them, possibly three
weeks out, was the only time they were ever asked. What they expected then is not what they
know two days before.

What silences the prompt now is an answer given INSIDE the window, not any answer ever.
There is no timestamp on `appointments.attendance_intent`, so the latest
`appointment_responses.created_at` per appointment is compared against the window start --
one query for the whole list, since this runs on every home-screen load. The window start
is computed from the appointment's own date rather than from today, so one answer holds for
the whole run-up instead of expiring the next day. An appointment with an intent but no
response row (an answer predating that table, or written by a staff screen that only set
the column) is treated as an old answer and asked again, which is the point of the pass.

Two deliberate exceptions:

- **`not_attending` is taken at their word, whenever they said it.** "Are you still not
  coming?" is not a question, and a patient who changes their mind cancels or rebooks
  rather than being nagged into it.
- **A repeat ask says what they said last time** -- "You said you were coming. Still able
  to make it?" Asking as though for the first time would read as the app having lost their
  answer, which is a worse impression than not asking.

**"Audio visit" is gone as a booking choice.** It was never a different appointment: same
booking, same fee, same `type = 'virtual'` row, only a camera left off -- a decision made
in the call, not at booking time. Offering it as a third option asked the patient to commit
to something they cannot know yet ("will the line hold?") and split one consultation into
two names. Now **Video consultation** (carrying "turn your camera off during the call if
the line is poor" in its own description, where that decision belongs) and **Chat
consult**.

**Home visits were already fully built and had no door on this screen.** The doctor search
has a `home_visit` filter, `DirectBookingScreen` takes an address and the doctor's own
`homeVisitFee`, and `createDirectAppointment` takes `type: 'home_visit'`. The user went
looking on Virtual care and reasonably so -- that screen answers "I cannot get to a
hospital", and a doctor coming to you is the other answer to that. It is now a third mode
routing to the filter that already exists. No new booking machinery, and the screen's
heading changed from "See a doctor from home" to "See a doctor without travelling", which
is what it now covers.

**New: `apps/client/screens/VirtualCareGuidelinesScreen.tsx`,** linked directly under the
modes -- above the fee line and above the booking button, because a patient who meets the
limit halfway through a consultation they have already paid for reads the doctor's refusal
as the doctor being difficult. Read beforehand, the same refusal is what they were told to
expect.

Two halves on purpose. **What it cannot do**: nobody can examine you, not for an emergency
(first, and in red, as the only item where reading the rest too slowly is the harm),
controlled medicines, tests and scans still happen in person, the line can fail. **What the
doctor owes you**: identify themselves, keep it private and unrecorded, tell you when a
call is not enough, put it in writing, and how to complain. "Limitations" alone reads as
the platform covering itself; the second half is what makes the first half fair.

**Deliberately left out, and flagged in the file**: any claim about MDCN telemedicine
rules, NDPR wording, or a data-retention period. Those cannot be stated accurately from
here, and a placeholder that looks authoritative on a medical screen is worse than a gap.
They want a clinician and somebody legal.

**The booking cap: `20261201000001` rewritten, not stacked.** The file was unapplied, so
amending it is cleaner than a second migration correcting the first. The one-per-hospital
rule was conflating two problems; it is now two guards.

- **Duplicate** -- same patient, same hospital, same clinic, same date. Multiple clinics,
  multiple hospitals and different dates all go through, which is what was asked for.
  `IS NOT DISTINCT FROM` on `hospital_id` and `clinic_id`, because plain `=` is NULL on a
  clinic-less or hospital-less row and two such bookings would never have matched each
  other -- the original had this bug for hospital-less direct bookings.
- **Volume** -- at most 5 live non-emergency bookings per patient across every hospital.
  Counted on `appointment_date >= CURRENT_DATE` only, so a row that has simply gone by
  awaiting the `process_missed_appointments` sweep cannot consume the allowance of somebody
  booking today. A partial index on `(patient_id, appointment_date)` covers the count.

Emergencies are exempt from both -- a patient in crisis is not turned away for having a
full diary -- and keep the three-minute resubmit guard from `20260923000001`. Unregistered
walk-ins are exempt from both.

**Note that the cap is not live until the migration is applied,** and neither is the
relaxation: today's database still enforces one booking per hospital.

### 2026-12-02 - phone lookup, real pickers, and a compulsory reason

Four changes to the book-for-a-patient screen, all asked for after using it.

**Search takes a phone number as well as a Patient ID.** One box, three identifiers
(`patient_code`, `patient_number`, `phone`), classified by shape rather than by asking the
desk which kind they are holding: six or more characters of digits, spaces, dashes,
brackets or a leading `+` is a phone number and is never then retried as a code, since a
run of digits could otherwise collide with somebody's record number. Each is tried in the
forms people actually write -- a record number without its dash, and a mobile number as
`0803...`, `+234803...`, `234803...` and `803...`, because `users.phone` is free text with
no normalisation on the way in. All exact matches; never a `LIKE` or suffix search.

I flagged a concern when this was first built and should restate it rather than let it
disappear: a phone number is guessable in a way a six-character code is not. Nigerian
mobile numbers are a small, dense, well-known space, and the thing the walk-in route's
prior-relationship rule was written to stop is a staff member typing in a number they
already have for somebody they are curious about. The user asked for phone search and it
is built; what keeps it narrow is unchanged and worth knowing:

- **The disclosure rule does the real work.** A patient with no prior appointment at the
  caller's hospital yields a display name and nothing else -- no phone, no email, no date
  of birth -- whichever identifier found them.
- **Phone lookups get their own, tighter bucket**: 15/hour against the Patient ID's
  60/hour.
- Exact match only, so a partial number finds nobody.

**The date and time are rows that open a picker, not pickers sitting on the form.**
First pass put the month grid and the half-hour chip strip inline, which was wrong on a
phone: a month is six rows of squares, so the reason and the doctor were pushed below the
fold on a form where the reason is compulsory. Each is now a single line stating its own
answer -- calendar icon, "Mon 15 Dec", chevron -- that opens a sheet when tapped, which is
how every other date field a person meets behaves. The Tomorrow / In a week / In 2 weeks /
In a month shortcuts moved into the date sheet alongside the calendar: still one tap from
the row, but not on a form nobody is currently filling in. Picking anything closes the
sheet, since there is one decision in there and no reason to make it twice.

**The date is picked, not typed.** `packages/shared/components/CalendarPicker.tsx` already
existed -- a real month grid with `minDate`/`maxDate`, used by `FollowUpModal`. I had
claimed in yesterday's entry that the apps had no date-picker primitive and that inventing
one would be a larger change than the feature; that was wrong, and it was wrong because I
did not look. The typed `YYYY-MM-DD` field is gone. The Tomorrow / In a week / In 2 weeks
/ In a month chips stay above the calendar, because that is how a clinician says it and
counting squares to get there is work.

**The time is picked too.** Nothing existed for this -- `FollowUpModal` says so in as many
words -- so `packages/shared/components/booking/TimePicker.tsx` is new: a grid of half-hour
chips from 08:00, labelled the way a time gets said out loud ("9:30 am"). A native wheel
would have meant a new dependency and three platform behaviours to keep in step; a chip
grid is one behaviour everywhere and suits what is actually being chosen, a slot in a
clinic day. "Earliest" stays as an explicit first choice on the hospital path, where it
means something precise (the first open slot on that doctor's day) -- it is a choice now
rather than what you get for leaving a field alone. The doctor path has no slot grid to
draw from, so it does not offer it.

**A reason is now compulsory, from a list.** The patient reads it and needs to know whether
to fast, bring a card or expect a needle; the clinic needs it to know how long to allow. A
free-text box got "checkup" or nothing. Two lists, because the two sides book different
things -- `HOSPITAL_REASONS` (13: new complaint, follow-up, vaccination, antenatal, drug
pickup, lab test, result review, dressing, physio, referral review, pre-surgery,
post-discharge, routine) and `DOCTOR_REASONS` (8, with nothing that needs a needle or a
dressing, since a video consult cannot deliver either). Presented as a sheet rather than a
wrapped grid of thirteen chips, which is the one field the booking cannot go without.

The optional half is a free-text note joined on as `"<reason> - <note>"`, kept in the
single `reason` column so every screen already displaying a reason shows the whole thing
and a preset still prefix-matches for counting. The server enforces the requirement
independently, so a client that forgets cannot create an unexplained booking.

The bottom bar now names the one thing still missing -- "Pick a date", "Choose a reason",
"Add the address" -- instead of leaving a dead button with no explanation.

27 tests, passing.

### Two corrections on 2026-12-01's work, after the user tried it

**The lookup matched the wrong column, so it found nobody -- ever.** There are two
identifiers on a `users` row and I used the one the patient app does *not* call the Patient
ID:

| Column | Shape | What the patient app labels it |
|---|---|---|
| `users.patient_code` | 6 chars, no dash, unambiguous alphabet (no I, L, O, 0, 1) -- `K7M2PQ` | **"Patient ID"** -- tap to copy, and what the queue-pass QR carries |
| `users.patient_number` | `QUE-00123` | "Hospital record number -- used by the hospital, not for linking" |

Both are accepted now, because both are real things staff hold: the patient quotes the
Patient ID, a paper file carries the record number. `patient_code` is tried first, a
six-character input is never tried as a record number, and the response says which one
answered so the card can name it. The UI's placeholder and help text were wrong for the
same reason and now say "six characters, like K7M2PQ".

Worth noting for next time: I had read `patient_number` in the walk-in route and carried it
over without checking what the patient app puts on screen under that label. The two columns
are documented a line apart in `Queue-Database-Schema.md`.

**A doctor cannot book an in-person clinic visit, and that is now enforced.** The two sides
book different things and write different row shapes --
`appointments_booking_shape_check` permits only two, and each path writes one:

| Caller | `type` allowed | Row shape | `booking_mode` |
|---|---|---|---|
| hospital admin, clinic admin, front desk | `in-person`, `virtual` | `hospital_id` set, doctor/clinic optional | `staff` |
| doctor | `virtual`, `home_visit` | `hospital_id` null, `doctor_id` null, `doctor_user_id` = caller | `direct` |

A hospital books a visit to the hospital. A doctor acting alone can arrange only what they
deliver themselves: a video consultation, or a home visit they travel to. Seeing a patient
inside a hospital clinic is the hospital's booking, and a patient presenting to them there
arrives through the clinic flow or a referral -- both already built. So the doctor's row is
the same `direct` shape `createDirectAppointment` writes when a patient books that doctor's
own practice, with the same two `type` values.

Consequences that follow from the shape rather than from preference, each one enforced:

- A doctor sending `in-person`, a `doctorId` or a `clinicId` is refused, not silently
  corrected. A hospital sending `home_visit` is refused too.
- `home_visit` requires an address, minimum six characters. Not defaulted from the
  patient's profile: the doctor is the one travelling, and an address they have not seen is
  one they cannot agree to.
- The subscription and monthly-cap checks run on the **hospital path only**. A doctor's own
  consultation belongs to no hospital, so there is no subscription it falls under, and
  charging it to whichever hospital they happen to be linked to would make their private
  practice eat that hospital's allowance.
- No slot is reserved on the direct path. `time_slots` rows key on a `doctors.id`, and a
  direct booking has `doctor_id` null by constraint, so reserving one would leave
  `trg_reserve_appointment_slot` holding a reservation nothing points back to.
- The hospital-link requirement moved off the lookup and off the direct path. A doctor's
  `doctors.hospital_id` is nullable, and requiring one would have locked out exactly the
  caller this path exists for.
- The patient's notification is titled by visit type -- "Your doctor booked you a home
  visit" -- because "an appointment" does not tell them whether to travel, stay in, or wait
  for a video call.

20 tests now, passing.

### Staff and doctors book by Patient ID

`POST /api/appointments/for-patient`, plus a `GET` that confirms a Patient ID first. Roles:
`hospital_admin`, `clinic_admin`, `front_desk`, `doctor`. 13 tests, passing.

Deliberately not an extension of `/api/appointments/walkin`. That route books somebody
standing at the desk: it checks them in on insert (which is what issues the queue number),
stamps `booking_mode 'walkin'`, and falls back to a free-text name when it cannot link an
account. Right for intake, wrong for a date three weeks out. This one only ever books a
linked appointment on a named date and never checks anybody in.

**The privacy call, which is the one judgement here worth re-reading.** The walk-in lookup
refuses to confirm a patient with no prior appointment at the caller's hospital, so a front
desk cannot probe whether somebody is on Queue at all. Booking by Patient ID cannot work
under that rule -- a patient new to the hospital is exactly who you are booking -- so an
exact Patient ID resolves platform-wide here, narrowed three ways: a patient with no prior
visit comes back as a **display name and nothing else** (no phone, no email, no date of
birth); exact match only, no prefix or partial or name search; 60 lookups an hour per
hospital. The reasoning is that the prior-relationship rule is aimed at the *phone-number*
probe -- a staff member can type a number they already have for someone -- whereas a
Patient ID exists so the patient can hand it over, and carries no meaning outside Queue, so
there is no population of known codes to walk through. **Phone lookup was not touched** and
stays behind the prior-relationship rule.

Other decisions, each for a reason:

- The patient is re-resolved from the code server-side. A `patientId` in the body is not
  accepted, so a caller who skipped the lookup cannot book against an arbitrary uuid.
- A `doctor` caller is always booked against their own `caller.doctorId`; naming another
  doctor is 403.
- `urgency: 'emergency'` is refused, and the UI says why rather than leaving a desk
  hunting for it. An emergency is somebody arriving now -- that is the walk-in desk, and it
  carries a check-in and a queue number.
- `availability_status` is **not** checked, unlike the walk-in route. Whether a doctor is
  on a break today says nothing about a date three weeks out.
- A Patient ID typed without its dash (`QUE00123`) is retried as `QUE-00123`. An earlier
  version of the normaliser stripped every non-alphanumeric and so matched nothing at all,
  for every patient -- the stored format is `QUE-00123`.
- `booked_by_staff_id` records who did it. An appointment created on somebody else's
  behalf should name its author, and the lookup failing falls back to null rather than
  costing the booking.
- The duplicate-booking trigger's message is passed through verbatim; it names the clashing
  reference and the date, which is more use than anything generic.

UI: one shared flow, `packages/shared/components/booking/BookForPatientFlow.tsx`, wrapped by
a thin screen in each app. Nothing is asked until a real person has been found and named
back to the user -- booking against a mistyped code is the one mistake here that stays
invisible until the patient fails to arrive. Reachable from the hospital app's More list,
the Appointments header, and the Walk-in header (for the desk that opened Walk-in and found
the patient absent), and as the first quick action on the doctor dashboard.

**~~Not done, deliberately: no date picker control~~** -- this was wrong, and wrong because
I did not look. `packages/shared/components/CalendarPicker.tsx` already existed and
`FollowUpModal` already used it. Corrected on 2026-12-02, along with a new time picker;
see that entry above.

**Verified:** all four apps `tsc --noEmit` clean · `web` `tsc` clean · `eslint` clean on
every new file · 17 shared jest suites / 193 tests pass · the new route's 13 tests pass
(run repeatedly). **Not verified:** the full `web` vitest suite cannot be run in this
environment -- all 35 files fail at collection with vitest 4.1.10 runner/`server-only`
resolution errors. Confirmed pre-existing: with the new route and its test deleted
entirely, all 34 remaining files fail identically. Individual files run, which is how the
new suite was checked. **The migration is NOT applied** (one database, and it is
production).

---

**2026-11-30 - the UI handoff, applied app by app. All four apps and the web dashboard
done.**
Design work, not repair. Nothing committed.

The handoff is `C:\Users\hp\Downloads\Queue UI` - four zips (patient, doctor, hospital,
ambulance), each with `tokens.json` (**byte-identical across all four**), `fonts.css`,
`logo.svg`, `SCREENS.md`, `navigation.json` and 22-44 HTML screens in both `light/` and `dark/`.
It is an **update** to a handoff this repo already implements, which is why this is a
conformance job and not a rewrite: all 112 handoff screens already have an implementation
(99 own screens, 13 that are states or steps of one, 0 missing; `Workbench` and
`FrontDeskDesktop` are the two "desktop" screens and live at `web/src/app/dashboard/specialist`
and `web/src/app/dashboard/frontdesk`).

### Shared foundation - moves all four apps at once

- `packages/shared/theme/queueTokens.ts` - new palette values, 5 new `QTokens` keys
  (`selSolid`, `onSel`, `avatar`, `segOn`, `shadow`) and a new `entry` palette for the teal
  sign-in/splash ground. All 24 new pairs contrast-checked; lowest is 4.51:1.
- **Two defects in the handoff, fixed rather than copied.** Its `textMuted` on the teal ground
  measures **4.24:1**, under AA - raised to `rgba(255,255,255,0.86)` (4.51:1). Its hairline
  token was doing duty as a control border at 1.53:1, under the 3:1 a control edge needs - split
  out as `entry.outline` at 3.54:1. Both departures are recorded in the token file.
- `components/ui/QueueMark.tsx` redrawn with plain Views (no `react-native-svg`, which only two
  of the four apps install), theme-aware. Verified re-colouring: light variant in
  patient/hospital, dark in doctor/ambulance.
- `components/q/entry.tsx` (new) - `EntryScreen`, `MarkTile`, `EntryCard` and friends. The card
  is pinned to the light palette by `PinnedLightTheme`, not `ThemeProvider defaultMode`, which
  would read AsyncStorage on mount and flip a white card to dark a frame later.
- New kit primitives: `ChoiceCard` (serves 25 handoff screens), `QueueStrip`, `VisitMeta`.
- Tab bar: the full-width 2px rule is gone; a 32x3 indicator is centred over the live tab and
  label size derives from tab count (12px at 4 tabs or fewer, 11px at 5).
- Migrated 16 call sites off expo-status-bar's deprecated `setStatusBarStyle`, and dropped
  `backgroundColor`/`translucent`, which SDK 56 does not support there.

### A correction to the patient pass, found during the doctor pass

`SectionHead` was changed to 15px sentence case **as the default**. That was wrong. Counted
across all 176 handoff screen files:

| register | uses | where |
|---|---|---|
| 12px / 700 / uppercase / 0.06em / `ink60` | 266 | all four apps |
| 15px / 700 / sentence / -0.01em / `ink` | 24 | 7 patient screens only |

The micro-caps register is the clinical default: it divides the page and then gets out of the
way, so the rows stay the loudest thing on it. The 15px one is spent only where a patient is
being walked through a decision - Home, the four booking steps, Live queue, Confirmation. So the
default is back to micro-caps and the promoted register is now opt-in (`calm`), set on those
seven screens. `CardLabel` was wrong the same way and is back to 11.5px/700/uppercase/0.05em.
Both verified by rendering, light and dark (see below).

### Doctor app

- **Session overrun.** `packages/shared/lib/sessionPace.ts` (new, 5 jest tests) projects how far
  past closing time a clinic is heading, from the hospital's hours, the doctor's median consult
  and the number actually waiting. One module, because the handoff puts the figure in three
  places at once - the session bar, the queue's stat strip and the queue's bottom bar - and
  three copies that disagree by a minute would be worse than none. It returns **null, never 0**,
  when the pace is unknown or the overrun is under 15 minutes, which is inside the noise of a
  median consult time.
- `DayBar` gained `overMinutes` (amber "+25 over" beside the closing time, with the
  accessibility label extended); `SectionHead` gained `meta`, a muted tabular count on the right
  that is **not** pressable - which is what separates it from `action`.
- Queue: the third figure is now Overrun rather than "not here yet" (a number a doctor can do
  nothing about), falling back when there is no honest projection; "Up next" and "Seen today"
  carry their counts as `meta`; waits read "Waited 41 min" / "Back from lab 12 min ago".
- Referral inbox: the third action is labelled **Request info** while a referral is awaiting a
  decision. It is the same chat thread either way - the label is the point, because "Message
  them" reads as optional and "Request info" reads as the third button it is.
- Patient details: the last BP is pinned to the bottom bar with its date. The handoff's dashed
  "Target 140" line was **not** added - `ReadingTrend` already shades the whole normal band,
  which says more than a single threshold.
- Locum job: replies sorted cheapest-first then earliest, the heading says so, and the
  consequence of the button ("shares their phone number with you, and tells them they have the
  shift") is stated once above the list rather than discovered by tapping.
- Analytics: new **Visits per day** chart, above the monthly one. Needed a `daily` series on
  `/api/doctors/me/stats`, binned from rows already fetched, so it costs no extra query; it
  covers the last 14 days **of the selected range**, not of today, so it cannot disagree with
  the figures above it when a past month is picked. Empty days keep their column. Weekday
  initials come from the device locale, not a hand-written "MTWTFSS".
- Dashboard: the Doctor ID rides along in the "Hospitals & Doctor ID" row, as the handoff draws
  it - it is the one string a doctor gets asked to read out, and it needed a screen to find.

### Not done, and why

- **Pulse and SpO2 on the consult screen** are drawn in the handoff and cannot be stored.
  `vitals_audit_log` (the only home for consult vitals since 20260719000004) has no such
  columns; the two exist only as `readings.kind` values, which is the patient's own at-home
  series and a different measurement. Adding them is a migration against production. Drawing
  the fields and dropping what the doctor typed would be worse than omitting them. The
  finishing steps are written out in a comment at the Vitals card in `PatientConsultScreen.tsx`.
- ~~**The web dashboard is a theme generation behind.**~~ Closed later the same day --
  see "The web dashboard" below. It turned out to be two generations behind on four
  pages.
- ~~**Hospital and ambulance** have every shared-layer change but no per-screen pass.~~
  Both done later the same day -- see their own sections below.
- Still blocked on the unapplied `20261129000001`: doctor-side `measure` tasks, and the compose
  screen's "alert me if a reading is above 160/100", which has no column at all.

### Verified

All four apps `tsc --noEmit` clean; `web` clean; **17 shared jest suites / 193 tests pass**; no
new `eslint` errors in `web` (the two `no-explicit-any` in the stats route pre-date this change,
confirmed against a stash); the doctor bundle serves 200 at 9.26MB; the `daily` date arithmetic
checked against 11 hand-written cases including month ends, a 31st, a past range and a leap day.

Typography verified by **rendering** the kit gallery inside the doctor app, light and dark, and
reading computed styles: section head 12px/700/0.72px tracking/uppercase/`#56605D` light and
`#A9B3B0` dark; `calm` 15px/700/-0.15px/`#141716` and `#F2F5F4`; card label
11.5px/700/0.58px/uppercase; the overrun chip 11px/700 in `#8A5300` light and `#F5CB74` dark -
each matching the handoff's own CSS exactly. The doctor entry point and `Preview.tsx`'s
`defaultMode` were restored afterwards.

---

### The web dashboard (2026-11-30, same session)

It was a whole theme generation behind, and four of its pages were two.

- `web/src/contexts/ThemeContext.tsx` and `web/src/app/globals.css` now carry the
  handoff's palette. Measured from the handoff's own two desktop screens
  (`doctor/Workbench.html`, `hospital/FrontDeskDesktop.html`), which turn out to use
  **no desktop-specific colours at all** -- every literal in them is one of the mobile
  tokens -- so these two files are a hand mirror of `qLight` / `qDark`. Hand-mirrored
  because `web/` is not in the workspace `@queue/shared` lives in; both files say so.
- **The sidebar stays teal -- a decision against the handoff.** The handoff makes the
  rail the page ground in dark and a white card in light. That was built, looked at, and
  rejected: the teal rail is the product's one piece of standing brand on a screen that
  is otherwise all data. (It was also the version that exposed the real problem --
  `Sidebar.tsx` hard-coded white labels, white count badges, a white logo tile and a
  white focus ring, all safe only against a dark panel, so a palette swap alone would
  have shipped white-on-white.)

  What survives from that detour is the structure: nothing on the rail hard-codes a
  colour any more. The rail is the one surface whose luminance does **not** follow the
  theme -- it is dark in both -- so it has its own token block (`sidebar`, `sidebarSel`,
  `sidebarHov`, `sidebarInk`, `sidebarInkMuted`, `sidebarSub`, `sidebarRing`), each
  carrying its measured contrast at the line. Anything that reached for `text` or
  `--focus-ring` instead would be near-black-on-teal or teal-on-teal in light mode.

  Two values changed rather than being restored. The dark rail was `#06100F`, a
  near-black that only read as teal beside the old palette; it is now `#0A2A26`, which
  is recognisably the brand colour in both themes -- the point of keeping a teal rail.
  And hover and the active row were the same `rgba(255,255,255,0.14)`, so "where I am"
  and "where the pointer is" were one colour and the current page was findable only by
  its font weight; they are now 0.08 and 0.18.

  All 18 on-rail pairs measured, zero failures: active label 9.48:1 light / 15.31:1
  dark, idle label 8.41 / 13.58, the white count pill carrying the rail's own colour
  9.48 / 15.31. No hairline on the rail: against the page it measures 8.58:1 in light
  and 1.24:1 in dark, and in dark that is a *bigger* step than any other surface in the
  theme makes (a card is 1.08:1, a raised surface 1.17:1), so it is the one panel that
  needs no edge drawn for it.
- **The real find: four pages were never themed.** `dashboard/specialist`,
  `dashboard/specialist/[id]`, `dashboard/frontdesk` and `dashboard/doctors/[id]/
  schedule` -- which include BOTH of the handoff's desktop screens -- are ~900 lines of
  dark-only Tailwind built on a palette older than v3.1 (`#111915`, `#0A0F0D`,
  `#7A9089`, `#4A6058`). Three of them are server components, so a `useTheme()` hook
  cannot reach them.

  Fixed with CSS variables instead, which work identically in a server-rendered inline
  style, a Tailwind arbitrary value and a client component: globals.css gained
  `--text-faint`, `--row-alt`, `--on-accent` and `danger` / `warning` / `success` /
  `info` triples, defined in all three theme blocks. Then **481 literals across 29
  files** were re-pointed at them, by an explicit mapping (anything not in the mapping
  was left alone and reported). The dashboard now reads 488 `var(--...)` references and
  holds zero theme-blind Tailwind colour utilities.

- **What that turned up, measured rather than assumed:**

  | literal | role | on the new light card | note |
  |---|---|---|---|
  | `#f07070` (39x) | error text | **2.89:1** | dark-theme red, never checked in light |
  | `text-red-400` (18x) | error text | **2.77:1** | same |
  | `#a0e8c0` (7x) | success text | **1.42:1** | |
  | `#55A7EB` (7x) | info text | **2.59:1** | |
  | `#4A6058` (21x) | quiet label | 6.76:1 light, **2.61:1 dark** | failed in its OWN theme |
  | `#061208` (8x bare) | label on a filled accent | **3.49:1 on the accent** | the dark theme's on-colour used in both |

  The reds carried the error messages, which is the worst place to lose contrast.

- Two false alarms I did **not** "fix": `Badge.tsx` already branches on the active
  theme, so its four dark values only looked like failures because my scanner measured
  them against a white card -- all six of its pairs measure 4.57:1 or better on the
  ground they actually sit on. And six remaining `C.id === 'forest' ? ... : ...` pairs
  (success greens, a `colorScheme` switch, Shell's banner) are theme-correct already;
  their values are not identical to the new tokens, so re-pointing them would have
  restyled screens this pass had no reason to touch.
- Twenty on-accent branches *were* collapsed onto `--on-accent`. They were correct, but
  a dozen hand-written copies of one rule is a dozen chances to write it backwards, and
  nothing warns you when you do.

**Verified**: `next build` succeeds (106 static pages); the production CSS carries every
new variable with both a light and a dark value, and **every** arbitrary-value utility
compiled to a real rule (none silently dropped); `tsc` clean; no new eslint errors
(checked against a stash); all 62 colour pairs of the new palette measured, lowest
4.51:1, zero failures.

**Not done in web**: the unauthenticated pages (login, register, onboarding,
reset-password, staff/*) still hold ~100 `#0F766E` literals. They are not themed at all
-- they render light always -- so those literals are correct today, and pointing them at
variables that can go dark would break them. Theming those pages is its own job.

### Hospital app (2026-11-30)

- **`assign_doctor` had a backend and no button.** The PATCH action has existed since
  20260805000001, fully guarded (hospital, clinic, `is_active`, duty status, and which
  hospital the doctor currently has active), and its **only** caller was the web
  dashboard. The hospital app -- the thing a front desk actually holds -- had no way to
  reach it: a walk-in with no doctor sat in the "Arrived, no doctor yet" band, was
  counted in amber on the stat strip AND in the bottom bar, and there was nothing to
  press. The handoff puts the button on the row, so:
  - `assignAppointmentDoctor()` in `packages/shared/lib/api.ts`. It passes the server's
    own message through rather than flattening it -- every rejection here is specific
    and actionable ("Doctor is on break or off duty", "not currently active at this
    hospital") and a front desk can do something about each one.
  - `packages/shared/components/frontdesk/AssignDoctorModal.tsx`. It lists **every**
    doctor, disables the unavailable ones with the reason on the row, and says how many
    of them can take a patient. A short list would leave the front desk unable to tell
    whether Dr Salami is missing because she is on a break or because nobody ever
    linked her.
  - The row button appears only when `status === 'checked_in'` and no doctor is set --
    both halves matter, since the server only accepts an assignment at check-in, and
    offering it on someone who already has a doctor would invite a reassignment that
    clears `queue_rank_override` and renumbers a whole queue.
  - The handoff's second bottom-bar button opens on the *first* unassigned patient:
    `arrived` is already sorted by arrival, so the person who has been standing there
    longest is the one being dealt with, and making staff pick from a list to then pick
    from another list is one list too many.
- Section headings across the hospital app (plus the two stragglers in client and
  ambulance) moved their counts out of the title and into `meta`, as the handoff draws
  them: "Numbered / 3", "Arrived, no doctor yet / 2", "Finished today / 11", "Doctors on
  duty / 5 of 7", and each ward's "3 of 12 free".
- The front-desk queue was already an exact match otherwise -- offline notice, the three
  stats the handoff shows (Waiting / Unassigned / Emergencies), and the bottom bar's
  "Offline, Waiting, Unassigned". `BedsScreen` is richer than the handoff (per-bed
  status, a stuck-cleaning warning, publishing controls).

**Not done in hospital**: the handoff shows each doctor's Doctor ID on Staff &
doctors ("Gen. outpatient, D8KQ2V") and previews the queue number on the walk-in form
("Joins as number 23"). The first needs `get_hospital_staff_roster` to return
`doctor_code`, which is a migration against production. The second depends on who else
checks in between the preview and the submit, so a confident-looking number would
regularly be wrong -- worse than not showing one.

**Verified**: four apps `tsc` clean, 17 suites / 193 tests, all four bundles 200, and
the hospital bundle carries the new assign flow and the reworked headings. All four apps
share one `V4_PALETTES`, which is what the doctor-app render already measured in both
themes, so the hospital app's typography is covered by that same check.

---

### Ambulance app (2026-11-30)

Almost nothing to do, and that is the finding: this app was already built from an
earlier cut of the same handoff, closely enough that several strings match it word for
word -- "Hospitals that can receive now, nearest first.", "Keep the app open. A new
offer sounds an alarm and shows here with a countdown." The offer countdown is there and
turns red under ten seconds; the stale-position notice already says *when* the ETA was
true rather than showing a confident stale number; the ETA stat already reads "as of
12:03". `CrewHomeScreen` covers all seven of the handoff's `Crew*` states in one screen.

Three things were genuinely missing:

- **GPS accuracy.** The handoff puts "GPS +/- 8 m" on the idle screen, and the figure
  existed nowhere -- except that the location ping was already *measuring*
  `coords.accuracy` and sending it to the server, then discarding it locally. It is now
  kept and shown. This is the question a crew on duty and receiving nothing actually
  has, and the server's staleness figure ("last fix 240s ago") cannot answer it. Shown
  only against the unit this phone is pinging for, since the accuracy is the device's --
  putting it on a second unit the crew merely has access to would be a claim about where
  that ambulance is. Rounded to the metre; 8.4213 m is false precision.
- **The fleet day bar** on `AdminHome`, midnight to midnight because an ambulance
  service does not open and close. It is there to give "Calls today: 9" a denominator --
  nine calls at 12:04 and nine at 23:00 are different days, and the figure alone cannot
  say which.
- The "Today" section count moved into `meta`.

**Not done**: the handoff's `ProviderSettings` shows a "Daily call cap" field.
`ambulance_providers` has no such column, and a cap that silently does not cap is worse
than no field. Its "Base Lagos Island" and "On duty since 07:00" have no data behind
them either -- `MyUnit` carries `home_lat`/`home_lng` and `shift_ends_at`, but no base
name and no shift start.

---

**2026-11-29 — care adherence, home readings, progress sharing and a caregiver account.**
Feature work, not repair. **Migration written and NOT applied** (`20261129000001`) — one
database and it is production, so it waits for approval.

What was built, and the state of each piece:

- **`supabase/migrations/20261129000001_adherence_readings_sharing_caregivers.sql`** — 7 tables
  (`patient_readings`, `appointment_responses`, `appointment_reminders`,
  `care_progress_shares`, `care_progress_share_events`, `caregivers`,
  `caregiver_assignments`), 2 columns on existing tables (`care_plan_tasks.measure`,
  `care_plan_task_logs.reading_id`), 2 on `appointments` (`attendance_intent`,
  `attendance_intent_at`), 9 functions, 20 policies. Documented in
  `Queue-Database-Schema.md` and `Queue-RLS-Policies.md` in the same change, per CONTRIBUTING.
  **Never executed against any database** — no local Supabase on this machine, so the SQL is
  unverified beyond review. That is the single biggest open risk in this batch.

- **Adherence graph.** `packages/shared/lib/carePlanAdherence.ts` is a *separate* calculation
  from `carePlanProgress.ts`, deliberately: the existing module answers "where does today
  stand" and measures a weekly task against the whole week, which cannot produce an honest
  daily bar. The new rule is that a day is asked about only for the occurrences actually
  scheduled on it, and a task with no chosen day is **excluded and declared** (`unscheduled`)
  rather than assigned to a day it was never asked for. 23 jest tests, all passing.

- **Home readings.** `packages/shared/lib/readings.ts` holds one registry describing each
  measure — fields, units, keyboard, bands, technique hint — which the prompt, the chart, the
  doctor's panel and the database CHECK all follow. mmol/L is converted before any band
  comparison; 6.2 mmol/L and 6.2 mg/dL are not the same patient. 28 jest tests, all passing.

- **The floating prompt.** `packages/shared/components/care/FloatingPrompts.tsx`, mounted over
  `HomeScreen`. One card at a time with a count, "Later" always offered and persisted per
  occurrence per day, and the reading field inline so a dose that wants a number is one tap and
  one keypad rather than five screens. Not a Modal — it must not steal focus from a screen the
  patient is mid-scroll in.

- **Appointment reminders.** `/api/cron/appointment-reminders`, hourly, `CRON_SECRET`, fails
  closed when unset. **The app sent no appointment reminder at all before this.** Three sends:
  two days before, the day before, the morning of. Idempotent purely through
  `UNIQUE (appointment_id, kind)`; the ledger row is written *after* the attempt so a crash
  retries instead of recording a phantom send. `notifyPatient` now also fans out to an active
  caregiver and returns the notification id. **Needs a cron entry adding wherever the other
  sweeps are scheduled — nothing schedules it yet.**

- **Sharing.** Scoped (`adherence` / `adherence_readings` / `full`), accepted by the recipient,
  revocable by either side, expiring after 90 days, every transition audited. A flaw surfaced
  while wiring the viewer: the narrowest scope could show *nothing*, because consistency is
  derived from the plan and RLS rightly withholds the plan. Fixed with three `shared_care_*`
  SECURITY DEFINER functions returning the schedule with **task titles stripped** — the
  arithmetic stays in one TypeScript module for every caller, so no second definition of
  adherence exists to drift.

- **Caregiver.** A membership table beside `doctors`/`hospital_admins`, because `users` has no
  `role` column. Reach is deliberately **not** `current_patient_ids()` — that grants booking,
  paying and cancelling as the other person. Watch-only by default; only the client can grant
  `monitor_record`. `verification` stays `unverified` and every client-facing screen says so in
  those words: nothing in this build checks a licence.

- Screens: new `CareProgress`, `ShareProgress`, `SharedProgress`, `Caregiver`,
  `CaregiverClient`, `MyCaregivers` in `apps/client`, all registered in `App.tsx` and reachable
  from `MyCareScreen`. Edits to `HomeScreen`, `CarePlansScreen`, `AppointmentDetailScreen`,
  hospital `StaffAppointmentsScreen` (the patient's answer reaches the day list and the reason
  reaches the sheet), doctor `PatientDetailsScreen` (a "Between visits" panel).

- **Both `database.ts` files were hand-edited** (`web/src/types` and `packages/shared/types`):
  the Supabase generator reads the live schema and cannot see an unapplied migration.
  Regenerate both once the migration is applied; the blocks are marked and should come back
  equivalent.

Verified: `npm run typecheck` clean across all four apps · `web` `npx tsc --noEmit` clean ·
`npx eslint` clean on every new/changed web file (no new errors against the 329 pre-existing) ·
shared jest 51 new tests passing (23 adherence + 28 readings).

**`web`'s vitest cannot collect any suite on this machine** — the untouched
`src/lib/fees.test.ts` fails identically with `Cannot read properties of undefined (reading
'config')`, so this is the pre-existing vitest 4.1.10 / vite 8.1.5 breakage and not the new
tests. The three new web suites (`care-shares`, `caregiver-assignments`,
`appointment-reminders`) are therefore **written but never executed by vitest**; their 96
assertions were instead transpiled and run directly under node to confirm the logic, all
passing. They should be run properly once the toolchain is fixed.

Not done: nothing device-tested; no reading, tick, share or caregiver flow has ever run against
a real database, because the migration is not applied. `web` needs deploying and the apps need
rebuilding before any phone sees any of this.

---

**2026-11-27 (b) — one colour per outcome.** Follow-up to the pill fix below: the labels were
right but every ending except Rejected was drawn `neutral` grey, so colour said nothing on the
one tab where the ending is the only thing being read.

- Two new token families, `blue` and `plum`, added to `QTokens` and to all four palette literals
  (`qLight`/`qDark` in `theme/queueTokens.ts`, `forestQ`/`clinicalQ` in `ThemeContext.tsx`). The
  duty palettes spread `qLight`/`qDark`, so they inherit.
- Assignment: **Seen green · Rejected red · Not approved blue · No show plum · Cancelled grey.**
  Blue is informational — "Not approved" means nobody decided, so it must not read as a refusal.
  Plum is the one hue nothing else uses: not red (a verdict the hospital made) and not amber
  (which in this list means act now). Cancelled keeps grey and is now the *only* label wearing
  it, which is what makes grey mean something again. Missed shares No show's plum, since Missed
  is a no-show the 03:00 sweep has not written down yet — the colour must not change at 3am.
- **Plum, not violet.** Violet (#6D28D9) sat 39° from blue, and blue carries "Not approved" —
  the one label No show must never be confused with, since 7 production rows are *both*. Plum
  (#A21CAF) is 70° off blue and 51° off red.
- `PillTone` now lives in `lib/appointmentPill.ts` and `components/q/kit.tsx` re-exports it. Two
  copies of that union had already drifted once; the lib is the canonical one because it must
  stay free of react-native to be jest-testable.
- **`AppointmentDetailScreen` now routes through the shared vocabulary too.** It carried a third
  hand-mixed ladder, so the same booking read "Missed" in red there and "No show" in the list it
  was tapped from. Its two dead hex tables (`statusColor` fed only `displayStatusColor`, which
  nothing rendered) are gone.

**Verification:** 5 new jest cases (including one asserting no two outcomes share a tone, and one
that a lapse is never coloured as a verdict or a demand); shared suite **137/137**, all four
typechecks clean. Contrast measured for both families on all four palettes, with the rgba tints
composited over their real card: **every pair ≥ 4.71:1**, lowest 5.43:1 for a flat tint. Replayed
the 105 real rows: Seen 63 green · No show 24 plum · Not approved 12 blue · Cancelled 5 grey ·
Rejected 1 red — all five outcomes present, five distinct tones.

**Not changed:** `lib/statusColors.ts`, the staff/web badge map. Staff still see `no_show` grey.
That is a different audience reading a different screen, not drift — but if the staff screens are
revisited, decide it deliberately.

**2026-11-27 — patient Appointments screen: every row said "Pay to hold".** Reported from the
Past tab: one pill for everything regardless of what had actually happened to the booking.

Measured, not guessed: of the 105 patient bookings in production, **99 rendered "Pay to hold"**,
4 said "Seen" and 1 "Rejected". Cause was branch order in `pillFor` — `paid === false` was tested
*above* `completed`, `cancelled` and `no_show`, and with payment not yet live almost no booking
has a successful payment row, so every closed visit fell into the unpaid branch. `HomeScreen`
carried a second, subtly different copy of the same ladder with the same fault.

- New shared `packages/shared/lib/appointmentPill.ts`, used by both screens. Ordering rule:
  **an outcome outranks a request.** Seen · Rejected · Not approved · No show · Cancelled come
  first; then live states (With the doctor / Checked in); then Awaiting approval; then Missed for
  a date gone by with nothing recorded; then, only for a booking still to come, Approved or
  Pay to hold.
- **"Not approved" before "No show".** 7 production rows are `no_show` with `expired` approval —
  bookings the hospital never approved, swept to no_show overnight. "No show" blamed the patient
  for a visit they were never cleared to attend, and they are owed a refund besides. `expired` is
  final on its own; `pending_approval`/`pending_review` only when the booking has also ended.
- **"Approved" replaces "Confirmed"** on a booking still to come, per the request.
- `undefined` payment (query not yet answered) is a third case, not the unpaid one: it reads
  "Awaiting payment", unsolid. Caught by a test — and the first fix was wrong, because a
  `paid = false` *default parameter* swallowed an explicitly passed `undefined`.
- **Past-dated bookings left Upcoming.** A booking left `pending`/`confirmed` on a date gone by
  kept an upcoming status until the overnight sweep, and sat in this tab's Today group reading
  "Missed". Checked-in and in-progress stay upcoming whatever their date — that is how a patient
  who arrived a day late appears.
- **"Needs you" only holds what the patient can act on.** It grouped every unpaid upcoming
  booking, including ones awaiting the hospital's decision (every HMO booking by design), asking
  patients to act on something they cannot act on.

**Verification:** 15 new jest cases in `packages/shared/lib/__tests__/appointmentPill.test.ts`;
shared suite **133/133**, all four typechecks clean. The 105 real rows were also replayed through
the old and new functions: **100 of 105 change label, and "Pay to hold" goes from 99 rows to 0.**

**2026-11-26 (b) — payment before booking, and a real refund policy.** Requested: payment
must be made for a booking to exist (card, Queue wallet, bank transfer or USSD); refunds only
when a booking is not approved or is cancelled 24h+ ahead; and "Paid" removed from the patient's
journey rail, with approval taking its place.

**Decisions taken by the user:** refunds **reverse to the original card** (Paystack
`POST /refund`), not a wallet credit; **HMO stays** but is forced into the hospital's approval
queue, since it has no online rail.

- **Payment now makes the booking.** A new booking is created `pending` whatever the
  hospital's approval mode (`initialStatusFor` in `packages/shared/lib/api.ts`) — it is a
  **hold**, not a booking. `settlePaidAppointment` already promoted `pending → confirmed` on
  payment and deliberately left `approval_status` alone, so payment, not approval, is what
  confirms. The row has to exist before the money moves: Paystack checkout is an external page
  the patient can abandon, and `payments.appointment_id` is the key the webhook, the verify call
  and the reconcile sweep all settle against. It also holds the slot during checkout.
- **An unpaid hold is released.** `releaseUnpaidHolds()` in
  `web/src/app/api/payments/reconcile/route.ts` (already on a 20-minute `pg_cron`) cancels
  `pending` bookings older than 45 minutes with no successful or in-flight payment. Narrow on
  purpose: never an emergency, never HMO, never anything with a pending payment row. The client
  also releases its own hold immediately when payment fails or is abandoned, so the patient is
  told plainly that they have no booking rather than keeping a ghost.
- **Two exemptions, both deliberate.** An **emergency** is created `confirmed` with no payment
  gate and is excluded from the sweep — nobody is turned away from an emergency over money.
  **HMO** has no online rail, so it is created unpaid and forced to `pending_approval` so staff
  decide before the patient travels. One near-exemption: where the platform or the hospital has
  no payment rail at all (no Paystack keys, no payout account), the booking stands and is payable
  at the desk — the alternative is that such a hospital cannot be booked at all.
- **The refund policy is now real, and in one place.** `web/src/lib/refund-policy.ts` (pure, no
  imports) decides; `web/src/lib/refunds.ts` executes. Full refund when a booking was never
  approved, or cancelled with 24h+ notice; **nothing** inside 24 hours or on a no-show (which
  keeps its 48-hour free-rebooking credit instead). A hospital cancelling a booking it had
  approved refunds in full — an inference from the two stated rules, flagged in the code.
  Reversal goes by the rail that paid: Paystack refund for card/transfer/USSD (5–10 working
  days), wallet credit for a wallet-funded booking (instant, and the only reversal that exists
  for it). `executeRefund` claims the `payments` row (`success → refunded`) **before** calling
  the processor and puts it back on failure, so a double cancel refunds once and a failed
  reversal stays owed.
- **Wired into every exit:** `reject` (previously told the patient "No payment was taken for
  this booking" — now a lie about their money), `set_status: cancelled`, the new patient cancel
  route, and a `refundExpiredApprovals()` sweep that pays back bookings
  `expire_stale_approvals()` killed in Postgres, which cannot reverse a card.
- **Patient cancellation moved server-side.** New `GET|POST /api/appointments/[id]/cancel`.
  The app used to compute `refund_pct` from the phone's clock (100% / 50%) and write it
  directly; the device asking for the money no longer decides how much. `GET` is a dry run so
  the dialog can state the cost before the patient confirms. Documented in `Queue-API-Routes.md`.
- **Journey rail:** `Booked · Approved · Checked in · In the queue · Called · Seen` in all four
  places that drew it. "Paid" was a step the patient had completed before step one.
  `blockingIndex` now marks a booking held at the hospital's decision.
- **Six pieces of copy that became false were rewritten**, not left: the booking flow's
  cancellation list led with "Cancel any time before your appointment — no charge", the
  confirmation and hospital-profile screens promised "nothing is charged until they accept", the
  Submit button said "Submit for review" on a tap that now charges, and the cancel dialog offered
  a 50% refund collected by emailing support. Payment channel is also passed through to Paystack
  so the method chosen in the app is the tab the checkout opens on.
- **Desk visibility:** the hospital app's appointment sheet now shows "Paid online" or "Not paid
  — collect at the desk", because an unpaid hold that staff check in escapes the release sweep.
  Shows nothing rather than "unpaid" when RLS cannot reach `payments`.

**No migration. No schema change.** `appointments.status` has no `payment_pending` value and did
not need one.

**Verification:** all four app typechecks + web `tsc` clean; shared jest 118/118.
`web/src/lib/refund-policy.test.ts` written, and its 17 boundary assertions **executed** through
a standalone transpile (`decideRefund` at 24h exactly, 23h59m, past dates, null `start_time`,
each trigger) — **all 17 pass**. They could not be run under vitest because **the entire web
suite is broken**: all 30 files fail with "Vitest failed to find the runner" (vitest 4.1.10
against vite 8.1.5, pre-existing, files untouched by this work included). That needs fixing
before anything here is covered by CI. **Not device-tested, and no live payment has been run
through Paystack — the refund path in particular has never executed against the processor.**

**2026-11-26 — hospital app: why the desk could not see or act on bookings.** Reported as
"I can't see appointment bookings … I can't accept bookings or put clients on queue". Two
separate causes, both found and fixed; neither was a missing feature.

- **The write paths were blocked in the browser, not on the server.** Every app→API call
  carries an `Authorization` header, which is not CORS-safelisted, so even a GET triggers a
  preflight `OPTIONS`; a preflight that returns without the `Allow-*` headers fails the real
  request *before it is sent*, so the app shows a bare "Failed to fetch" and the server log
  is empty. Ten routes were missing `AUTH_CORS_HEADERS`/`corsOptions()` (walk-in, appointments,
  appointment stats, ambulances, ambulances/receive, care-plans, clinic-staff,
  clinic-staff/reset-password, payments/initialize, payments/verify) plus `doctors/[id]`
  (the Staff & doctors activate/deactivate lever), found by cross-checking all 52
  `${API_URL}/api/…` call sites in `apps/` and `packages/` against which routes use the
  helper. All now wrap their handlers. Verified by preflight probe against the local dev
  server: `OPTIONS /api/doctors/abc` returns 200 with all three `Allow-*` headers, and the
  real `PATCH` carries them too. **CORS does not apply on a real APK**, so this fixes the
  Expo *web* builds with certainty and needs a deploy + APK rebuild to be confirmed on a phone.
- **The reads were never broken — the screen opened on a structurally empty tab.**
  `StaffAppointmentsScreen` defaulted to Pending, which filters
  `approval_status = 'pending_approval' AND appointment_date >= today`. Production has **zero**
  rows matching that, and zero bookings dated today, across every hospital — so the desk saw an
  empty list every morning and read it as "the app cannot see our bookings". RLS was verified
  innocent by executing the read as the owner account itself
  (`set local role authenticated` + that account's `sub` claim): 60 appointments visible.
  Fixed by landing on **Today**, putting a **count on every tab** (Pending 0 · Today 0 ·
  Past 59 — an empty list now explains itself), and empty states that name where the
  bookings are and what to do with a patient standing at the desk.
- **Early arrivals already worked, invisibly.** Check-in has always accepted any booking date
  (the server stamps `check_in_date = today`), with a confirm step. What was missing was
  finding the booking: appointment search now matches patient number and phone as well as
  name and booking ref, with punctuation stripped, on both the Appointments and Live queue
  screens.
- **One real parity gap closed:** the desk can now **mark a no-show** from the app
  (`action: 'mark_no_show'`, which the web dashboard has always had). Everything else the web
  hospital dashboard does is already in the app — audited route by route; the only web-only
  pages left are the super-admin hospital list and the emergency fallback directory.

Not device-tested (no working hospital credentials on this machine — the e2e fixture password
in `scripts/e2e/accounts.json` no longer matches). Typechecks: all four apps + web clean.

**2026-11-10 — queue review.** Numbering engine reviewed end to end and found sound:
`renumber_doctor_queue()` renumbers the whole set with `row_number()` (contiguous, no gaps or
duplicates, departures close up), serialised by `pg_advisory_xact_lock` per (doctor, date);
emergencies tier first; `in_progress` is pinned. Three findings, all handled:

- **Fixed:** an OPD patient checks in with no doctor (that is the model), so `queue_position`
  stays null and every queue screen sorted null as `Infinity` — putting whoever arrived *first*
  at the bottom of the front desk's list, below people who had not turned up. New shared
  `packages/shared/lib/queueOrder.ts` (3 bands: numbered / arrived / not yet here), used by the
  front desk and both doctor screens; `web/src/app/api/appointments/queue/route.ts` carries its
  own copy (web is outside the workspace). `checked_in_at` added to the front-desk fetch.
- **Fixed before applying:** `move_appointment_in_queue()` kept its own copy of the ordering key
  and was left on `checked_in_at` by migration `20261031000001`, which had changed
  `renumber_doctor_queue()` to `COALESCE(requeued_at, checked_in_at)`. The two would have
  disagreed about queue order for any patient back from the lab. Both now share the key.
- **Confirmed, user decision 2026-11-10:** patient self-move stays **later-only** (a patient may
  give up their place, never take one); staff may move either way. Now pinned by 13 tests in
  `web/src/app/api/appointments/[id]/queue-position/route.test.ts`. OPD numbering stays
  staff-assigned — only the sort was wrong, and that is fixed.

Green: web vitest 198/198, shared jest 68/68, all typechecks clean, eslint 356 (unchanged).


**2026-11-08 — booking flow: five pages to three.** `apps/client/screens/BookingFlowScreen.tsx`.
Nothing removed; the consultation-type page became a segmented toggle on the hospital page, and
"about your visit" merged with "pick a time" (the clinic you choose is what decides which slots
exist, so they were never two decisions). `STEP_DETAILS`/`STEP_SCHEDULE` are now both `STEP_VISIT`,
so every existing guard and effect still reads clearly. `canAdvance()` enforces both halves, and a
new `blockingReason()` names the first missing field under the CTA so a merged page cannot read as
a dead end. Progress bar now matches the pages one for one. Typechecks + 185 web / 60 shared tests
green. **Not device-tested** — needs a Metro restart (CI=1 disables watch) and a run through the
flow, including the HospitalProfile and reschedule entry points.


**2026-10-31 — Tier 0 of the product research report (REP-120..123 in `ISSUES.md`).**
Code is done and green; the database half is written and **not applied**.

- Shipped in code: SMS fallback behind the two unmissable queue notifications (inert until
  `PATIENT_SMS_URL` is set); honest `sent_via`; `aheadOfYou`/`emergenciesAhead`/`asOf` on the
  queue-position route; hours-and-minutes wait copy and a staleness stamp on the patient card;
  `leave_queue`/`return_to_queue` API actions.
- **Awaiting approval:** `supabase/migrations/20261031000001_queue_fairness_and_wait_estimate.sql`
  (lab-return ordering key, `return_to_queue()` RPC, consult median over finished consults only,
  wait median conditioned on weekday x hour). Parsed with libpg_query; executed nowhere.
  Until it is applied, the lab-return ordering defect is still live in production.
- **Open decision for the user:** `app_config.lab_return_credit_minutes` (default 30) is a product
  choice, not a research finding.
- Green at 00:45: web vitest 185/185, shared jest 60/60, all four app typechecks + web tsc clean,
  web build OK. `npx eslint` 356 errors (was 359 before this batch; the gap to the 329 baseline of
  2026-10-13 comes from the uncommitted 27-28 Oct work, not from this one).


0. **Another Claude session is working in this same checkout.** At 15:13–15:19 WAT it switched the branch
   from `main` to `fix/audit-2026-10-13` and committed d7f65fd, 688540e, f7a5179; it also has untracked
   `packages/shared/lib/fresh-location.ts`. This campaign's batch 2 is **uncommitted** in the same tree.
   Coordinate with the user before committing, switching branches or stashing — either session could sweep up
   or clobber the other's work.

1. Read this file, then `PROGRESS.json`, `ISSUES.md` (statuses), `TEST_MATRIX.md`; run `git status` — batch 2 is **uncommitted** in the working tree.
2. **Production DB access granted** (`.claude/settings.local.json` allows `supabase db query`; user-approved 2026-10-13 for read-only checks + rolled-back tests; real changes still need an explicit "apply").
   Prod state verified ~16:00 WAT: `20261013100002` is LIVE (applied by the concurrent session, commit c10c18b) and independently re-verified; the dispatch-function revokes (000007) are LIVE.
   **2026-10-13 ~16:05 WAT: `20261013100001` and `20261013300001` were applied to production by the concurrent audit session** (this session's own apply was blocked by the safety classifier) and recorded them with `migration repair`. Verified 16:07: structural checks 13/13; rolled-back behaviour tests 18/19 (the single FAIL is the test's own fixture token; real stored host tokens = 0).
   **16:15–16:35:** the concurrent session had already committed all batch-2 code (fa42aeb…a251beb). Clean worktree of a251beb at `<scratchpad>/deploy` passed vitest 140/140 + build, but **`vercel --prod` was denied** by the safety classifier → user runs it. Realtime under the new column grants verified with the e2e TEST patient. RLS/Schema docs updated.
   **16:40–17:10 (batch 3):** REP-044/045/051 fixed in code; a sweep of all 73 prod write policies found REP-058..062 (prod-only policies: hospitals writable by any staff incl. payout account, staff self-promotion to owner, takeover via editable profile email + dependent switch). Code fixes committed; four migrations `20261013300002..300005` written and dry-run against prod (before = exploit works, after = blocked). **Awaiting the user to apply them** (agent apply is blocked by the classifier).
   **Blocked on the user** (do not do without explicit approval):
   - deploy web to Vercel (needs `vercel login` by the queue-web owner);
   - commit / open a PR. Before committing: update `Queue-RLS-Policies.md` / `Queue-Database-Schema.md` for the two migrations (CONTRIBUTING.md definition of done) and `Queue-API-Routes.md` / `Queue-Mobile-API-Routes.md` for the changed route behaviour (dependents/link, virtual/end, appointments/[id]).
3. If none of those are approved yet, next code work in priority order:
   REP-041 consent flow design (ask user) → REP-044 double payment → REP-045 payout swap owner-only →
   REP-051 `get_my_hospital` RPC → REP-053 server-side booking notification → REP-017 dispatcher alerts with no destination →
   REP-019/020 stranded jobs + crew hand-back → P3s.

## Environment constraints (why things are pending)

- One Supabase project (`qzodmkgyzguzzyovjpfx`) = production; no staging, branching needs Pro. No Docker → no local Supabase → pgTAP `npm run test:rls` cannot run.
- This session was **denied production database reads** (and therefore writes). SQL findings come from `supabase/migrations/` only; production may differ where changes were applied out of band.
- Mobile changes need new builds/OTA; web changes need a Vercel deploy.

## Completed

- Batch 1: discovery, architecture map (`ARCHITECTURE.md`), baseline (all green except pre-existing lint).
- Batch 2 (code, tests, migrations written): see `CHANGELOG.md`. Highlights: two P0 account takeovers closed in web code (REP-040 staff password reset, REP-041 dependent linking — interim), P0 Agora token exposure (REP-001, code + migration), P0 ambulance dispatch controls (REP-010/011/012, migration), patient appointment tampering (REP-030/031, migration), doctor scoping (REP-034), dashboard role gates (REP-042), patient leaving ending the consult (REP-002), SOS copy (REP-021), hospital invite (REP-050), several date/feedback fixes.

## Last verified tests (2026-10-13, WAT)

- web vitest: 17 files / 133 tests PASS (15:17). New tests fail against the pre-fix code where noted in TEST_MATRIX.
- web `tsc` PASS; client, doctor, hospital, ambulance `tsc` PASS (15:0x–15:15).
- Migrations: syntax-checked with libpg_query (SQL + PL/pgSQL) — PASS. **Not executed anywhere.**
- End-of-batch regression (typecheck all, jest, lint count, web build): see TEST_MATRIX "Batch 2 regression".

## After applying the migrations — verification queries (read-only)

```sql
-- REP-011/012/015: must all be false
select p.proname, has_function_privilege('anon', p.oid, 'execute') anon,
       has_function_privilege('authenticated', p.oid, 'execute') authd
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname in ('record_unit_location','accept_dispatch_offer',
   'get_request_pickup_latlng','rank_destination_hospitals','expire_stale_offers','expire_overdue_searches','flag_stale_tracking');
-- REP-010: no INSERT policy, no insert privilege for authenticated
select policyname, cmd from pg_policies where tablename = 'transport_requests';
select has_table_privilege('authenticated', 'public.transport_requests', 'insert');            -- false
-- REP-001: staff policy gone; host_token not selectable
select policyname from pg_policies where tablename = 'virtual_sessions';                          -- only the patient policy
select has_column_privilege('authenticated', 'public.virtual_sessions', 'host_token', 'select'); -- false
select count(*) from virtual_sessions where host_token is not null;                               -- 0
-- REP-030/031/033: triggers present
select tgname from pg_trigger where tgrelid = 'public.appointments'::regclass and not tgisinternal order by 1;
```
Behavioural checks (BEGIN … ROLLBACK as a TEST user via `set local role authenticated; set local request.jwt.claims = '{"sub":"<auth id>","role":"authenticated"}'`):
patient update `status='checked_in'` → error 42501; patient cancel → succeeds with server `refund_pct`; patient `cancel_my_transport` on a `searching` row → true; front-desk TEST session update still works.
Device checks: patient receives the call (Realtime still delivers `guest_token` under column grants); doctor End closes the patient screen.

**Pre-flight for 20261013100001** (the unique index aborts the migration otherwise):
```sql
select requester_id, count(*) from transport_requests
 where request_type = 'emergency' and status in ('requested','searching','matched','en_route_to_patient','on_scene','transporting')
 group by 1 having count(*) > 1;
```
**REP-041 follow-up audit** (existing links that an adult never consented to — review manually):
```sql
select dl.id, dl.linked_at, c.full_name caretaker, d.full_name dependent, d.date_of_birth
  from dependent_links dl join users c on c.id = dl.caretaker_id join users d on d.id = dl.dependent_id
 where dl.status = 'active' and (d.date_of_birth is null or d.date_of_birth <= (current_date - interval '18 years'));
```

## Key decisions and risks

- Guard triggers (not column grants) for patient appointment writes, to keep installed apps' cancel working.
- REP-002 reverses an earlier "either party ends the call" decision: patient leaving no longer completes the consult.
- REP-040: dashboard password reset now only for portal-generated logins.
- REP-041 interim rule blocks caretaker-initiated linking of adults — a product behaviour change.
- No compliance claims: NDPA (Nigeria Data Protection Act 2023) review, clinical-safety review of dispatch, and an independent security review are still required.
