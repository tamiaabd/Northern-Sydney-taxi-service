> Cost-control update: separate heartbeat, canary, attribution retry, reconciliation and cleanup triggers are replaced by one `analyticsMaintenance` scheduler. See [firebase-cost-controls.md](firebase-cost-controls.md). Monitor the consolidated function and existing health timestamps; do not redeploy retired scheduler exports.

# Admin analytics operations

This release adds consent-aware first-party analytics without changing Stripe Checkout or the existing booking, dispatch, and fare workflows. It does not deploy anything, enable App Check, change production admin records, or run a write backfill.

## Architecture and data flow

1. The v2 consent UI stores separate Website analytics and Advertising measurement choices. The legacy advertising value never authorizes v2 analytics.
2. After analytics consent, the browser creates a random session identifier in session storage. It rotates after 30 minutes of inactivity. Only allowlisted events and fixed attribution categories enter a safe queue.
3. `ingestAnalyticsBatch` validates App Check when enabled, UUIDs, exact fields, enums, timestamps, payload size, quotas, batch identity, and event identity. It updates per-session contributions and Sydney cohort-day rollups transactionally.
4. `createBookingCheckout` writes authoritative request and payment-selection/start events in the booking batch. The browser session is an optional attribution candidate and is not stored on the visible booking.
5. Verified Stripe webhooks add capture, payment-failure, and successful partial-refund events. Checkout completion is not treated as capture. Event and refund identifiers make retries idempotent.
6. Pending attribution retries for 24 hours. Operational results never wait for attribution and are never removed when linking fails.
7. Admin callable reports combine operational event-date totals with separate consented cohort reports. All rates are returned by the backend.

## Firestore collections

All collections below are backend-only and directly denied by Firestore Rules.

| Collection | Purpose | Retention |
|---|---|---|
| `analyticsSessions` | Valid v2 consented pseudonymous sessions | 90 days |
| `analyticsBatches` | Batch idempotency | 90 days |
| `analyticsEventKeys` | Per-event idempotency | 90 days |
| `analyticsEvents` | Safe recent activity | 90 days |
| `analyticsContributions` | Independent All Website and Taxi Bookings session contribution | 90 days |
| `analyticsRollups` | Sydney cohort-date reports | 90 days |
| `analyticsOperationalEvents` | Authoritative booking/payment outcomes | Booking/payment retention |
| `analyticsOperationalRollups` | Sydney operational event-date totals | Booking/payment retention |
| `analyticsPendingAttribution` | Outcome candidates awaiting browser activity | Up to 24 hours |
| `analyticsIngestionAttempts` | Bounded health counters | 90 days |
| `analyticsRateLimits` | HMAC IP/session/project safeguards | At most 48 hours |
| `analyticsReconciliationRuns` | Read-only daily audit results | 90 days |
| `analyticsSystem` | Heartbeat and independent health timestamps | Current status |

Required composite indexes are in `firestore.indexes.json`. Verify them locally with:

```powershell
npm run verify:firestore
```

## Consent and privacy

- Necessary storage is always enabled.
- Website analytics is optional. Revocation stops first-party collection and clears the local session and pending queue.
- Advertising measurement is optional and requires analytics. Disabling analytics also disables advertising.
- Advanced Google Consent Mode is intentional. Reject optional keeps all four supported storage/user-data signals denied, but Google may send documented limited cookieless signals.
- Analytics never receives booking values, names, phone numbers, email addresses, addresses, notes, full URLs, paths outside fixed categories, query strings, URL fragments, click IDs, search terms, raw referrers, arbitrary campaign values, or payment data.
- Safe event-level data is retained for 90 days. Authoritative booking/payment records follow their separate policy.

Run the mandatory disclosure and payload check with:

```powershell
npm run verify:privacy
```

Run the automated suites and Firestore Rules emulator tests with:

```powershell
npm test -- --run
npm run test:analytics
npm run test:rules
```

The installed Firebase CLI requires JDK 21 or newer for emulator tests.

## Metric definitions

- Operational requests use `request_created` and the server booking creation timestamp.
- Payment starts use successful server-side Checkout creation.
- Captured payments use `payment_intent.succeeded` and its verified Stripe event time.
- Refund totals include only the first recorded successful state per Stripe refund ID. Partial refunds remain separate; the capture remains intact.
- Website conversion is unique converted website sessions divided by unique website sessions.
- Interest-to-start is unique taxi start sessions divided by taxi-engaged sessions.
- Start-to-request is unique converted taxi sessions divided by taxi start sessions.
- Operational totals are never used as conversion numerators.
- A call click does not prove that a call rang, connected, or was answered.

## Permissions

- `analytics.view` is required for report and recent-activity callables.
- Existing allowlisted admin documents without a `permissions` array receive compatible view access.
- `analytics.technical` or `role: "super_admin"` is required for advanced values. Filtering occurs in the callable response.
- Public and normal clients cannot directly read or write analytics collections.

## Required production configuration

Set a cryptographically random HMAC secret:

```powershell
firebase functions:secrets:set ANALYTICS_RATE_LIMIT_SECRET --project silver-texi
```

Set these function parameters in the project-specific Functions environment before deployment:

```text
ANALYTICS_TRACKING_DEPLOYED_AT=2026-07-21T00:00:00+10:00
ANALYTICS_REQUIRE_APP_CHECK=true
ANALYTICS_INGESTION_ENABLED=true
ANALYTICS_REPORTING_ENABLED=true
```

`ANALYTICS_TRACKING_DEPLOYED_AT` must be the real, timezone-aware deployment timestamp. Do not substitute the first event time. Configure a reCAPTCHA Enterprise web key as `NEXT_PUBLIC_FIREBASE_APP_CHECK_SITE_KEY`, register it in Firebase App Check, verify debug/emulator operation, and only then set enforcement to true in production.

## Backfill

The utility reads bookings in bounded pages, never modifies them, uses original timestamps, and defaults to dry-run.

```powershell
npm run analytics:backfill:dry -- --project=silver-texi --batch-size=100
```

Limit a rehearsal or resume from the reported cursor:

```powershell
npm run analytics:backfill:dry -- --project=silver-texi --max=500 --after=BOOKING_DOCUMENT_CURSOR
```

After approval and reconciliation, write explicitly:

```powershell
npm --prefix functions run backfill:analytics -- --project=silver-texi --batch-size=100 --write
```

Run the dry-run again afterward. `toCreate` must be zero. Ambiguous captures without an original `capturedAt`, missing Checkout evidence, and refunds without retained authoritative refund data are skipped rather than assigned a current timestamp. No browser activity, consent, funnel, or attribution is backfilled.

## Deployment order and commands

Do not combine these into an unreviewed one-shot production deployment.

```powershell
firebase deploy --only firestore:indexes --project silver-texi
firebase firestore:indexes --project silver-texi
firebase deploy --only firestore:rules --project silver-texi
npm --prefix functions run build
firebase deploy --only functions --project silver-texi
npm run build
npm run check:bundle
firebase deploy --only hosting --project silver-texi
```

Wait for every index to become enabled before deploying reporting. Verify backend/outcome behavior in a non-production project, run and reconcile the production dry-run, obtain approval for `--write`, verify a second dry-run, then deploy the admin frontend. Deploy public consent/tracking last.

## Monitoring setup

No Cloud Monitoring policy is created automatically. Create log-based metrics and alert policies for these sanitized signals:

- `jsonPayload.alertCode="ANALYTICS_HEALTH_PROBLEM"`
- `jsonPayload.alertCode="ANALYTICS_ATTRIBUTION_STALE"`
- message contains `Analytics report canary failed`
- message contains `Analytics reconciliation drift detected`
- message contains `Analytics report failed` repeatedly

Add an uptime/log absence alert if `analyticsHeartbeat` has not succeeded for 60 minutes. Alert if a newer `lastRealEventAt` exists while `lastRollupSuccessAt` stops advancing. Route alerts to the approved operational channel without including raw event payloads or identifiers.

## Smoke test

1. Confirm legacy admins can open Analytics and explicit-permission admins behave correctly.
2. Confirm fare controls disappear only on Analytics.
3. Test All Website, Taxi Bookings, and Data Quality with keyboard arrows, Enter, and Space.
4. Test 7, 30, and 90 days; change quickly and confirm the newest range wins.
5. Check operational request counts against Bookings. Confirm low attribution does not change health.
6. Test Source, Campaign, and Landing page sorting and valid empty states.
7. Expand recent activity, refresh it, then change the range. Confirm it does not reload.
8. Reject optional and confirm no session/queue exists. Test analytics-only, accept all, and revocation.
9. Create one booking for each payment selection. Confirm deterministic operational records.
10. In Stripe test mode, authorize/capture, fail a payment, create partial refunds, and resend webhook fixtures. Confirm no duplicate totals.
11. Inspect sanitized Function logs, heartbeat, rejection rate, rollup time, pending attribution, and reconciliation.

## Rollback

- Roll back Hosting to the preceding release if the interface or public tracking is faulty.
- To stop new first-party ingestion, set `ANALYTICS_INGESTION_ENABLED=false` and redeploy Functions. Data Quality will intentionally show Problem.
- Do not delete operational events, rollups, or original booking/payment records during rollback.
- Keep verified Stripe webhook handling in place unless the entire matching Functions release is rolled back together.
- Indexes and deny rules are safe to leave deployed. Do not restore v1 advertising consent as v2 analytics authorization.
- Reporting can be disabled with `ANALYTICS_REPORTING_ENABLED=false` while an issue is investigated.

## Known limitations and Phase 2

- Historical operational totals require the reviewed backfill; historical browser attribution cannot be fabricated.
- Campaign allowlisting is intentionally empty, so paid traffic reports use `Campaign not provided`.
- App Check enforcement and monitoring policies require explicit operator configuration.
- This release has no AI insights, CSV/event export, accepted/rejected request outcome metrics, ride completion funnel, or revenue averages.
- Phase 2 can add accepted/rejected/cancelled/completed outcome envelopes, request-to-confirmation and confirmation-to-completion rates, quoted/completed value, captured revenue, and refund value without changing Phase 1 operational event identity.
