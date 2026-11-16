# Firebase cost controls

Applies only to `silver-texi` and `silver-cab-sydney-2026`. Existing customer booking APIs and the shared admin portal are preserved. Keep Blaze; other projects on the billing account are outside this cleanup.

## Deployment

Ordinary `firebase deploy` runs successful-deployment cleanup hooks. Hosting sets the minimum retention and deletes superseded live versions and abandoned failed uploads. All channels' current content and unfinished deployments are protected. Functions cleanup preserves traffic-bearing/tagged/pending revisions and destroys only obsolete known secret versions, retaining any staged newest replacement. API failures stop cleanup rather than guessing references. Management writes are paced below Cloud Run limits; rate-limited revision deletion rechecks current traffic before retrying. Logs never include authentication tokens or secret values.

Request functions have zero warm instances and a maximum of five. `analyticsMaintenance` has zero warm instances, one maximum instance, fractional CPU, 256 MiB and a nine-minute timeout.

For read-only inspection, use `npm run cost:audit -- --project=PROJECT_ID`. Check cleanup safety with `npm run test:cost-policy`. Local authentication uses the existing Firebase CLI login; with multiple logins, set `FIREBASE_ACCOUNT` to the deployer's account. CI supports `GOOGLE_APPLICATION_CREDENTIALS` through gcloud application-default authentication. Hook project identity comes from Firebase's `GCLOUD_PROJECT`; every mutation is limited to the approved taxi project.

## Maintenance

One scheduler job per project runs every fifteen minutes. Independent durable leases in `analyticsMaintenanceState` protect duplicate invocations; five task-state documents retain completion keys without accumulating per-execution records. Heartbeat and attribution retries run each tick; report checks run hourly; reconciliation runs after 03:15 Sydney time; expired-data cleanup after 04:15. Failed work retries on a subsequent tick. Daily progress survives midnight and recovers missed periods in order within the existing ninety-day retention window; a state-read failure defers daily work rather than overwriting progress. Existing dashboard health timestamps and report responses remain compatible. Daily keys use Sydney dates; hourly keys use UTC hours so daylight-saving repetition remains distinguishable.

## One-time retirement

Deploy the new maintenance functions first and verify a completed heartbeat. During this staged migration only, `FIREBASE_COST_STAGED_ROLLOUT=1` defers automatic cleanup. After deploying all remaining functions, delete old scheduled functions and their scheduler definitions, then unset that variable and run final cleanup with `--all --apply --retire-unused`. Do not leave cleanup deferred after rollout.

Silver Cab's local Functions entry point is analytics-only; pricing calculations used by its browser remain available. Its legacy booking/payment/SMS functions are retired only after verifying empty local bookings/SMS collections and routing to the shared backend. The shared live Stripe webhook remains unchanged. Unused legacy keys can be destroyed once references are absent; disabled secret versions still incur storage charges. Unknown secrets are preserved, except the specifically verified accidental test-key-named artifact during this one-time retirement.

## Android gateway

The companion `booking_sms_gateway` app uses one non-overlapping timer. It polls immediately, then after idle cycles waits 15, 30, and 60 seconds, capped at 60. Work resets idle backoff, queued jobs retain four-second send spacing, and offline retries also cap at 60. No claim requests are made while signed out. Persisted carrier acceptance and acknowledgement retry prevent duplicate SMS submissions.

The dashboard's existing refresh reads local job history; it does not poll Firebase. Install the rebuilt ARM64 APK to realize polling savings. Existing Android permissions and signing setup are unchanged.


## Verified rollout ? 8 October 2026

- Northern: 25 active Functions, one scheduler job, five active secret versions.
- Silver Cab: four active analytics Functions, one scheduler job, one active secret version. The sixteen unused local booking/payment/SMS Functions were removed after confirming empty local bookings/SMS collections, shared client routing, and the shared live Stripe webhook.
- Every request Function has zero warm instances and a maximum of five; maintenance is limited to one fractional-CPU instance. The replacement worker completed its five independent tasks, and the final recovery version was deployed successfully.
- Historical inactive Cloud Run revisions were removed, including 554 from Northern. Each service now retains its current serving revision. Final audits report zero obsolete revisions or known secret versions.
- Sixteen obsolete secret versions were destroyed across the two projects. Active credentials and any future staged replacement are protected by reference checks.
- Hosting retained-release settings read back as one, with one finalized current version per site. Eighty-four prior Northern releases and thirteen prior Silver Cab releases were deleted; abandoned failed uploads are also cleaned. Current admin pages and sampled current assets returned HTTP 200.
- Website production builds, type checks, booking/analytics regression tests, maintenance recovery tests, cleanup-policy tests, and Firestore permission tests passed. The SMS app's eleven tests passed; analysis reported only nine existing informational style hints.
- ARM64 APK 1.0.2+3 was built using the existing signing configuration. No USB phone was connected, so installing the APK, starting Gateway mode, and observing reduced polling on the phone remain manual steps. Installation instructions are beside the APK in INSTALL.txt.

The scope remains these two taxi projects. Other billing-account projects and already-incurred charges are unchanged.
