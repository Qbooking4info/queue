import { NextRequest, NextResponse } from 'next/server'
import { AUTH_CORS_HEADERS, corsOptions } from '@/lib/cors'
import { createAdminClient } from '@/lib/supabase/admin'
import { getServerUser } from '@/lib/supabase/auth-server'
import { Errors } from '@/lib/api-error'
import { resolveAppointmentFee } from '@/lib/fees'
import { paystackConfigured, initializeTransaction, buildReference, type PaystackChannel } from '@/lib/paystack'
import { paymentsTestMode, buildTestReference } from '@/lib/payments-test-mode'
import { settlePaidAppointment } from '@/lib/payments-settle'

// Called cross-origin by the Expo apps. Every request they send carries an
// Authorization header, which is not CORS-safelisted, so even a GET triggers a
// preflight OPTIONS -- and a preflight that comes back without the Allow-*
// headers fails the real request before it is ever sent. The app sees a bare
// "Failed to fetch" with no status and no server log, which is indistinguishable
// from the network being down.
export async function OPTIONS() {
  return corsOptions()
}

/**
 * The rail the patient chose in the app, translated to Paystack's name for it.
 *
 * The app offers Queue wallet, card, bank transfer and USSD. Wallet never
 * reaches this route -- it is settled internally by /api/wallet/pay -- so the
 * other three are what matter here, and passing one lands the patient on that
 * tab of the checkout instead of making them choose a second time.
 *
 * Returning undefined (unknown method, or HMO, which has no online rail) leaves
 * Paystack to show every channel the account has enabled, which is the right
 * default: a channel the account has NOT enabled would otherwise strand the
 * patient on a checkout page with no way to pay.
 */
function channelsFor(method: string | null | undefined): PaystackChannel[] | undefined {
  switch (method) {
    case 'card':     return ['card']
    // Paystack's dedicated-account rail is 'bank_transfer'; 'bank' is the older
    // direct bank-account debit. Offering both means a patient who picked
    // "Bank Transfer" gets whichever one this merchant account supports.
    case 'transfer': return ['bank_transfer', 'bank']
    case 'ussd':     return ['ussd']
    default:         return undefined
  }
}

function withCors(res: NextResponse) {
  for (const [k, v] of Object.entries(AUTH_CORS_HEADERS)) res.headers.set(k, v)
  return res
}

export async function POST(req: NextRequest) {
  return withCors(await handlePOST(req))
}


/**
 * POST /api/payments/initialize   { appointmentId }
 *
 * Starts a Paystack transaction for an appointment and returns a checkout URL.
 *
 * The request body carries ONLY an appointment id. The amount is resolved from
 * the database — accepting an amount from the client would let a patient pay ₦1
 * for a ₦20,500 consultation, and the webhook would confirm it.
 */
async function handlePOST(req: NextRequest) {
  const body = await req.json().catch(() => ({})) as {
    appointmentId?: string
    acceptsSettledWithoutProcessor?: boolean
  }

  // Test mode needs BOTH: no processor configured (see lib/payments-test-mode.ts)
  // and a client that understands a settled-without-checkout reply. An older app
  // build would take the success, find no authorizationUrl, and report a failure
  // for a payment that had actually gone through -- so those clients keep the
  // old 503, which they already handle as "pay at the hospital".
  const testMode = paymentsTestMode() && body.acceptsSettledWithoutProcessor === true

  if (!paystackConfigured() && !testMode) {
    // Explicit rather than a 500: payment is off until keys are configured, and
    // the app should show "pay at the hospital" rather than a broken button.
    return NextResponse.json(
      { error: 'Online payment is not enabled', code: 'PAYMENTS_DISABLED' },
      { status: 503 },
    )
  }

  const user = await getServerUser(req)
  if (!user) return Errors.unauthenticated()

  const { appointmentId } = body
  if (!appointmentId) return Errors.validation('appointmentId is required')

  const db = createAdminClient()

  const { data: caller } = await db.from('users').select('id, email').eq('auth_id', user.id).single()
  if (!caller) return Errors.notFound('User')

  // Paystack requires a deliverable email — it is the receipt destination and
  // the transaction's identity. Checked here so a missing or malformed address
  // gives a fixable message instead of a generic "could not start the payment"
  // from deep inside the provider call.
  // Not required in test mode: nothing is sent anywhere, so a patient without
  // an email on file would be blocked from a payment that has no recipient.
  const email = (caller.email ?? user.email ?? '').trim()
  if (!testMode && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return Errors.validation('A valid email address is required to pay. Add one to your profile and try again.')
  }

  const resolved = await resolveAppointmentFee(db, appointmentId)
  if (!resolved) return Errors.notFound('Appointment')

  // Only the patient on the booking, or their active caretaker, may pay for it --
  // a linked dependent's booking has the DEPENDENT'S OWN id as patient_id (see
  // 20260827000001_dependent_account_linking.sql), so "caretaker always pays"
  // needs this explicit check rather than relying on patient_id === caller.id.
  if (resolved.patientId && resolved.patientId !== caller.id) {
    const { data: link } = await db.from('dependent_links')
      .select('id')
      .eq('caretaker_id', caller.id)
      .eq('dependent_id', resolved.patientId)
      .eq('status', 'active')
      .maybeSingle()
    if (!link) return Errors.forbidden('This booking belongs to another patient')
  }

  const { data: appt } = await db
    .from('appointments').select('status, booking_ref, payment_method').eq('id', appointmentId).single()
  if (!appt) return Errors.notFound('Appointment')
  if (['cancelled', 'completed', 'no_show'].includes(appt.status)) {
    return Errors.validation(`Cannot pay for a ${appt.status} appointment`)
  }

  // Don't start a second transaction for an appointment already paid. Success rows
  // only: mixing in pending rows made .maybeSingle() error as soon as a second row
  // existed, which returned null and skipped this check entirely. (A charge that
  // still lands twice is credited to the wallet by the webhook.)
  const { data: paid } = await db
    .from('payments')
    .select('id')
    .eq('appointment_id', appointmentId)
    .eq('status', 'success')
    .limit(1)

  if (paid?.length) {
    return NextResponse.json({ alreadyPaid: true })
  }

  // ── test mode ───────────────────────────────────────────────────────────────
  // Every check above still ran: the booking exists, it is live, the caller is
  // the patient or their active caretaker, and the fee came from the database.
  // Only the processor is absent, so the row is written as settled and the
  // booking is confirmed exactly as a real payment would confirm it. See
  // lib/payments-test-mode.ts for why this cannot be reached once a Paystack
  // key is configured.
  //
  // The hospital subaccount is deliberately NOT required here. No money moves,
  // so there is no revenue to misdirect -- and requiring it would mean no
  // hospital in the database could be paid at all, which is the state that made
  // this unreachable in the first place.
  if (testMode) {
    const reference = buildTestReference(appointmentId)
    const now = new Date().toISOString()
    const { fee } = resolved

    const { error: testInsertErr } = await db.from('payments').insert({
      appointment_id: appointmentId,
      patient_id: caller.id,
      hospital_id: resolved.hospitalId,
      amount: fee.total,
      platform_fee: fee.platformFee,
      hospital_payout: fee.hospitalPayout,
      currency: 'NGN',
      status: 'success',
      paystack_ref: reference,
      paid_at: now,
      verified_at: now,
      // method stays NULL: no instrument was used. The CHECK on that column has
      // no value meaning "none", and inventing one would record a fiction.
      webhook_event: 'test-mode.auto-settled',
      metadata: {
        booking_ref: appt.booking_ref,
        simulated: true,
        simulated_reason: 'No payment processor configured; auto-settled for testing',
      },
    } as never)
    if (testInsertErr) return Errors.internal(testInsertErr.message)

    await settlePaidAppointment(db, appointmentId, {
      title: 'Payment received',
      body: 'Your payment has been received and your booking is confirmed.',
    })

    console.warn('[payments] TEST MODE auto-settled', reference, `${fee.total} NGN`)

    return NextResponse.json({
      simulated: true,
      status: 'success',
      reference,
      amount: fee.total,
      breakdown: fee,
    })
  }

  const { data: hospital } = await db
    .from('hospitals')
    .select('paystack_subaccount_code')
    .eq('id', resolved.hospitalId)
    .single()

  const subaccount = (hospital as { paystack_subaccount_code: string | null } | null)?.paystack_subaccount_code ?? null
  if (!subaccount) {
    // Failing closed on purpose. Without a subaccount the hospital's share would
    // settle into Queue's balance, which turns a booking platform into a holder
    // of someone else's revenue. Better to keep this hospital on pay-at-desk.
    return NextResponse.json(
      { error: 'This hospital has not set up online payments yet', code: 'HOSPITAL_NOT_ONBOARDED' },
      { status: 503 },
    )
  }

  const reference = buildReference(appointmentId)
  const { fee } = resolved

  // Record the intent BEFORE calling Paystack. If initialize succeeds and we
  // crash before writing, the webhook arrives with a reference we've never seen
  // and cannot attribute.
  const { error: insertErr } = await db.from('payments').insert({
    appointment_id: appointmentId,
    patient_id: caller.id,
    hospital_id: resolved.hospitalId,
    amount: fee.total,
    platform_fee: fee.platformFee,
    hospital_payout: fee.hospitalPayout,
    currency: 'NGN',
    status: 'pending',
    paystack_ref: reference,
    // method is left NULL: the channel the patient actually uses is unknown
    // until the charge succeeds, and writing a placeholder conflates the
    // processor with the instrument.
    metadata: { booking_ref: appt.booking_ref },
  } as never)
  if (insertErr) return Errors.internal(insertErr.message)

  try {
    const result = await initializeTransaction({
      email,
      amountKobo: fee.totalKobo,
      reference,
      subaccount,
      platformFeeKobo: fee.platformFee * 100,
      callbackUrl: process.env.NEXT_PUBLIC_SITE_URL
        ? `${process.env.NEXT_PUBLIC_SITE_URL}/payment/complete`
        : undefined,
      metadata: { appointment_id: appointmentId, booking_ref: appt.booking_ref },
      channels: channelsFor((appt as { payment_method?: string | null }).payment_method),
    })

    await db.from('payments')
      .update({ paystack_access_code: result.access_code } as never)
      .eq('paystack_ref', reference)

    return NextResponse.json({
      authorizationUrl: result.authorization_url,
      reference: result.reference,
      amount: fee.total,
      breakdown: fee,
    })
  } catch (err) {
    await db.from('payments')
      .update({ status: 'failed', failure_reason: err instanceof Error ? err.message : String(err) } as never)
      .eq('paystack_ref', reference)
    // Paystack's messages are user-safe and specific ("Invalid Email Address
    // Passed", "Subaccount not found"). Swallowing them turned every failure
    // into an unactionable "could not start the payment".
    const reason = err instanceof Error ? err.message : 'Could not start the payment'
    console.error('[payments] initialize failed', reference, reason)
    return NextResponse.json({ error: reason, code: 'PAYSTACK_ERROR' }, { status: 502 })
  }
}
