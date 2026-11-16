# Airport Taxi email credential routing

Airport Taxi's public inbox and sender are `book@airporttaxisydney.com`.
On 26 October 2026, shared booking logs showed Resend rejecting this sender
because the shared Northern/Silver Cab credential cannot send for that domain.

`functions/src/booking-email-client.ts` selects and caches a Resend client by
website. Airport Taxi uses `RESEND_API_KEY_AIRPORT_TAXI`; all other and legacy
bookings retain `RESEND_API_KEY`. The dedicated secret reuses Airport Taxi's
existing approved, domain-restricted sending key, securely installed as version
1 in `silver-texi`. No credentials appear in source or this audit.

All five email-capable functions bind both secrets: `createBookingCheckout`,
`attachBookingContact`, `updateBookingEta`, `updateBookingTaxi`, and
`updateBookingStatus`. The dedicated key is an active dependency in
`scripts/lib/firebase-cost-policy.mjs`.

The existing Airport Taxi fallback admin destination is its official inbox.
Configured Northern/Silver Cab recipients and their website subscriptions were
not changed. Historical booking records remain in place. No historical customer
messages were resent.

29 routing/recipient/website tests, the Functions build, changed-file lint,
four-copy website registry parity and six cost-policy tests passed. The
dedicated credential accepted a request to Resend's delivery simulator from the
official Airport Taxi sender, without passenger data. Hostinger MX records are
present; real mailbox delivery requires a separate inbox test.

All five Functions were successfully updated using `npm run deploy:functions`
with explicit function targets. Production readback reports all five ACTIVE
and bound to dedicated secret version 1 as well as existing shared version 1.
The owner was asked to authorize a real test email to the official admin
inbox. That inbox test is distinct from the completed provider simulation.

The owner subsequently approved one real inbox test. The deployed dedicated
credential sent `Airport Taxi email delivery test` to
`book@airporttaxisydney.com`; Resend accepted it with provider ID
`01a17950-a613-7381-b907-e37c7a47aac8`. The body stated that no booking was
created. No passenger data was sent. Hostinger receipt remains unconfirmed:
webmail requires a login and its delivery log had not yet listed this test.
