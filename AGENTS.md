# Project instructions

## Persistent user preference: "admin" means the shared portal

When the user says "admin", "admin page", "admin dashboard", "admin panel",
"mutual admin", or asks for an admin change without naming a specific local
panel, they mean the shared administration portal for Silver Cab, Northern Silver Taxi and Airport Taxi:

- Portal: https://silver-texi.web.app/admin
- Implementation repository: `D:/Flutter/flutter projects/booking_website`
- Shared Firebase project: `silver-texi`

Treat that shared portal as the default target for admin UI, navigation,
bookings, fares, messages, and other general admin requests. Inspect and change
its implementation in the shared repository, even when the current workspace
is the Silver Cab website. Do not interpret a generic admin request as a request
to recreate or modify a separate full Silver Cab admin dashboard. Do not ask the
user to clarify this established preference on each request.

## Silver Cab's local panels are explicit exceptions

Silver Cab's website repository is
`D:/asad/websites/Silver Cab/silver_cad_website`.
Its `/admin` route redirects to the shared portal. Two specialized panels are
linked from the shared portal but remain in Silver Cab's own repository:

- Content: https://silver-cab-sydney-2026.web.app/admin/content
- Analytics: https://silver-cab-sydney-2026.web.app/admin/analytics

Target those local panels when the user specifically names Silver Cab's local
Content/editor or Analytics panel, or provides its exact URL/file. They use
Silver Cab's own Firebase project, `silver-cab-sydney-2026`, and local admin
authorization. Their presence does not change the default meaning of "admin".
Preserve the shared portal links and the `/admin` redirect.

For architecture and release status, read `docs/shared-admin-integration.md`
and `docs/shared-admin-completion.md`. This preference records the intended
admin target; consult those documents and current state for deployment status.

## Airport Taxi integration

Airport Taxi's repository is `D:/Private/Websites/airport_taxi`, hosted in
`airport-taxi-844c4` at https://airporttaxisydney.com. Its business backend is
`silver-texi`, with website ID `airport_taxi` and fares in
`settings/fare_airport_taxi`. Its `/admin` redirects here; it has no local
admin panels. Preserve all three sites' separate fares, branding and checkout
return origins. Do not migrate historical data.
