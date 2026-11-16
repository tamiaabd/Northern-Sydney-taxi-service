> Badge follow-up (2026-09-08): only stored websiteId=silver_cab displays a website badge. Northern, missing and invalid tags render nothing in booking lists, details and history. Stored classification, filters and Call booking labels remain unchanged. This supersedes the original badge-display behavior recorded below. The follow-up was deployed to shared Hosting only; 19 targeted tests, lint, typecheck and production build passed. Live checks at 1440 and 390 pixels confirmed unwanted badges are absent from bookings and history, with no horizontal overflow. No backend, data or Silver Cab Hosting changes were made for this follow-up.

# Shared admin website-label release - 2026-09-08

## Approved behavior

Website origin is classified only from valid stored websiteId values. Silver Cab is blue, Northern Silver Taxi neutral, missing/invalid values Unspecified. Call booking remains independent. Queue and history use the same badge, with a larger badge in the detail header. Long passenger names truncate independently of labels. No historical booking records were changed.

The explicit_tags_only registry mode and empty legacy cutoff are synchronized across both browsers and shared Functions. The release guard requires this mode and identical registries rather than guessing a cutover timestamp.

## Release isolation

Prepared from each repository HEAD with only the shared-integration changes applied, under D:/codex-releases/shared-admin-20260908/{shared,silver}. Existing uncommitted work remains intact. Northern booking-form redesign edits and the Silver Cab public visual refresh are excluded. Silver Cab includes shared booking/fare routing, explicit submission tags, shared contact form and local-admin compatibility only.

The Silver Cab fare document did not exist. Its former local settings/fare document also did not exist, so fare_silver_cab was initialized with the existing Silver Cab application defaults. Northern settings/fare was not modified. Contact App Check enforcement remains false. The deployed Northern APP_BASE_URL was read and preserved as https://silver-texi.web.app.

## Validation

- Isolated shared release: 177 tests passed, 6 skipped; lint, typecheck, production build and bundle guard passed.
- Silver compatibility release: 142 tests passed, 4 skipped; production build, typecheck and bundle guard passed. Existing booking-form lint error (set-state-in-effect) and ARIA warning remain outside this release.
- Shared Firestore emulator checks passed (6 rules tests); contact HTTP emulator checks passed with enforcement false and true, including both origins, validation, protected fields and concurrent rate limiting.
- Actual shared workspace label/registry/integration subset: 34 tests passed. Cross-repository registry parity passed.
- No real bookings, payments, messages or dispatch updates submitted for testing.

## Rollback records

Before release, Hosting versions were silver-texi/versions/afeb4399e0d8b583 and silver-cab-sydney-2026/versions/8fd45d5334a4a3a1. Full release names, Function revisions and immutable source generations are in the local temporary file shared-admin-before-release.json. The previous Function source bundle is shared-functions-before.zip; rules release metadata is shared-admin-rules-before.json. Keep those artifacts until the release is accepted. Restore the prior Hosting version or relevant prior Function source if rollback is required; do not backfill bookings.

## Deployment status

Completed. Shared Firestore rules deployed and all three new indexes are READY. Seven shared Functions deployed and verified ACTIVE: previewBookingPayment, createBookingCheckout, retryBookingCheckout, updateFareSettings, createCallBookingWithSms, submitContactMessage, updateMessageState. Contact enforcement remains false.

Hosting releases:
- Shared portal: 6e930520638f863e, 2026-09-08T10:28:38.346Z.
- Silver Cab compatibility: e82af129ba0c7274, 2026-09-08T10:24:41.662Z.

Fetched live admin HTML matches the isolated build byte-for-byte for both sites. Signed-in production checks confirmed list/detail/history labels, independent call-booking labels, Silver Cab filtering and empty-state handling, long-name truncation, and no horizontal overflow at 390 and 1440 pixels. The pending navigation update had hidden History behind a fixed item count; the release now includes all desktop destinations except the separately rendered Profile shortcut, and active links match exact routes.

The recent existing records have no websiteId and correctly remain Unspecified. No new real booking was created to test the positive live tag path; both brands are covered by component tests and deployed submission tagging. Silver Cab Content and Analytics pages reached the expected separate-account sign-in screen; no content was saved. Silver Cab /admin redirects to the shared portal. The original public visual refresh remains local and was not published.
