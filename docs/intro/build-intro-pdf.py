# -*- coding: utf-8 -*-
"""Builds docs/Queue-Introduction.pdf -- the long-form, feature-by-feature
introduction. Every feature section answers two questions: what it is, and
what it is trying to solve. Screenshots come from docs/intro/shots, captured
from the four applications actually running against the real API."""
from qkit import *  # noqa: F401,F403  (styles, helpers, S, doc constants)
from reportlab.platypus import CondPageBreak
from qkit import (S, Paragraph, Spacer, PageBreak, KeepTogether, NextPageTemplate,
                  Table, TableStyle, BaseDocTemplate, Frame, PageTemplate, colors,
                  Body, Lead, H1, H2, Kicker, Cap, Bullet, Cell, CellB, CellH, Note,
                  HR, table, shots, bullets, section, chrome, cover,
                  TEAL, TEAL_D, INK, MUTE, RULE, WASH, RED, PW, PH, M, mm, A4, OUT, os)

W = PW - 2 * M


def P(t, s=None):
    S.append(Paragraph(t, s or Body))


def gap(h=6):
    S.append(Spacer(1, h))


def H(t):
    S.append(Paragraph(t, H2))


def BL(items):
    S.extend(bullets(items))


def SEC(kicker, title):
    S.extend(section(kicker, title))


def BREAK():
    S.append(PageBreak())


def SOFT():
    """End a section. The next one starts here if there is room for it to begin
    properly, and on a fresh page if there is not -- which keeps a heading from
    stranding two lines above the footer without leaving half-empty pages."""
    S.append(Spacer(1, 17))
    S.append(CondPageBreak(78 * mm))


def SHOTS(items, height=74 * mm):
    S.append(shots(items, height))


def TBL(rows, widths, head=True):
    S.append(table(rows, widths, head=head))


def box(label, text, tint=WASH, bar=TEAL):
    """A tinted call-out used for 'what it solves'."""
    inner = [[Paragraph(f'<font color="#{bar.hexval()[2:]}"><b>{label.upper()}</b></font>',
                        ParagraphStyle('bl', parent=Note, fontName='Helvetica-Bold', fontSize=7.4,
                                       leading=10, spaceAfter=3))],
             [Paragraph(text, ParagraphStyle('bt', parent=Body, fontSize=9.3, leading=13.4, spaceAfter=0))]]
    t = Table(inner, colWidths=[W - 10 * mm])
    t.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, -1), tint),
        ('LEFTPADDING', (0, 0), (-1, -1), 8), ('RIGHTPADDING', (0, 0), (-1, -1), 8),
        ('TOPPADDING', (0, 0), (-1, -1), 2), ('BOTTOMPADDING', (0, 0), (-1, -1), 2),
        ('TOPPADDING', (0, 0), (-1, 0), 7), ('BOTTOMPADDING', (0, 1), (-1, 1), 8),
        ('LINEBEFORE', (0, 0), (0, -1), 2.2, bar),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
    ]))
    S.append(KeepTogether([Spacer(1, 3), t, Spacer(1, 9)]))


from reportlab.lib.styles import ParagraphStyle  # noqa: E402  (used by box)

# =====================================================================  COVER
S.append(NextPageTemplate('body'))
S.append(Spacer(1, 106 * mm))
SHOTS([('patient-00-landing.png', 'Queue'), ('doctor-00-landing.png', 'Queue Doctor'),
       ('hospital-00-landing.png', 'Queue Hospital'), ('ambulance-00-landing.png', 'Queue Ambulance')], 58 * mm)
BREAK()

# ================================================================  CONTENTS
SEC('Contents', 'What is in this document')
P('Queue is four mobile applications and one web dashboard sitting on a single database. This document walks '
  'through every feature in all of them, in the order a patient, a doctor, a hospital clerk and an ambulance crew '
  'would meet them. Each feature is described twice: what it does, and what problem in Nigerian outpatient care it '
  'exists to solve. The screenshots are of the applications running, not mock-ups.', Lead)
gap(2)
TBL([
    ['Part', 'Sections', 'Page'],
    ['<b>One — the problem</b>', 'What outpatient care in Nigeria looks like today, and the four things Queue '
     'changes about it', '3'],
    ['<b>Two — the patient app</b>', 'Finding care · the four kinds of care · booking · the queue and the queue pass · '
     'virtual care · home visits · care plans, tasks and vitals · caregivers and dependents · care sharing · records, '
     'prescriptions and lab results · messages · wallet, fees and insurance', '4'],
    ['<b>Three — emergencies</b>', 'Emergency booking and bed space · SOS and triage · the dispatch engine · '
     'the ambulance crew app', '16'],
    ['<b>Four — the doctor app</b>', 'The live queue · the consult · referrals in and out · the locum and employment '
     'board · analytics · working across several hospitals', '20'],
    ['<b>Five — the hospital app</b>', 'The duty dashboard · walk-ins and the front desk · appointments · staff, '
     'shifts and clinics · bed space · lab orders · the virtual-care desk · analytics', '25'],
    ['<b>Six — underneath</b>', 'Privacy and consent · the permission model · what is built, what is next', '28'],
], [34 * mm, W - 34 * mm - 14 * mm, 14 * mm])
gap(10)
H('How to read the screenshots')
P('Every screen in this document was captured from the applications running on this machine against the live API, '
  'signed in as seeded test accounts. The data is invented — the people are not real patients — but the rules '
  'acting on it are the production rules: the same queue ordering, the same wait estimates, the same dispatch '
  'policy, the same payment arithmetic.')
# ===============================================================  THE PROBLEM
BREAK()
SEC('Part one', 'The problem Queue is built against')
P('Nigerian outpatient care does not fail for want of clinicians. It fails in the hours around the clinician: '
  'in the waiting hall, at the records desk, on the phone to a hospital that nobody answers, and in the gap '
  'between a referral being written and anyone acting on it.', Lead)

H('Four failures Queue is organised around')
TBL([
    ['The failure', 'What it looks like', 'What Queue does about it'],
    ['<b>The day is spent waiting, not being seen</b>',
     'A patient arrives before dawn to be early in a paper queue, then waits a median of roughly an hour and a '
     'half to be seen. Nobody can tell them how long is left, because nobody knows.',
     'A numbered queue with a live position and a wait estimate computed from this doctor’s own finished '
     'consultations, conditioned on the weekday and hour.'],
    ['<b>Nobody can see capacity</b>',
     'An emergency arrives at a hospital with no free bed, having passed two that had one. Capacity lives in a '
     'ward clerk’s head.',
     'Bed space is a first-class record that the front desk keeps current, and it outranks distance when Queue '
     'ranks hospitals for an emergency.'],
    ['<b>Referrals fall into silence</b>',
     'A referral letter is handed to the patient. Whether the specialist ever sees it depends on whether the '
     'patient carries it back.',
     'Referrals are sent between clinicians inside the platform, land in a specialist’s inbox with the '
     'history attached, and can be accepted, redirected or returned for more information.'],
    ['<b>Clinical staffing is arranged by phone</b>',
     'A hospital short a doctor for Saturday night rings people it already knows. A doctor looking for shifts '
     'has no list to look at.',
     'An open board of locum shifts and full employment posts, with rates quoted per hour, counter-offers, and '
     'contact details released only on selection.'],
], [38 * mm, (W - 38 * mm) * 0.46, (W - 38 * mm) * 0.54])

gap(8)
H('What Queue is')
P('Four applications, one platform. Each application is the whole product for the person holding it — a patient '
  'never sees a staff screen, a crew member never sees a booking flow — but they write to the same appointments, '
  'the same queue and the same bed counts, so an action in one is visible in the others within seconds.')
gap(2)
TBL([
    ['Application', 'Who holds it', 'What it is for'],
    ['<b>Queue</b> (patient)', 'Patients, caregivers, parents of dependents',
     'Find care, book it, hold a place in the queue, attend virtual visits, follow a care plan, pay, call an '
     'ambulance.'],
    ['<b>Queue Doctor</b>', 'Doctors and specialists, across one or several hospitals',
     'Run the live queue, consult, prescribe, order labs, refer, request transport, pick up locum work.'],
    ['<b>Queue Hospital</b>', 'Front desk, ward clerks, clinic and hospital administrators',
     'Register walk-ins, manage the day’s appointments, keep bed space current, run staff, shifts, clinics '
     'and services, answer ambulance requests.'],
    ['<b>Queue Ambulance</b>', 'Ambulance crews and dispatchers',
     'Receive dispatch offers, accept a run, navigate, report status, hand over at the receiving hospital.'],
    ['<b>The web dashboard</b>', 'Hospital management, platform administration',
     'The same hospital functions on a desktop, plus every API route the four applications call.'],
], [30 * mm, 38 * mm, W - 68 * mm])
# =============================================================  PATIENT: HOME
BREAK()
SEC('Part two — the patient app', 'The home screen, and the one thing it is for')
P('A patient opens the app in a waiting hall, on a bus, or at 2 a.m. with a sick child. The home screen is built '
  'around whichever of those is true right now, rather than presenting a menu of everything the app can do.', Lead)
SHOTS([('patient-tab-home.png', 'Home — the next step first'),
       ('patient-00-landing.png', 'First run'),
       ('patient-01-signin.png', 'Sign in')], 82 * mm)
gap(6)
H('What is on it')
BL([
    '<b>The next step.</b> A single card that changes with the patient’s state: book a first visit if they '
    'have never been, the live queue position if they are waiting, the join button if a virtual visit is within '
    'its window, today’s care-plan tasks if a plan is running.',
    '<b>A carousel, not a wall.</b> The next-step card and the care-plan card sit in a swipeable carousel whose '
    'height follows the page being viewed, so a short card does not leave a hole beneath it.',
    '<b>Find care.</b> Search by doctor, by specialty or by hospital, with real filters rather than a list of '
    'everything in the database.',
    '<b>Emergency, always reachable.</b> The ambulance path is never more than one tap from the home screen and '
    'never behind a menu.',
])
box('What it solves', 'Health apps default to a dashboard of everything. A patient in a waiting hall has exactly '
    'one question — <i>how much longer</i> — and a patient at home has exactly one — <i>what am I meant to do '
    'today</i>. The home screen answers whichever one applies and keeps the rest one tap away.')
SOFT()

# ===========================================================  PATIENT: FINDING
SEC('Finding care', 'Search that filters on things patients actually choose by')
P('Two searches sit side by side: find a doctor, and find a hospital. Both filter on the attributes that decide '
  'where a Nigerian patient actually goes.')
gap(2)
TBL([
    ['Filter', 'Find a doctor', 'Find a hospital'],
    ['Specialty', 'Any of the specialties registered at the facilities on the platform', '—'],
    ['Location', 'State, and the local government area within it', 'State and LGA, nearest first when location '
     'is shared'],
    ['Fee', 'Consultation fee band, shown as the amount the patient will actually be charged', 'Fee bands across '
     'the clinics in the hospital'],
    ['Availability', 'On duty now, on break, off duty — the same status the hospital’s own dashboard shows',
     'Open now, and whether the emergency room is accepting'],
    ['Mode of care', 'Sees patients in person, by video, or at home', 'Offers virtual clinics, offers home visits'],
    ['Bed space', '—', 'Free beds in total and in the emergency room, as last reported by the front desk'],
], [26 * mm, (W - 26 * mm) / 2, (W - 26 * mm) / 2])
gap(6)
H('The doctor profile')
P('A doctor’s profile carries their specialty, the hospitals they practise at, their consultation fee per '
  'mode of care, their current duty status, how many patients are waiting for them right now, and the next slot '
  'they have free. A patient books from that page without going back to a list.')
box('What it solves', 'Nigerian patients choose a clinic by three things: can I afford it, can I get there, and '
    'will I be seen today. A search that cannot filter on fee, LGA or whether the doctor is physically on duty '
    'answers none of them, and the patient goes back to asking a relative.')
SOFT()

# ========================================================  PATIENT: BOOK TYPE
SEC('The four kinds of care', 'One decision, taken before anything else')
P('Booking starts with a single screen that asks what kind of care is wanted, because everything downstream — '
  'what is collected, what is charged, who is notified, whether a bed matters — follows from that answer.', Lead)
SHOTS([('p-appointments.png', 'What is booked, and in which mode of care')], 82 * mm)
gap(6)
TBL([
    ['Kind of care', 'What happens', 'When it is the right answer'],
    ['<b>In person</b>', 'A slot at a named clinic with a named doctor, a queue number on arrival, and a wait '
     'estimate from the moment of check-in.',
     'Anything needing examination, a procedure, or a test taken on site.'],
    ['<b>Virtual visit</b>', 'A video consultation at a booked time. The slot is held in the doctor’s queue '
     'exactly as an in-person slot is, so a virtual patient is not quietly displaced by the hall.',
     'Follow-ups, results, prescriptions, questions that do not need hands.'],
    ['<b>Home visit</b>', 'A clinician travels to the patient. The address, the landmark and the access notes are '
     'collected at booking; the visit is priced for travel.',
     'Elderly or immobile patients, post-operative checks, families with no transport.'],
    ['<b>Emergency</b>', 'A different flow entirely: hospitals ranked by whether they can actually receive the '
     'patient, then transport.',
     'Anything that cannot wait for a slot.'],
], [26 * mm, (W - 26 * mm) * 0.56, (W - 26 * mm) * 0.44])
box('What it solves', 'Most booking apps model one kind of appointment and bolt the others on. Collecting the '
    'kind of care first means the home-visit address is never asked of a video patient, the video link is never '
    'sent to someone coming in person, and the emergency path is never a slower version of the routine one.')
SOFT()

# ===========================================================  PATIENT: BOOKING
SEC('Booking', 'From choosing a doctor to holding a place')
P('The in-person booking flow is four steps and refuses to let the patient reach the end of it holding a booking '
  'that cannot be honoured.')
gap(2)
TBL([
    ['Step', 'What the patient does', 'What the platform is doing'],
    ['<b>1 · Who</b>', 'Picks a hospital, a clinic and a doctor — or arrives here already, from a doctor profile '
     'or a search result.',
     'Checks the doctor is still registered at that clinic and still accepting that mode of care.'],
    ['<b>2 · When</b>', 'Picks a date, then a slot from the doctor’s real session for that day.',
     'Slots already taken are gone, not greyed out. A virtual booking consumes a slot in the same session as an '
     'in-person one, so the two cannot double-book the same minute.'],
    ['<b>3 · Why</b>', 'Writes the reason for the visit, and may attach a photograph or a document.',
     'The reason travels with the appointment into the doctor’s queue, so the clinician is not reading it '
     'cold.'],
    ['<b>4 · Pay</b>', 'Sees the consultation fee, the platform fee, and the total, then pays by card, bank '
     'transfer, USSD or wallet.',
     'The booking is created first and paid second, so a failed payment leaves a bookable record rather than '
     'nothing at all.'],
], [20 * mm, (W - 20 * mm) * 0.44, (W - 20 * mm) * 0.56])
gap(6)
H('Unpaid bookings are released')
P('An unpaid booking holds its slot only for a limited window, and the patient is told so on the home card: '
  '<i>this booking is not paid; unpaid bookings are released, so pay to keep your arrival window</i>. A clinic '
  'whose slots can be held indefinitely for free has no slots.')
box('What it solves', 'Two failures at once. A patient who travels to a clinic to discover the doctor is not '
    'there has lost a day’s wages; a clinic whose morning is filled with no-shows has lost a morning. '
    'Booking against a real session, and releasing what is not paid for, makes both less likely.')
gap(4)
SHOTS([('p-booking.png', 'A booking in full')], 82 * mm)
SOFT()

# =============================================================  PATIENT: QUEUE
SEC('The queue', 'The feature the platform is named after')
P('Every patient at a clinic session holds a number. The order of those numbers is not first-come-first-served, '
  'and it is not arbitrary either — it is three bands, applied in order.', Lead)
gap(2)
TBL([
    ['Band', 'Who is in it', 'Ordered by'],
    ['<b>1 · Emergency</b>', 'Patients the clinical staff have marked as emergencies at this session.',
     'When they were marked.'],
    ['<b>2 · Booked and arrived</b>', 'Patients with an appointment for this session who have checked in.',
     'Their appointment time, not their arrival time — arriving two hours early does not move anyone up.'],
    ['<b>3 · Walk-ins</b>', 'Patients registered at the front desk with no prior appointment.',
     'Time of check-in.'],
], [34 * mm, (W - 34 * mm) * 0.5, (W - 34 * mm) * 0.5])
gap(7)
H('Leaving the queue and coming back')
P('A patient sent out for a laboratory test keeps their place in a paper queue by keeping their chair, which is '
  'why nobody goes. In Queue, re-entering the queue re-stamps the ordering key, with a credit so the patient is '
  'not punished in full for the laboratory’s slowness. The alternative — keeping the original arrival '
  'time — means a patient who checked in at 08:00 and returns at 14:10 is ranked ahead of everyone who arrived '
  'in between, which is the single most visible unfairness a queue can produce.')
gap(3)
H('The wait estimate')
P('The estimate shown to a waiting patient is built from this doctor’s own finished consultations, not from '
  'a platform-wide average:')
BL([
    'The <b>median</b> consultation length for this doctor, over finished consultations only — a median rather '
    'than a mean, so one abandoned record cannot drag the number.',
    'The <b>median wait</b> at this clinic, and the same median <b>conditioned on the weekday and the hour</b>, '
    'because a Monday 09:00 outpatient clinic and a Thursday 15:00 one are not the same queue. The conditioned '
    'figure is used only when it has enough observations behind it to mean something.',
    'Long consultations are <b>kept in</b>. An earlier version discarded every consultation over four hours to '
    'suppress never-ended records; that also discarded every genuinely long one, biasing the estimate optimistic '
    'on exactly the busy days when the patient most needs it to be honest.',
    'The wording never under-promises. A patient told &ldquo;about 20 minutes&rdquo; who waits 50 trusts nothing '
    'the app says afterwards.',
])
S.append(Paragraph('Two refinements in this section — re-stamping the ordering key when a patient '
                   're-enters the queue, and conditioning the estimate on the weekday and hour — are '
                   'written and reviewed but not yet switched on in production.', Note))
gap(4)
box('What it solves', 'Published figures put the median outpatient wait at a large Nigerian teaching hospital at '
    'around an hour and a half. Queue does not claim to shorten that by itself. It makes the wait <i>legible</i>: '
    'the patient knows their number, knows how many are ahead, and knows roughly how long — so they can sit '
    'outside, feed a child, or go to the pharmacy and come back, instead of guarding a chair.')
SOFT()

# =========================================================  PATIENT: QUEUE PASS
SEC('The queue pass', 'What the patient holds while waiting')
SHOTS([('p-queuepass.png', 'The queue pass'), ('patient-tab-home.png', 'The live position on home')], 86 * mm)
gap(6)
P('The queue pass is the single screen a waiting patient keeps open. It carries a scannable code and the '
  'patient\u2019s Patient ID, the doctor, the clinic, the appointment time, and \u2014 once the front desk has '
  'checked the patient in \u2014 the queue number itself. There is a full-screen mode for handing the phone '
  'across a counter.')
gap(2)
BL([
    '<b>It works without a connection.</b> The pass is held on the device and stamped with when it was last '
    'updated, because a waiting hall in a Nigerian hospital is exactly where a data connection is worst.',
    '<b>The number appears on check-in.</b> Until the desk has checked the patient in there is no number, and '
    'the pass says so plainly rather than showing a placeholder that looks like a position.',
    '<b>Checking in starts the clock.</b> The scan is what begins the measured wait, which is what makes the '
    'estimate on the home screen and the facility\u2019s own figures real.',
    '<b>The live position lives on the home screen.</b> Once checked in, the position, the number of people '
    'ahead and the current estimate are on the home card and in the appointment record \u2014 so the pass is '
    'the ticket, not the only copy.',
])
box('What it solves', 'The waiting hall’s information problem is not that the number is secret — it is that '
    'the only way to learn it is to stand near the door. A pass in the pocket converts a hall of people watching '
    'a door into people who can sit down.')
SOFT()

# ===================================================  PATIENT: VIRTUAL & HOME
SEC('Virtual care', 'A video visit that behaves like a real appointment')
P('Virtual care in Queue is not a chat window bolted onto a booking system. A virtual visit is an appointment: '
  'it occupies a slot in the doctor’s session, it appears in the doctor’s queue, and it is paid for '
  'the same way.', Lead)
SHOTS([('p-messages.png', 'Messages — the thread stays with the care it belongs to')], 82 * mm)
gap(6)
H('How a virtual visit runs')
TBL([
    ['Stage', 'What happens'],
    ['<b>Booking</b>', 'The patient picks a slot in the doctor’s real session. The slot is held — a virtual '
     'patient cannot be quietly displaced by the physical hall.'],
    ['<b>Before</b>', 'The patient is shown the virtual-care guidelines: what a video visit can and cannot do, '
     'what to have ready, and when to go to a hospital instead. A reminder arrives before the window opens.'],
    ['<b>Joining</b>', 'The join button appears on the home screen when the window opens. Both sides join the '
     'same room; the doctor sees the reason for the visit and any attachments before the call connects.'],
    ['<b>During</b>', 'Video and audio, with the consultation record open beside it on the doctor’s side. '
     'Notes, prescriptions and lab orders are written during the call, not after.'],
    ['<b>After</b>', 'The prescription and any orders land in the patient’s records immediately. A '
     'follow-up can be booked from the same screen.'],
], [24 * mm, W - 24 * mm])
gap(5)
H('What was deliberately removed')
P('An &ldquo;audio visit&rdquo; option was taken out. It looked like a cheaper tier, but in practice it meant a '
  'consultation in which the clinician could not see the patient, priced as though that were a choice rather than '
  'a failure. Where bandwidth is the problem, the video call degrades to audio on its own.')
box('What it solves', 'Nigerian specialists cluster in a handful of cities. A patient in a rural LGA either '
    'travels for a day or does not see a specialist. Virtual care removes the travel for the consultations that '
    'never needed hands — results, follow-ups, medication reviews, second opinions — and the guidelines screen '
    'is there so it is not used for the ones that do.')
SOFT()

SEC('Home visits', 'The clinician travels instead')
P('A home visit is the third mode of care, and it is a different product from a video call, not a fallback '
  'from one.')
gap(2)
H('What is collected, and why')
TBL([
    ['Collected at booking', 'Why it matters'],
    ['<b>The address, in full</b>', 'Street addressing is unreliable across much of Nigeria; the address alone is '
     'rarely enough to arrive.'],
    ['<b>A landmark</b>', 'This is how people actually navigate — the clinician is told to look for the thing '
     'the patient would tell a taxi driver.'],
    ['<b>Access notes</b>', 'Gate codes, which floor, whether there is a dog, whether a guard must be told a name.'],
    ['<b>Who will be there</b>', 'A home visit to an elderly patient is usually arranged by somebody else; the '
     'clinician needs to know whom they will meet.'],
    ['<b>The reason, and any photographs</b>', 'A clinician travelling to a house carries what they decide to '
     'carry before leaving. Knowing the reason changes the bag.'],
], [44 * mm, W - 44 * mm])
gap(5)
H('Pricing and consent')
P('Home visits are priced separately from clinic consultations, because the clinician’s travel is the '
  'larger part of the cost. The fee is shown in full before the booking is confirmed, with the platform fee '
  'broken out, so there is nothing to discover at the door. Hospitals that do not offer home visits do not '
  'appear as an option — the mode of care is a property of the clinic, not a universal toggle.')
box('What it solves', 'Three groups effectively lose access to outpatient care once they cannot travel easily: '
    'elderly patients, post-operative patients, and families with a sick child and no transport. For them the '
    'choice today is a private arrangement through a relative who happens to know a nurse, at a price negotiated '
    'at the door. Making home visits a bookable, priced, recorded mode of care turns that into something with a '
    'receipt and a clinical record behind it.')
SOFT()

# ========================================================  PATIENT: CARE PLANS
SEC('Care plans', 'What happens between appointments')
P('A consultation produces instructions. Most of what decides whether a patient gets better is whether those '
  'instructions are followed over the following fortnight, which no clinic sees.', Lead)
SHOTS([('p-progress.png', 'My progress — thirty days of a care plan')], 82 * mm)
gap(6)
H('What a plan is made of')
TBL([
    ['Part', 'What it does'],
    ['<b>Tasks</b>', 'Dated, repeating items — a dose at a time of day, an exercise, a dressing change, a reading '
     'to take. Each is ticked off, skipped, or left; the app asks once, on the home screen, rather than nagging.'],
    ['<b>Doses and schedules</b>', 'A medication task knows it is dose one of three today, so a patient who '
     'takes one in the morning is not told the day is done.'],
    ['<b>Adherence</b>', 'The proportion actually completed, visible to the patient as progress rather than as a '
     'score to be ashamed of, and visible to the clinician as a fact about the treatment.'],
    ['<b>Vitals and readings</b>', 'Blood pressure, blood sugar, weight, temperature, peak flow — entered by the '
     'patient, charted over time, and attached to the plan they belong to.'],
    ['<b>Progress</b>', 'A single screen showing the plan, what is done, what is overdue, and the readings beside '
     'it, so the shape of the fortnight is visible at once.'],
], [34 * mm, W - 34 * mm])
gap(5)
H('The progress screen')
P('Progress is shown over two weeks, thirty days or three months. The headline is <b>daily consistency</b> \u2014 '
  'the share of everything asked for that was actually done \u2014 over a strip of days coloured four ways: all '
  'kept, some kept, none kept, nothing due. Beneath it sit days complete, doses kept and the current streak.')
gap(2)
BL([
    '<b>It does not round in the patient\u2019s favour.</b> Nought per cent is shown as nought per cent.',
    '<b>It says what it is not counting.</b> A task with no day chosen yet is excluded from the chart, and the '
    'screen says so and tells the patient how to include it, rather than quietly deflating the percentage.',
    '<b>Readings are charted beside it</b> \u2014 blood pressure in mmHg, blood sugar in mg/dL, weight, '
    'temperature \u2014 kept as a trend the patient and the doctor can both read.',
    '<b>Share</b> sends a read-only view of exactly this screen to a relative or a clinician.',
])
gap(4)
box('What it solves', 'The gap between a correct prescription and a patient who actually recovers is adherence, '
    'and in the current model nobody observes it. A clinician who can see that a patient took four of twelve '
    'doses knows something quite different from one who sees only that the patient is no better.')
SOFT()

# ========================================================  PATIENT: CAREGIVERS
SEC('Caregivers, dependents and sharing', 'Nobody manages their health alone')
P('Queue models three different relationships that other booking apps collapse into one account.')
gap(2)
TBL([
    ['Relationship', 'What it means', 'What the other person can do'],
    ['<b>Dependents</b>', 'A child, or an adult under the account holder’s care, with no account of their '
     'own.',
     'Nothing — the account holder books, pays and attends on their behalf, and each dependent keeps a separate '
     'record rather than sharing the parent’s.'],
    ['<b>Caregivers</b>', 'Another adult, with their own account, given standing permission to act for this '
     'patient.',
     'See appointments, book, receive reminders, follow the care plan — within what the patient granted, and '
     'revocable at any time.'],
    ['<b>Care sharing</b>', 'A time-limited, read-only view of progress, shared with a relative who is not a '
     'caregiver.',
     'See the plan’s progress and readings. Nothing else, and not for ever.'],
], [28 * mm, (W - 28 * mm) * 0.44, (W - 28 * mm) * 0.56])
gap(6)
H('Requesting a caregiver')
P('A patient can request a caregiver, and a caregiver can act for several patients and see them in one list. '
  'The grant is explicit on both sides: a caregiver is not added to an account because somebody typed a phone '
  'number.')
box('What it solves', 'In practice a Nigerian patient’s care is managed by a family: a daughter in Lagos '
    'books for a mother in Enugu and pays for it. Apps that model one account per person force that family to '
    'share a password, which destroys both the audit trail and the patient’s ability to withdraw access. '
    'Modelling the relationship explicitly means the mother keeps her own record, and can revoke her '
    'daughter’s access without changing anything else.')
SOFT()

# ===========================================================  PATIENT: RECORDS
SEC('Records, prescriptions and results', 'The patient keeps the copy')
SHOTS([('p-records.png', 'My records')], 82 * mm)
gap(6)
TBL([
    ['Section', 'What is in it'],
    ['<b>From your visits</b>', 'Results and documents produced by a visit, each with its state \u2014 awaiting, '
     'reviewed \u2014 so a patient knows whether a clinician has actually looked at a result yet.'],
    ['<b>Care plans</b>', 'The tasks and readings the hospital set, and the plan they belong to.'],
    ['<b>My progress</b>', 'How consistently the plan has been kept, and the readings as a trend.'],
    ['<b>Prescriptions</b>', 'Medicines, notes and diagnoses from every consultation, including virtual ones.'],
    ['<b>Health profile</b>', 'Blood group, <b>genotype</b>, conditions and allergies. Genotype is on the face '
     'of the record because in Nigeria it is a routine clinical fact, not an exotic one \u2014 sickle-cell '
     'status changes decisions in an emergency room.'],
    ['<b>Follow-up</b>', 'Book the next visit around the results, from the results.'],
    ['<b>Past visits</b>', 'Every completed and cancelled visit.'],
    ['<b>Dependents</b>', 'People whose care this account manages, each with their own record.'],
    ['<b>Sharing</b>', 'Let a doctor, a family member or another patient follow this care \u2014 read-only, and '
     'revocable.'],
    ['<b>My caregivers</b>', 'Who helps manage this care, and exactly what each of them can do.'],
], [34 * mm, W - 34 * mm])
gap(6)
H('Messages')
P('Patients and clinicians exchange messages inside the platform, attached to the care they relate to rather '
  'than to a phone number. A hospital can message a patient about an appointment; a doctor can answer a question '
  'between visits. Nobody has to give out a personal number, and the thread stays with the record.')
box('What it solves', 'A Nigerian patient moving between facilities is the courier of their own medical record, '
    'in a paper folder that is lost, soaked, or left at home. Every clinician after the first starts from '
    'nothing. Keeping the record on the patient’s side of the platform means the second hospital can be '
    'shown what the first did, with the patient deciding to show it.')
SOFT()

# ==========================================================  PATIENT: PAYMENTS
SEC('Paying', 'Wallet, fees, and what a booking actually costs')
P('Every price in the app is the price the patient pays. The consultation fee and the platform fee are shown '
  'separately and summed before anything is charged.')
gap(2)
TBL([
    ['Element', 'How it works'],
    ['<b>Consultation fee</b>', 'Set by the clinic, per doctor and per mode of care. An in-person visit, a video '
     'visit and a home visit can each carry a different fee.'],
    ['<b>Platform fee</b>', 'A flat, visible amount added to a booking — not a percentage buried in the total.'],
    ['<b>Emergency</b>', 'Emergency bookings carry a multiplier, applied openly and shown before confirmation.'],
    ['<b>Channels</b>', 'Card, bank transfer and USSD through the payment provider; or the in-app wallet.'],
    ['<b>The wallet</b>', 'Topped up once and spent across bookings, which suits patients paying for a parent or '
     'several children, and patients whose card is not theirs to use repeatedly.'],
    ['<b>Refunds</b>', 'A cancelled or unfulfilled booking is refunded to the source it was paid from.'],
    ['<b>Hospital settlement</b>', 'Each hospital has its own settlement account with the payment provider, so '
     'money for a consultation reaches the facility that performed it rather than sitting in a central pool.'],
], [34 * mm, W - 34 * mm])
box('What it solves', 'Out-of-pocket payment is the norm, and the commonest complaint about digital health '
    'services is a total that appears only at the end. Showing the fee split before payment, and letting a '
    'family fund one wallet, matches how the money actually moves.')
# ====================================================  PART THREE: EMERGENCIES
BREAK()
SEC('Part three — emergencies', 'Emergency booking: ranked by who can actually receive you')
P('The emergency flow is not the ordinary booking flow in a hurry. It asks a different question: of the '
  'hospitals within reach, which one can take this patient now?', Lead)
gap(2)
H('How hospitals are ranked')
TBL([
    ['Signal', 'Weight'],
    ['<b>Free emergency beds</b>', 'Weighted above distance. The nearest hospital with no bed is the wrong '
     'answer, and it is the answer every map application gives.'],
    ['<b>Distance and travel time</b>', 'From the patient’s location, not straight-line where road data '
     'allows better.'],
    ['<b>Emergency room accepting</b>', 'Whether the facility has told the platform it is receiving.'],
    ['<b>Capability</b>', 'Whether the facility has what this presentation needs.'],
    ['<b>Freshness of the bed count</b>', 'A count answered twenty minutes ago is worth more than one answered '
     'yesterday, and the ranking says how old it is rather than hiding it.'],
], [40 * mm, W - 40 * mm])
gap(5)
P('<b>Ranking never removes a hospital.</b> A facility with no free bed sinks down the list and says why; it '
  'does not disappear. In an emergency the patient or the person with them must be able to see every option and '
  'overrule the ordering — a system that silently hides a hospital two streets away because its bed count is '
  'stale has made the decision worse, not better.')
box('What it solves', 'The commonest emergency failure in Nigerian cities is not distance — it is arriving '
    'somewhere that cannot admit you, and starting again. Treating bed space as a live, timestamped number and '
    'ranking on it is the one change that addresses that directly.')
gap(4)
H('The emergency fee')
P('Emergency bookings carry a stated multiplier on the consultation fee. It is shown before confirmation. '
  'Nothing about an emergency is a reason to present a patient with a number they did not agree to.')
SOFT()

SEC('SOS', 'Three taps, and the ambulance is already moving')
SHOTS([('p-sos.png', 'Emergency SOS')], 82 * mm)
gap(6)
H('The button itself')
BL([
    '<b>Press and hold for two seconds.</b> Letting go early sends nothing. A single tap on a screen that lives '
    'in a pocket would dispatch ambulances all day.',
    '<b>And a way out of the hold.</b> &ldquo;Can\u2019t hold? Tap here to send instead&rdquo; sits directly '
    'under the button, because a person with one usable hand, or shaking, must not be defeated by an '
    'interaction pattern.',
    '<b>Who needs help</b> \u2014 me, a family member, or someone else \u2014 is one row of three, answered '
    'before or after the hold, and it changes who the crew expects to meet.',
    '<b>The national numbers are on the same screen.</b> Call 112 and call 767 are buttons on the SOS screen, '
    'and the copy says plainly: if someone is not breathing, call 112 now as well. Queue does not pretend to be '
    'the only route to help.',
])
gap(4)
H('Dispatch first, questions after')
P('The SOS button dispatches. The triage questions come <i>after</i> the request is in the system, not before '
  'it, because the minute spent answering questions is a minute the ambulance is not moving.')
gap(2)
BL([
    '<b>Three questions, tap-only.</b> No typing, no free text. A person holding a phone over someone who has '
    'collapsed cannot type.',
    '<b>The answers can only raise the priority, never lower it.</b> A triage answer cannot downgrade a request '
    'that has already been dispatched — if the caller taps the wrong thing, the worst outcome is that help '
    'arrives as fast as it already was.',
    '<b>Symptoms map to a tier.</b> A short list of presentations maps each to a triage level and to whether the '
    'unit needs advanced or basic life support, so the dispatcher is not matching an ambulance to a sentence.',
    '<b>Location is shared continuously</b> once the request is made, so the crew is navigating to where the '
    'patient is now rather than where they were when they tapped.',
])
box('What it solves', 'Nigeria has no single national emergency number that reliably reaches an ambulance, and '
    'the call that does reach one is a conversation: where are you, what happened, say the street again. SOS '
    'replaces the conversation with a location and a tier, and asks the questions while the vehicle is already '
    'moving.')
SOFT()

SEC('Dispatch', 'How a request becomes a moving ambulance')
P('The dispatch engine runs in rounds. Each round widens the search and relaxes nothing about safety.', Lead)
gap(2)
H('The policy depends on how urgent it is')
TBL([
    ['', 'Triage 1–2 (critical)', 'Triage 3+ (urgent)', 'Scheduled transport'],
    ['<b>Offer style</b>', 'Broadcast to three units at once', 'One unit at a time', 'One unit at a time'],
    ['<b>Time to answer</b>', '30 seconds', '60 seconds', '10 minutes'],
    ['<b>Rounds</b>', '3', '3', '6'],
    ['<b>Radius by round</b>', '10 → 20 → 35 km', '8 → 18 → 30 km', '15 → 60 km'],
    ['<b>Prefer own network</b>', 'Off — the nearest capable unit wins, whoever operates it',
     'On', 'On'],
], [26 * mm, (W - 26 * mm) / 3, (W - 26 * mm) / 3, (W - 26 * mm) / 3])
gap(6)
H('Which units are even eligible')
P('Before any offer is made, units are filtered out for reasons that are recorded rather than silent, so a '
  'request that found nobody can be explained afterwards:')
BL([
    '<b>Care tier too low</b> — a basic unit offered a case that needs advanced life support.',
    '<b>Missing capability</b> — the unit does not carry what this case requires.',
    '<b>Shift too short</b> — the crew’s shift ends before the run could finish.',
    '<b>No estimated arrival</b> — no usable position for the unit, so no honest ETA can be given.',
])
gap(4)
H('What the engine records')
P('Every offer is a record with a state, and every attempt is instrumented: which units were considered, which '
  'were filtered and why, who was offered, who declined, how long each round took, and the statistics of the '
  'nearest units at that moment. A dispatch that failed is therefore a readable account of why, which is the '
  'only way a transport network ever improves.')
box('What it solves', 'Ambulance dispatch in most of the country is a phone tree run on memory. Rounds with a '
    'widening radius and a recorded reason for every exclusion turn it into something with a policy — and the '
    'policy is deliberately harsher on itself for the critical cases: broadcast to three, thirty seconds to '
    'answer, and no preference for the operator’s own fleet.')
SOFT()

SEC('The ambulance app', 'Built to be used in a moving vehicle')
SHOTS([('ambulance-tab-run.png', 'The run'), ('ambulance-tab-crew.png', 'The unit'),
       ('ambulance-00-landing.png', 'Queue Ambulance')], 80 * mm)
gap(6)
TBL([
    ['Feature', 'What it does'],
    ['<b>On duty / off duty</b>', 'One switch. A unit that is off duty is offered nothing, and the banner at the '
     'top of every screen says so, so a crew never discovers at the end of a quiet shift that they were '
     'invisible.'],
    ['<b>Offers</b>', 'Incoming dispatch offers take over the screen, with the triage level, the pickup, the '
     'receiving hospital and the time left to answer.'],
    ['<b>The run</b>', 'Status reported with large buttons in a fixed order — en route, on scene, transporting, '
     'arrived, handed over — sized for one hand in a vehicle on a bad road.'],
    ['<b>Live position</b>', 'Shared while on a run, which is what makes the patient’s tracking screen and '
     'the receiving hospital’s arrival estimate real.'],
    ['<b>Destination options</b>', 'The receiving hospital is chosen from facilities that can actually take the '
     'patient, with their bed position shown.'],
    ['<b>The crew’s own record</b>', 'Runs completed and average time from dispatch to on-scene — the '
     'crew’s numbers, shown to the crew.'],
], [34 * mm, W - 34 * mm])
box('What it solves', 'Field software fails on ergonomics before it fails on features. Every design decision '
    'here is the same decision: fewer, larger, higher-contrast targets, a status banner that cannot be missed, '
    'and no screen that requires reading a paragraph.')
# =====================================================  PART FOUR: THE DOCTOR
BREAK()
SEC('Part four — the doctor app', 'The clinician’s day, in one application')
P('A Nigerian doctor often works across more than one facility: a teaching hospital in the morning, a private '
  'clinic in the afternoon, locum shifts at weekends. Queue Doctor is built for that life rather than for a '
  'single employer.', Lead)
SHOTS([('doctor-tab-home.png', 'The duty screen'), ('d-queue.png', 'The live queue'),
       ('d-schedule.png', 'The schedule')], 80 * mm)
gap(6)
H('Duty status is the spine of it')
P('On duty, on a break, off duty. The status sits in a banner above every screen and decides whether patients '
  'are assigned at all. The session bar shows the clinic’s hours and where the current moment sits in '
  'them — a doctor can see at a glance whether the afternoon is recoverable.')
gap(2)
BL([
    '<b>Today at a glance</b> — patients today, pending video and home requests, and the average consultation '
    'length, which is the same figure the patients’ wait estimates are built from.',
    '<b>Open queue</b> — the single action the whole screen is built around, with the waiting count on it.',
    '<b>Quick actions</b> — book a patient in by Patient ID, chat consults, linked hospitals, the locum board.',
])
SOFT()

SEC('The live queue and the consult', 'Working through a session')
P('The queue screen is the clinician\u2019s working surface for a session: who is waiting, in what order, why '
  'they are here, and who is next. It opens on <b>today\u2019s queue</b>, with <b>upcoming</b> one tap away, '
  'and reduces the session to three counts.')
gap(2)
TBL([
    ['<b>Seen</b>', '<b>Waiting</b>', '<b>Not here yet</b>'],
    ['How many have been through, with the running average consultation length beside it \u2014 the same figure '
     'the patients\u2019 wait estimates are built from.',
     'Checked in by the front desk, in the hall now.',
     'Booked for this session and not arrived. Separating these two is what makes an empty waiting room '
     'readable: nobody booked, or everybody late.'],
], [W / 3, W / 3, W / 3])
gap(6)
P('A bar pinned to the foot of the screen says whether a consultation is running and carries the single '
  'action \u2014 call the next patient \u2014 so it is reachable with a thumb without scrolling.')
gap(2)
TBL([
    ['Action', 'What it does'],
    ['<b>Call next</b>', 'Takes the next patient by the ordering rules, rather than by whoever is standing '
     'closest to the door.'],
    ['<b>Open the consult</b>', 'The patient’s reason for the visit, medical history, allergies, previous '
     'notes and attachments, on one screen.'],
    ['<b>Write notes</b>', 'The consultation record, written during the consultation.'],
    ['<b>Prescribe</b>', 'A prescription that lands in the patient’s records immediately, and is visible '
     'to them before they reach the pharmacy.'],
    ['<b>Order labs</b>', 'A laboratory order routed to the hospital’s laboratory, which reports the '
     'result back into the same record.'],
    ['<b>Refer</b>', 'A referral to a named specialist or a specialty, carrying the history with it.'],
    ['<b>Request transport</b>', 'An ambulance for a patient who needs moving, raised from the consult screen '
     'rather than by telephone.'],
    ['<b>End the consultation</b>', 'Stamps the record, which is what feeds the median consultation length, '
     'which is what makes the next patient’s wait estimate honest.'],
], [34 * mm, W - 34 * mm])
box('What it solves', 'Clinical time is the scarcest resource in the system. Everything on this screen exists '
    'to remove a walk, a phone call or a second login from the middle of a consultation — the order goes to the '
    'laboratory, the prescription reaches the patient, and the ambulance is requested, without leaving the '
    'patient’s record.')
SOFT()

SEC('Referrals', 'The inbox that closes the loop')
SHOTS([('d-inbox.png', 'The referral inbox'), ('doctor-tab-messages.png', 'Chat consults')], 84 * mm)
gap(6)
P('A referral in Queue is a record with a state, not a letter. The sending clinician writes it from the '
  'consultation; it arrives in the receiving specialist’s inbox with the reason, the history and any '
  'attachments.')
gap(2)
TBL([
    ['The specialist can', 'What that means'],
    ['<b>Accept</b>', 'The referral becomes a booking path for the patient, who is told.'],
    ['<b>Redirect</b>', 'Send it to a colleague or another facility better placed to take it, without the '
     'patient starting again.'],
    ['<b>Request more information</b>', 'Return it to the sender with a question, rather than rejecting a '
     'referral that is merely incomplete.'],
], [44 * mm, W - 44 * mm])
box('What it solves', 'Today a referral is a sheet of paper whose onward journey nobody observes. Neither the '
    'sending clinician nor the patient learns whether it was ever read. Making it a record with a state means '
    'an unanswered referral is visible as unanswered — which is the first condition for anything being done '
    'about it.')
SOFT()

# ==============================================================  LOCUM BOARD
SEC('The locum and employment board', 'Clinical staffing, out in the open')
P('A hospital short a doctor for Saturday night rings people it already knows. A doctor looking for extra work '
  'has no list to look at. The board makes both sides of that visible to each other.', Lead)
SHOTS([('d-locum.png', 'The locum board'), ('d-hospitals.png', 'Linked hospitals and Doctor ID')], 84 * mm)
gap(6)
H('Two kinds of post')
TBL([
    ['', '<b>Locum shift</b>', '<b>Full employment</b>'],
    ['What is advertised', 'A single dated shift at a named hospital, with a start and end time.',
     'A permanent post, with a start date.'],
    ['How it is priced', 'A rate per hour. The hours are computed from the shift times — including shifts that '
     'cross midnight — and the total is derived from rate × hours, shown to both sides before anyone '
     'commits.',
     'A rate quoted per hour, with no shift arithmetic attached.'],
    ['Who posts it', 'A doctor linked to that hospital, from this same application \u2014 the board is '
     'peer-to-peer, not an employer portal.', 'The same.'],
], [26 * mm, (W - 26 * mm) / 2, (W - 26 * mm) / 2])
P('The board is scoped to the doctor\u2019s state and has two faces: <b>open to me</b>, the posts this doctor '
  'is eligible for near them, and <b>my posts</b>, the ones they have advertised. One button \u2014 post a job '
  '\u2014 sits at the foot of both.')
gap(4)
gap(6)
H('How a doctor answers')
BL([
    '<b>Accept</b> — take the shift at the rate posted.',
    '<b>Counter</b> — reply with a different rate. A counter must carry a rate; an empty counter is not a reply.',
    'The platform computes an <b>effective rate</b> for every response, so a counter-offer and an acceptance are '
    'compared on the same basis rather than by eye.',
    'Responses are ranked <b>cheapest first, then earliest</b>. Two doctors at the same rate are separated by '
    'who answered first, not by who is known to the poster.',
])
gap(4)
H('Contact details are gated')
P('A responding doctor’s phone number is not released to the hospital until that doctor is selected. The '
  'board is a place to find work, not a place to harvest the phone numbers of every doctor in a state.')
gap(3)
H('Why it is locked down at the database')
P('Row-level security is enabled on the job and response tables with <i>no</i> policies — which denies every '
  'direct read and write. Every operation goes through the platform’s own endpoints, which apply the rules '
  'above. There is no path by which a client can read the board’s responses directly.')
box('What it solves', 'Clinical staffing in Nigeria runs on personal networks, which means rates are opaque, '
    'the same few people get the work, and a hospital with a genuine gap on a Saturday night has no way to '
    'reach a doctor it has not met. Quoting rates per hour, computing the total, ranking responses on price and '
    'time, and allowing counter-offers turns an unlit market into one where both sides can see the price.')
SOFT()

SEC('Analytics, and working across hospitals', 'The doctor’s own numbers')
SHOTS([('d-analytics.png', 'Analytics'), ('d-bookin.png', 'Book a patient in by Patient ID')], 56 * mm)
gap(6)
TBL([
    ['Feature', 'What it gives the clinician'],
    ['<b>Analytics</b>', 'Patients seen over time, average consultation length, the mix of in-person, virtual '
     'and home visits, and the pattern of the week — their own figures, not a facility ranking.'],
    ['<b>Linked hospitals and Doctor ID</b>', 'Every facility the doctor practises at, in one list, with the '
     'short Doctor ID that identifies them across all of them \u2014 and that a hospital or a patient can use '
     'to find this clinician unambiguously. Switching facility does not mean switching account.'],
    ['<b>Book a patient in</b>', 'Secure a date for a patient using their Patient ID — for the patient standing '
     'in front of the doctor who needs a follow-up before they leave the room.'],
    ['<b>Schedule</b>', 'Sessions across every linked facility on one calendar, which is the only way a doctor '
     'working at three places can see a clash.'],
    ['<b>Profile and fees</b>', 'Specialty, qualifications, and the consultation fee per mode of care — the '
     'figures patients see when searching.'],
], [34 * mm, W - 34 * mm])
box('What it solves', 'The multi-facility clinician is the norm here and an edge case in most health software. '
    'One identity, one schedule and one set of numbers across every hospital is what makes the application '
    'usable for the doctors who most need the locum board.')
# ===================================================  PART FIVE: THE HOSPITAL
BREAK()
SEC('Part five — the hospital app', 'The front desk, the wards, and the day')
P('Queue Hospital is held by the people who actually run the session: the clerk at the desk, the ward clerk '
  'with the bed board, the administrator who decides which clinics open tomorrow.', Lead)
SHOTS([('hospital-00-landing.png', 'Queue Hospital'),
       ('hospital-01-signin.png', 'Staff sign-in')], 84 * mm)
gap(6)
H('The duty dashboard')
BL([
    '<b>Today</b> — the session bar for the facility, and where the current moment sits in it.',
    '<b>Three counts</b> — waiting, to approve, incoming. The whole state of the day in three numbers.',
    '<b>Doctors on duty</b> — the first three, ordered by duty status and then by how many patients are waiting '
    'for each, with a row that opens the full list. A hospital with forty doctors should not have a home screen '
    'forty rows long.',
    '<b>Today’s bookings</b>, and one button into the queue.',
])
box('What it solves', 'A front-desk clerk is interrupted every ninety seconds. Anything that needs scrolling '
    'does not get read. Three counts, three doctors and one button is the whole design argument.')
SOFT()

SEC('Bed space', 'A number that is worth something only if it is current')
P('Emergency bed space is the signal the whole emergency path depends on, and it decays. Queue treats keeping '
  'it current as an obligation of the shift rather than a page somebody might visit.', Lead)
SHOTS([('hospital-tab-home.png', 'The prompt that cannot be dismissed')], 82 * mm)
gap(6)
H('How the count is kept')
TBL([
    ['Mechanism', 'What it does'],
    ['<b>The prompt</b>', 'The application asks <i>how many emergency beds are free?</i> and will not continue '
     'until it is answered. The prompt says how long it has been since the last answer.'],
    ['<b>Free now and beds in total</b>', 'Two numbers, not one. Three free of four is a different hospital '
     'from three free of forty.'],
    ['<b>The staff choose the interval</b>', 'Ten minutes, fifteen, one hour, two, three or five. A busy '
     'emergency room sets ten; a quiet clinic sets five hours. The prompt tells the user plainly that it cannot '
     'be closed without answering, and that the remedy is a longer interval, not an escape.'],
    ['<b>Publishing</b>', 'The count goes live immediately and is what the emergency ranking reads, with its '
     'age attached.'],
], [38 * mm, W - 38 * mm])
box('What it solves', 'Every capacity dashboard ever built dies the same death: somebody has to update it, and '
    'nobody is paid to. Tying the count to a prompt the shift cannot work around — while letting the shift '
    'decide how often it appears — is the only version of this that survives contact with a real emergency '
    'room. The cost is honest: it is an interruption, and the design acknowledges that in the prompt’s own '
    'words.')
SOFT()

SEC('Walk-ins and the day’s appointments', 'Where most Nigerian outpatients actually come from')
gap(6)
TBL([
    ['Feature', 'What it does'],
    ['<b>Walk-in booking</b>', 'Registers a patient who arrived without an appointment: find them by Patient ID '
     'or create a record, choose the clinic and doctor, and put them into the queue in the walk-in band.'],
    ['<b>Approving bookings</b>', 'Bookings that need a human decision sit in a queue of their own and are '
     'approved, moved or declined — with the patient told either way.'],
    ['<b>Booking for a patient</b>', 'Staff can book on the telephone or at the counter for a patient who does '
     'not use the app, so Queue is not a service only for people with a smartphone.'],
    ['<b>The queue screen</b>', 'The live queue across the session: who is waiting, for whom, in what band, how '
     'long they have been there. Patients can be marked as emergencies, moved, or checked out.'],
    ['<b>Check-in</b>', 'The queue pass code, scanned or typed, which starts the patient’s clock.'],
], [34 * mm, W - 34 * mm])
box('What it solves', 'A platform that only serves patients who booked in advance on a smartphone serves a '
    'small minority of Nigerian outpatients. The walk-in path means the clerk can put a woman who arrived at '
    '07:00 with no phone into the same ordered queue as everyone else, and she gets the same number and the '
    'same estimate.')
SOFT()

SEC('Running the facility', 'Staff, shifts, clinics, services and the laboratory')
gap(6)
TBL([
    ['Area', 'What it covers'],
    ['<b>Staff and shifts</b>', 'Who works here and in what role — front desk, ward clerk, clinic '
     'administrator, hospital administrator, each seeing only what the role needs — and who is rostered '
     'when. The roster is also what the dispatch engine reads when it refuses to offer a run to a crew whose '
     'shift ends too soon.'],
    ['<b>Clinics and services</b>', 'The clinics the hospital runs, their hours, doctors and fees — a '
     'hospital is not one queue but several — and the services it offers, which is what a patient’s '
     'search filters against and what the emergency ranking checks for capability.'],
    ['<b>Laboratory and virtual care</b>', 'Orders raised by clinicians, their state, and results filed back '
     'against the patient’s record; and the facility’s own view of its video and home-visit requests, '
     'so virtual care is something the hospital runs rather than something its doctors do privately.'],
    ['<b>Ambulance requests and alerts</b>', 'Incoming transport requests, and alerts about ambulances on their '
     'way in — so the receiving end knows before the vehicle arrives.'],
    ['<b>Patients and analytics</b>', 'The facility’s patient list, searchable by Patient ID; and volume by '
     'clinic and specialty, waiting times, no-shows and the shape of the week.'],
    ['<b>Settings and settlement</b>', 'Facility details, opening hours, and the payment account consultations '
     'are settled into.'],
], [36 * mm, W - 36 * mm])
box('What it solves', 'The administration of a Nigerian hospital runs on paper rosters, a WhatsApp group and '
    'one person who knows everything. Keeping rosters, clinics, services and bed space in the same place as the '
    'queue means the facts the patient-facing side depends on are maintained as a by-product of running the '
    'day, not as a data-entry job nobody has time for.')
# ====================================================  PART SIX: UNDERNEATH
BREAK()
SEC('Part six — underneath', 'Privacy, consent and who can see what')
P('A health platform is a database of the most sensitive facts about a person. The protections are structural '
  'rather than promissory.', Lead)
gap(2)
TBL([
    ['Protection', 'How it works'],
    ['<b>Version-stamped consent</b>', 'Consent is recorded against the version of the terms the patient '
     'actually agreed to. When the terms change, the platform knows who has agreed to which version instead of '
     'assuming everyone agreed to the latest.'],
    ['<b>Nigerian data-protection alignment</b>', 'The consent and privacy model is written against the '
     'Nigerian data-protection regime, not retro-fitted from a European one.'],
    ['<b>Row-level security</b>', 'Access rules live in the database, so a patient’s record is unreadable '
     'to another patient even if an application has a bug. The locum tables go further: security is on with no '
     'policies at all, which denies every direct access and forces everything through the platform’s '
     'audited endpoints.'],
    ['<b>Role lookups are privileged functions</b>', 'An application never reads a staff table directly to work '
     'out what someone is allowed to do; it calls a function that answers that question. A direct read would '
     'silently return nothing and the application would guess.'],
    ['<b>The privileged key is server-only</b>', 'The credential that can bypass row-level security exists only '
     'in server code. It is never shipped to a phone.'],
    ['<b>Patient-controlled sharing</b>', 'Caregiver access is granted and revoked by the patient. Progress '
     'sharing is read-only and time-limited. Nothing is shared by default.'],
    ['<b>Gated contact details</b>', 'Phone numbers are released where a relationship requires them — a '
     'selected locum, an accepted dispatch — and not before.'],
], [40 * mm, W - 40 * mm])
SOFT()

SEC('Where it stands', 'What is built, and what comes next')
H('Built and running')
P('Everything described in this document exists in the applications and was exercised while the screenshots '
  'were taken: the four applications, the shared design system, the booking and queue model, the wait '
  'estimates, virtual care and home visits, care plans with tasks and readings, caregivers and dependents, '
  'records, prescriptions and laboratory orders, messaging, payments with wallet and per-hospital settlement, '
  'the emergency path with bed-space ranking, SOS with triage, the dispatch engine, the crew application, '
  'referrals, the locum and employment board, and the hospital’s staff, shift, clinic and service '
  'management, with the web dashboard hosting the same functions and every endpoint the applications call.')
gap(4)
H('What this document does not claim')
BL([
    'The screenshots are of seeded test data. The rules acting on it are real; the people are not.',
    'The platform is pre-launch. Wait estimates improve as a facility accumulates finished consultations, and '
    'on day one at a new hospital they fall back to the facility-wide figure.',
    'Bed-space ranking is only as good as the shift keeping the count current — which is why the prompt is '
    'built the way it is, and why the age of a count is always shown beside it.',
])
gap(4)
H('The argument in one paragraph')
P('Queue is not trying to be a better appointment book. The appointment is the easy part, and a dozen products '
  'do it. What is missing in Nigerian outpatient care is everything around the appointment: a queue the patient '
  'can see, a bed count an ambulance can trust, a referral that cannot vanish, a care plan that continues after '
  'the patient leaves, and a staffing market that is not a phone tree. Each of those is a separate feature in '
  'this document, and each one exists because the thing it replaces fails in a specific, observable way.', Lead)
gap(8)
S.append(HR())
gap(6)
P('Prepared from the running applications. Screenshots were captured from the patient, doctor, hospital and '
  'ambulance applications signed in as seeded test accounts against the live API; the data shown is test data '
  'created for this document, not real patients.', Note)

# ------------------------------------------------------------------ build --
OUT = os.environ.get('QUEUE_PDF_OUT', OUT)
doc = BaseDocTemplate(OUT, pagesize=A4, leftMargin=M, rightMargin=M, topMargin=M, bottomMargin=M,
                      title='Queue — an introduction', author='Queue', subject='Platform introduction')
frame = Frame(M, M, PW - 2 * M, PH - 2 * M, id='f', leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
doc.addPageTemplates([
    PageTemplate(id='cover', frames=[frame], onPage=cover),
    PageTemplate(id='body', frames=[frame], onPage=chrome),
])
doc.build(S)
print('WROTE', OUT, os.path.getsize(OUT), 'bytes')
