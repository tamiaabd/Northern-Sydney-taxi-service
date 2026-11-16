# Airport Taxi shared admin integration — 23 October 2026

Airport Taxi (`D:/Private/Websites/airport_taxi`) now targets this repository's
`silver-texi` business backend with the `airport_taxi` tag. Its own project remains
`airport-taxi-844c4` for Hosting, public content and browser analytics. It has no
local admin panels; `/admin` and legacy deep links redirect to the shared portal.

The synchronized browser/server registries add `settings/fare_airport_taxi`,
Airport Taxi booking badges, fare/booking/message filters, call-booking choices
and notification-recipient subscriptions. Existing website fares are unchanged.
The create-only seed script accepts `--website=airport_taxi --project=silver-texi`;
it was not run. Runtime defaults work when its fare document is absent.

APP_BASE_URL_AIRPORT_TAXI defaults to https://airporttaxisydney.com and is set in
functions/.env.silver-texi. Return and cancel links use the stored website ID.
Airport Taxi email and SMS use its registered name and the approved shared inbox.
All three driver-settled payment methods are supported, including
`pay_card_to_driver`; card-to-driver counts as driver payment rather than online
payment or Cabcharge. Existing Northern and Silver Cab notifications retain
their respective branding. Tags never authorize admin access.

The shared App Check key now includes the four Airport Taxi domains; all existing
domains were retained. Server contact CORS includes those same HTTPS origins.
No historical data was migrated and no recipient subscriptions were changed.
The approved inbox remains the email fallback for Airport Taxi.

Validation: 305 tests pass, plus typecheck, lint, Functions build, production build
and registry parity with Airport Taxi. Airport Taxi also passes its 207 tests and
5 Firestore emulator tests. Silver Cab's customized public registry remains
unchanged; it is not a byte-identical shared-backend mirror.

Released on 23 October 2026: all 25 shared Functions and this admin's Hosting
are live. Airport Taxi's website, restrictive rules and six analytics Functions
are live. Twelve obsolete local intake/admin Functions were retired; eight
historical processors remain for two pending bookings and one queued SMS.
No historical records, users or active secrets were deleted or migrated. See
Airport Taxi's `docs/shared-admin-release-2026-10-23.md` for the live checks and
retirement details.
