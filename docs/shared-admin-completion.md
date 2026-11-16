> Release update (2026-09-08): the approved classification policy is now explicit tags only. Missing or invalid website IDs remain Unspecified regardless of timestamp. The legacy cutoff stays empty and no booking backfill is performed. The updated release guard requires this mode and registry parity; earlier instructions requiring a cutover timestamp below are superseded. See shared-admin-label-release.md for this release.

# Shared admin completion audit ? 2026-09-08

## Implemented

- Silver Cab `/admin` redirects to the shared portal. `/admin/content` and
  `/admin/analytics` remain local, with local Auth, an admin document listener and
  permission-aware analytics access. Server rules/callables remain authoritative.
- The shared portal links to both local panels on desktop and mobile.
- The content editor saves normalized content to Silver Cab's own Firestore.
  Managed passages remain code-controlled. The editor explains that static HTML,
  headings and metadata need code changes plus rebuild/deploy. Loading failures
  cannot expose a default draft that could overwrite remote content.
- Local analytics warns that shared-backend bookings and payment outcomes are
  absent; local historical totals and conversion rates are incomplete after cutover.
- Both sites have contact forms, with App Check initialization before the callable,
  an immediate duplicate-submit lock, preserved text on failure and readable errors.
- Server validation, CORS allowlisting and the transactional hourly rate limit remain
  active independently of App Check. No historical data was changed or backfilled.

## Cutoff: still requires the real release instant

`WEBSITE_TAGGING_CUTOFF_ISO` is empty, not a guessed timestamp. Untagged records
remain Unspecified until a real cutoff is confirmed. Invalid tags and missing or
nonfinite timestamps never imply Northern; valid explicit tags always win.
The timezone-aware cutoff must be the actual instant Silver Cab began writing to
`silver-texi`, not the first observed record or the day this code was edited.

Set the same confirmed value in these three copies:

- Silver Cab: `src/features/websites/websites.ts`
- Shared repository: `src/features/websites/websites.ts`
- Shared repository: `functions/src/websites.ts`

The optional backfill imports the compiled server registry and refuses an empty or
mismatched cutoff. Build Functions after changing it. Do not run a write backfill
as part of this release.

Hosting predeploy hooks in both repositories and the shared Functions predeploy
hook reject an unconfirmed cutoff. Builds and unit tests can still run. To check
cross-repository parity from Silver Cab:

```powershell
npm run verify:shared-rollout -- "--other-repo=D:/Flutter/flutter projects/booking_website"
# Add --require-cutoff when preparing the release. It currently fails intentionally.
```

## App Check: configured, enforcement not released

Authenticated read-only inspection confirmed the shared `submitContactMessage`
function was not present among deployed Functions at audit time. Thus there is no
live contact-function enforcement setting to report; source configuration remains
`MESSAGES_REQUIRE_APP_CHECK=false` in `functions/.env.silver-texi`.

Configured in `silver-texi` during this audit:

- Enabled Firebase App Check and reCAPTCHA Enterprise APIs; enabled the API Keys
  API for the configuration audit.
- Created the score-based key `Shared taxi websites App Check` with domain checks
  enabled; registered it on shared web app
  `1:915294689990:web:dfe3fb67db01142142d5c7`.
- Verified the registration by reading it back: token TTL 3600 seconds, default
  minimum score 0.5.
- Set Silver Cab's `NEXT_PUBLIC_SHARED_FIREBASE_APP_CHECK_SITE_KEY` and Northern's
  `NEXT_PUBLIC_FIREBASE_APP_CHECK_SITE_KEY` in their respective ignored `.env.local`
  files. Northern uses its default Firebase app, which already is the shared
  project; Silver Cab uses the named shared app. No debug tokens were created.

Hosting API inspection confirmed Northern's custom root and www domains (www
redirects to the root), and no custom domain for Silver Cab. The key covers:

- northernsilvertaxisydney.com.au
- www.northernsilvertaxisydney.com.au
- silver-texi.web.app
- silver-texi.firebaseapp.com
- silver-cab-sydney-2026.web.app
- silver-cab-sydney-2026.firebaseapp.com

Localhost is deliberately not allowed by the production key. Use isolated test
configuration and the documented Firebase debug provider for local token testing;
never deploy a debug provider/token in production.

## Remaining production release steps

1. Confirm the actual cutover instant and synchronize the three registries. Verify
   parity with `--require-cutoff`. Inspect any earlier releases if Silver Cab has
   already sent bookings to the shared project; do not infer the date from this audit.
2. Browser API key audit passed: the exact key configured in Silver Cab was
   matched to the shared Firebase browser key. It permits the App Check API and
   has no HTTP-referrer restrictions blocking either site. No key restrictions
   were changed. Recheck if the configured browser key changes before release.
3. Deploy the shared rules/indexes and relevant Functions for the initial shared
   integration, including `submitContactMessage` and `updateMessageState`, with
   `MESSAGES_REQUIRE_APP_CHECK=false`. Existing integration release instructions
   cover the related booking/fare prerequisites; the new contact function alone
   does not complete the earlier integration.
4. Rebuild and deploy Northern/shared portal and Silver Cab with their configured
   site keys. Check local panel URLs by direct navigation and refresh. Sign in
   with an existing Silver Cab admin to verify content persistence and live reports.
5. Verify valid App Check tokens and acknowledged contact submissions from both
   production websites using explicitly authorized test enquiries. Inspect
   sanitized callable verification logs. Confirm rejection and customer retry UX
   in an isolated enforcement-on environment before changing production.
6. Only after both deployed clients pass, change
   `MESSAGES_REQUIRE_APP_CHECK=true` in shared Functions configuration and deploy
   `submitContactMessage`. Inspect effective deployed configuration and valid-client
   success again; never enable enforcement based solely on registration.
7. If valid customers are rejected, restore `false` and redeploy the same callable.
   Keep validation and rate limiting enabled; do not bypass tokens client-side.

No Hosting, Functions, rules or indexes were deployed by this audit. No production
messages were submitted. Console configuration is complete; end-to-end production
verification and enforcement remain pending the release prerequisites above.

References:
- https://firebase.google.com/docs/app-check/web/recaptcha-enterprise-provider
- https://firebase.google.com/docs/app-check/cloud-functions

## Validation results

- Silver Cab: 150 unit/component tests passed (including the 2 Firebase project
  isolation tests). Shared repository: 173 unit/component tests passed.
- Firestore emulator: 5 Silver Cab and 6 shared rules tests passed, including
  content writes and inbox restrictions. The JDK on the default PATH is Java 8;
  tests used the installed Android Studio JBR 21 via process-local JAVA_HOME/PATH.
- Shared contact HTTP emulator checks passed with enforcement both false and true:
  missing/invalid tokens rejected when required, both origins accepted, validation
  enforced, server-owned fields protected, and parallel submissions capped at 8.
  App Check token verification was stubbed only inside the isolated emulator test;
  this does not prove production reCAPTCHA attestation.
- Both production frontend builds, both Functions builds, type checks, analytics
  index/rules verification and privacy checks passed.
- Silver Cab lint and targeted lint on changed shared files passed. Full shared
  lint still reports the pre-existing `react-hooks/set-state-in-effect` error at
  `src/features/booking/components/steps.tsx:321` and an unrelated ARIA warning at
  line 946. This audit does not change the booking-step behavior.
- All three registry copies match. The release guard correctly rejects the empty
  cutoff. Static admin pages are exported with noindex; only `/admin` has a refresh
  redirect, and admin URLs are excluded from the public sitemap.
- Browser verification reached the signed-out Content and Analytics pages locally
  by navigation and refresh (HTTP 200); protected controls were absent. Authenticated live saves/reports require an
  existing Silver Cab admin session and remain a release smoke check.

Run the contact HTTP checks in the shared repository with
`npm run test:contact:emulator` after building Functions. These tests refuse to run
without a local Firestore emulator and use only demo project IDs.
