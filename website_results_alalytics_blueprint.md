# Business-Results Analytics Dashboard Blueprint

## Project Variables

Replace these placeholders before implementation:

```text
[WEBSITE_NAME]              = Name of the website or business
[SERVICE_A_NAME]            = First service, for example Delivery
[SERVICE_B_NAME]            = Second service, for example Repair
[BUSINESS_TIMEZONE]         = Business reporting timezone, for example Asia/Dubai
[TRACKING_STARTED_AT]       = Timestamp when the new tracking was deployed
[CAMPAIGN_ALLOWLIST]        = Approved campaign slugs mapped to safe display labels
[ANALYTICS_RETENTION_DAYS]  = Approved analytics retention period
```

## 1. Purpose

Build a simple admin analytics section focused on business results and website improvement. The dashboard must help an administrator quickly understand:

- How many people used the website.
- How many visitors showed interest in each service.
- How many visitors meaningfully started a form.
- How many unique sessions clicked a call button.
- How many authoritative requests were created.
- How many online payments were completed.
- Which sources, campaigns, and landing-page categories produce results.
- Where users stop in the service funnels.
- Whether analytics collection and reporting are healthy.

Do not expose large volumes of low-level analytics data in the main interface. Show only decision-useful business metrics. Put technical counters inside a collapsed advanced section.

## 2. Primary Navigation

The analytics page must contain exactly four primary tabs:

1. **All Website**
2. **[SERVICE_A_NAME]**
3. **[SERVICE_B_NAME]**
4. **Data Quality**

Remove these items from primary analytics navigation:

- Overview
- Funnel
- Form Friction
- Journeys
- Acquisition & Technology

Keep recent visitor activity as a collapsed disclosure at the bottom of each business tab. It must not be a primary tab.

## 3. Reporting Models

Maintain two separate reporting models. Never mix their values in calculations.

### 3.1 Operational results

Operational totals contain every authoritative server-confirmed business result within the selected event-date range, including results created by visitors who:

- Declined analytics consent.
- Did not have a valid analytics session identifier.
- Could not be linked to a browser session.
- Created an outcome while client-side analytics was unavailable.

Operational fields:

```text
totalRequests
totalPaymentStarts
totalCashRequests
totalCompletedPayments
```

These totals use the actual server event timestamp converted to `[BUSINESS_TIMEZONE]`.

### 3.2 Attributable analytics

Attributable analytics contain activity and outcomes connected to a valid consented analytics session.

Attributable fields include:

```text
attributedRequests
attributedCompletedPayments
uniqueConvertedSessions
```

The following reports must use attributable sessions and attributable outcomes only:

- Conversion rates.
- Funnels.
- Source reports.
- Campaign reports.
- Landing-page reports.
- Visit, start, call, and conversion cohort comparisons.

### 3.3 Dashboard presentation

Display operational request and payment totals as the primary business result. Under each applicable operational card, show a smaller secondary value:

```text
Linked to analytics: [attributable count]
```

Explain through the information button that attribution totals may be smaller because visitors can decline analytics consent, arrive without a valid analytics session identifier, or encounter blocked tracking.

## 4. Date Range Behaviour

Provide these date-range controls:

- 7 days
- 30 days
- 90 days

Optionally support a custom range if the application already has an accessible date picker.

The selected range must remain visible and keyboard accessible. Changing the range must update the report without affecting the independently loaded Recent visitor activity section.

### 4.1 Operational dates

Filter requests, payment starts, cash selections, and completed payments using their actual authoritative server event timestamps in `[BUSINESS_TIMEZONE]`.

### 4.2 Analytics cohort dates

Use cohort dates for visits, starts, calls, funnels, attribution tables, and conversion rates:

- **All Website:** the consented session's first accepted website event.
- **[SERVICE_A_NAME]:** the session's first valid [SERVICE_A_NAME] activation timestamp.
- **[SERVICE_B_NAME]:** the session's first valid [SERVICE_B_NAME] activation timestamp.

All attributable activity and later attributable outcomes belong to the original cohort date, even when the outcome happens later.

Example:

```text
A visitor first activates a service on 1 July and pays on 5 July.

- The campaign conversion belongs to the 1 July service cohort.
- The completed operational payment belongs to 5 July.
```

Explain this distinction with information buttons beside the applicable cards, rates, funnels, and tables.

## 5. All Website Dashboard

### 5.1 Primary metric cards

Show exactly these decision-focused metrics:

1. **Website visits**
   - Unique consented website sessions in the selected cohort range.
   - Deduplicated once across the entire website.

2. **Unique form starts**
   - Unique consented sessions that meaningfully started at least one service form.
   - A session that starts both service forms counts once here.

3. **Unique call-click sessions**
   - Unique consented sessions that clicked at least one tracked call button.
   - A session with multiple call clicks counts once here.

4. **Total requests**
   - Every server-confirmed request created in the selected operational date range.
   - Show `Linked to analytics: [attributedRequests]` below the total.

5. **Visit-to-request conversion**
   - Calculate using unique attributable converted sessions, not raw operational requests.

6. **Total completed online payments**
   - Every server-confirmed completed online payment in the selected operational date range.
   - Show `Linked to analytics: [attributedCompletedPayments]` below the total.

### 5.2 All Website conversion formula

```text
visitToRequestConversion =
  uniqueConvertedSessions / uniqueWebsiteVisits * 100
```

Return `0` when the denominator is zero. The server must calculate and return the rate. The client must not combine unrelated operational and attribution fields.

### 5.3 Service result summaries

Show separate compact result summaries for `[SERVICE_A_NAME]` and `[SERVICE_B_NAME]`.

Each summary should contain:

- Service-engaged sessions.
- Unique meaningful starts.
- Unique call-click sessions.
- Total authoritative requests.
- Attributed requests.
- Completed online payments where applicable.
- A link or control that opens the matching service tab.

Service summaries deduplicate independently. Explain that a session interacting with both services appears once in each service summary but only once in All Website unique totals. Therefore, the two service counts may add up to more than the All Website unique count.

### 5.4 Traffic performance

Show the attributable traffic-performance table described in Section 13.

### 5.5 Recent visitor activity

Place the independently loaded, collapsed Recent visitor activity disclosure at the bottom.

## 6. Service Dashboard Template

Apply this complete structure separately to `[SERVICE_A_NAME]` and `[SERVICE_B_NAME]`.

### 6.1 Primary metrics

1. **Service-engaged sessions**
   - Unique consented sessions with a valid service activation.
   - Do not label inferred service interest as a service page visit.

2. **Unique starts**
   - Unique service sessions with a meaningful `form_started` event.

3. **Unique call-click sessions**
   - Unique service sessions with one or more service-specific call clicks.

4. **Total requests**
   - All authoritative requests for this service in the operational event-date range.
   - Show `Linked to analytics: [attributedRequests]` underneath.

5. **Visit-to-start conversion**
   - Prefer the visible wording **Interest-to-start conversion** where the first stage represents engagement rather than a page visit.

6. **Start-to-request conversion**
   - Use unique attributable converted sessions as the numerator.

### 6.2 Service rate formulas

```text
interestToStartConversion =
  uniqueStartSessions / serviceEngagedSessions * 100

startToRequestConversion =
  uniqueConvertedSessions / uniqueStartSessions * 100
```

Return `0` when a denominator is zero. The reporting server calculates all rates.

### 6.3 Additional content

Each service tab must also include:

- A plain-language service funnel.
- Service-specific traffic-source performance.
- Tracking-coverage warning when applicable.
- Collapsed Recent visitor activity at the bottom.

## 7. Service Activation Rules

Maintain independent per-service analytics state inside each valid consented session. A session may activate and use both services.

### 7.1 Homepage classification

Do not classify a homepage view as `[SERVICE_A_NAME]` or `[SERVICE_B_NAME]` automatically.

The homepage is All Website unless the visitor performs a clearly tagged service-specific action.

### 7.2 [SERVICE_A_NAME] activation

Activate `[SERVICE_A_NAME]` only after a valid action such as:

- Clicking an explicitly tagged `[SERVICE_A_NAME]` CTA.
- Clicking a `[SERVICE_A_NAME]`-specific call action.
- Making the first meaningful change in the `[SERVICE_A_NAME]` form.
- Reaching a specifically tagged `[SERVICE_A_NAME]` workflow step.
- An authoritative `[SERVICE_A_NAME]` outcome linked to a session that already contains a genuine `[SERVICE_A_NAME]` activation.

Generic homepage, header, or footer calls must remain All Website only unless the interface explicitly and truthfully identifies them as service-specific.

### 7.3 [SERVICE_B_NAME] activation

Activate `[SERVICE_B_NAME]` after:

- Visiting its dedicated service page, if that page is unambiguously service-specific.
- Selecting a `[SERVICE_B_NAME]` option.
- Clicking a `[SERVICE_B_NAME]` CTA or call action.
- Making the first meaningful change in its form.
- Reaching a tagged `[SERVICE_B_NAME]` workflow step.
- An authoritative outcome linked to a session that already contains a genuine `[SERVICE_B_NAME]` activation.

### 7.4 Outcome restrictions

An authoritative service outcome must not invent or synthesize an earlier service activation or funnel stage.

- It remains included in accurate operational totals.
- It is attributable to a service cohort only when a genuine service activation exists.
- All Website may attribute it through a valid consented website-session cohort even when the service activation is absent.

## 8. Meaningful Form Starts

Emit `form_started` only once per service per analytics session, after the first meaningful committed interaction.

Meaningful interactions include:

- Committing a non-empty text input.
- Selecting and committing an address suggestion without storing the address in analytics.
- Changing and committing a service option.
- Selecting a package, product, or request option.
- Changing a checkbox or radio choice.
- Making another committed form change that represents genuine progress.

The following must not count as a form start:

- Page load.
- Rendering or opening the form.
- Input focus.
- Scrolling.
- Hovering.
- Opening a selector without choosing a value.
- Navigating to a form step without editing anything.
- Validation appearing before a committed input.

Store only the event flag, service, session identifier, and safe categorical metadata. Never send form values.

## 9. Funnels

All funnel labels must use plain business language.

### 9.1 [SERVICE_A_NAME] funnel

For a delivery-style multi-step service, use:

1. **Showed [SERVICE_A_NAME] interest**
2. **Started the [SERVICE_A_NAME] form**
3. **Reached Sender & recipient**
4. **Reached Package details**
5. **Reached Review & payment**
6. **[SERVICE_A_NAME] booking created**

Adapt the middle step labels only when the service has genuinely different workflow steps.

### 9.2 [SERVICE_B_NAME] funnel

For a repair-style service, use:

1. **Visited or selected [SERVICE_B_NAME]**
2. **Started the [SERVICE_B_NAME] form**
3. **Reached Pickup & contact**
4. **Reached Review & payment**
5. **[SERVICE_B_NAME] request created**

### 9.3 Funnel calculations

Each stage must be independently deduplicated by service and session.

Rules:

- Later events never synthesize missing earlier stages.
- Missing and out-of-order events are allowed.
- Request creation remains authoritative even when earlier client events are missing.
- Raw stage counts may be non-monotonic because tracking can be incomplete.
- Never show a negative drop-off.

```text
dropOff = max(previousStageCount - currentStageCount, 0)
```

If a later stage exceeds an earlier stage:

- Show zero negative drop-off.
- Display an **Incomplete tracking** note.
- Explain that some earlier browser events were unavailable even though later activity or authoritative requests were recorded.

Each funnel heading and each conversion/drop-off indicator needs an accessible information button.

## 10. Call Tracking

Track both:

```text
totalCallClicks
uniqueCallClickSessions
```

`totalCallClicks` is useful internally and may appear only inside approved advanced details. The primary dashboard metric is `uniqueCallClickSessions`.

Deduplication rules:

- All Website counts a session once across every call action.
- Each service report counts the same session once within that service.
- A session calling both services appears once in each service report and once in All Website.

Every call metric information button must state:

> This counts sessions that clicked a call button. A click does not prove the phone rang, the call connected, or a staff member answered.

Where the interface supports typed-call tracking, store only a safe event category. Never store the phone number or typed content.

## 11. Authoritative Outcomes

Use server-confirmed business records as the only authoritative source for requests and completed payments.

Track these events separately:

```text
payment_started
cash_selected
request_created
online_payment_completed
```

Do not treat a client button click or form submission attempt as an authoritative created request or successful payment.

### 11.1 Idempotent operational events

Create one idempotent operational analytics event for every authoritative outcome, including outcomes without analytics consent or a session identifier.

Use an identifier equivalent to:

```text
{service}:{requestId}:{eventType}
```

Repeated processing must not double-count the outcome.

### 11.2 Attribution reconciliation

When an outcome includes a candidate analytics session identifier:

1. Validate the identifier format.
2. Confirm that the session exists.
3. Confirm valid analytics consent.
4. Reconcile the outcome to the accepted website cohort.
5. Reconcile it to a service cohort only if genuine activation exists.

Outcomes that arrive before their related browser events must enter a pending-attribution state and be retried for up to 24 hours. Pending attribution must never delay or remove the operational result.

## 12. Unique Counting Rules

### 12.1 All Website

All Website unique values are unions across services:

```text
unique.visits
unique.starts
unique.callClickSessions
uniqueConvertedSessions
```

One session is counted once per metric, even if it used both services.

### 12.2 Service reports

Each service deduplicates independently. A session interacting with both services counts:

- Once in `[SERVICE_A_NAME]`.
- Once in `[SERVICE_B_NAME]`.
- Once in All Website for the corresponding unique metric.

Explain that adding the two service reports can produce a number larger than the All Website unique total.

### 12.3 Requests versus converted sessions

One session may create multiple requests. Therefore:

- Operational request cards show raw authoritative request counts.
- `attributedRequests` shows raw linked request counts.
- Conversion numerators use `uniqueConvertedSessions`.

## 13. Traffic Performance

Provide one compact table component with three comparison modes:

1. **Source**
2. **Campaign**
3. **Landing page**

The table must use attributable analytics only.

### 13.1 Required columns

For Source and Landing-page modes, show:

| Column | Meaning |
|---|---|
| Name | Source or landing-page category |
| Visits | Attributable cohort sessions |
| Starts | Unique attributable form-start sessions |
| Call clicks | Unique attributable call-click sessions |
| Requests | Attributed authoritative requests |
| Completed payments | Attributed completed online payments |
| Conversion | Unique converted sessions divided by attributable visits |

For Campaign mode, retain Source as a separate dimension:

| Source | Campaign | Visits | Starts | Call clicks | Requests | Completed payments | Conversion |
|---|---|---:|---:|---:|---:|---:|---:|

Do not combine campaigns with the same label across different source categories.

### 13.2 Empty states

Use plain empty-state text such as:

```text
No attributable traffic is available for this date range.
```

Do not display an error when the valid result is an empty table.

### 13.3 Information controls

Place accessible information buttons beside:

- The table heading.
- Every column heading.
- Conversion.
- Source, Campaign, and Landing-page selectors.

Explain that the table can contain fewer requests and payments than operational cards because it includes consented attributable outcomes only.

## 14. Acquisition Classification

Classify every retained attributable session into exactly one approved source category:

```text
Google Ads
Google Organic
Direct
Referral
Other
```

Use deterministic server-approved classification rules.

### 14.1 Suggested source logic

- **Google Ads:** ephemeral approved Google paid-search evidence is present.
- **Google Organic:** an approved Google referrer category is present without paid evidence.
- **Direct:** no approved referrer or campaign source is present.
- **Referral:** an approved non-Google external referrer category is present.
- **Other:** traffic has an approved signal that does not safely fit the preceding categories.

Never store a full referrer URL or referral path.

## 15. Campaign Classification

Campaign comparison must retain Source as a separate column.

Campaign labels follow these rules:

- Approved paid campaigns use configured canonical display labels.
- Google Ads traffic with no approved campaign match uses **Campaign not provided**.
- Sources for which campaign attribution does not apply use **Not applicable**.

Configure a safe allowlist:

```text
approved-safe-slug -> Canonical Campaign Label
```

Requirements:

- Compare normalized safe slugs against the allowlist.
- Store only the canonical label or safe status.
- Discard unknown, arbitrary, overlong, or malformed campaign values.
- Never store the original unsafe value.
- Do not let arbitrary user-controlled campaign strings appear in reports.

## 16. Landing-Page Categories

Retain only one fixed landing category:

```text
Homepage
[SERVICE_B_NAME]
Contact
About
Legal
[SERVICE_A_NAME] issue
Other
```

Adapt `[SERVICE_A_NAME] issue` only when there is a genuine service-specific issue/help route. Do not store the full path, URL, query string, hash, or arbitrary route values.

## 17. Acquisition Privacy

Acquisition data before consent may be inspected transiently in memory only. It must not be:

- Sent to the analytics server.
- Written to local storage.
- Written to session storage.
- Written to cookies.
- Saved to logs.
- Persisted in a database.

After valid analytics consent, retain only:

- One approved source category.
- One canonical campaign label or approved campaign status.
- One fixed landing-page category.

Google Ads may be detected using ephemeral click-ID presence or approved paid-search UTM signals. Immediately discard click IDs and arbitrary query values after classification.

Never store or transmit in analytics:

- Advertising click IDs.
- Search terms.
- Full URLs.
- Full query strings.
- Arbitrary query values.
- Unsafe campaign strings.
- Referral paths.
- Contact information.
- Phone numbers.
- Email addresses.
- Names.
- Pickup or delivery addresses.
- Form values.
- Free-text input.
- Payment details.
- Other personal information.

Update the website privacy and cookie disclosures to describe retained categorical attribution fields. Add automated privacy-policy tests for rejected metadata.

## 18. Per-Session Contribution Records

Maintain contribution records for:

```text
allWebsite
[SERVICE_A_NAME]
[SERVICE_B_NAME]
```

Each service contribution record should contain only approved data equivalent to:

```json
{
  "schemaVersion": 2,
  "scope": "allWebsite | serviceA | serviceB",
  "sessionId": "validated pseudonymous identifier",
  "activationAt": "earliest valid activation timestamp",
  "cohortDate": "business-local YYYY-MM-DD",
  "source": "Google Ads | Google Organic | Direct | Referral | Other",
  "campaign": "canonical label | Campaign not provided | Not applicable",
  "landingCategory": "fixed allowlisted category",
  "flags": {
    "started": false,
    "callClicked": false,
    "converted": false,
    "funnelStageKeys": []
  },
  "counts": {
    "totalCallClicks": 0,
    "attributedRequests": 0,
    "attributedCompletedPayments": 0
  }
}
```

Do not copy this example blindly into a database if some fields can be derived safely; use it as the logical model.

### 18.1 Out-of-order activation

When an out-of-order event reveals an earlier genuine activation:

1. Open a transaction.
2. Read the current contribution.
3. Remove its existing rollup contribution from the old cohort date.
4. Update the earliest activation timestamp.
5. Apply its contribution to the correct cohort date.
6. Commit atomically.

This operation must be idempotent and safe under retries.

### 18.2 Independent stage flags

Store each funnel stage flag independently. Never infer earlier flags from a later event.

## 19. Versioned Reporting API

Return a versioned server-generated report. The client displays results but does not recalculate attribution or combine incompatible totals.

Suggested structure:

```json
{
  "version": 2,
  "timezone": "[BUSINESS_TIMEZONE]",
  "range": {
    "startDate": "YYYY-MM-DD",
    "endDate": "YYYY-MM-DD"
  },
  "trackingStartedAt": "ISO-8601 timestamp",
  "coverageWarnings": [],
  "scopes": {
    "allWebsite": {
      "unique": {
        "visits": 0,
        "starts": 0,
        "callClickSessions": 0,
        "uniqueConvertedSessions": 0
      },
      "operational": {
        "totalRequests": 0,
        "totalPaymentStarts": 0,
        "totalCashRequests": 0,
        "totalCompletedPayments": 0
      },
      "attributed": {
        "requests": 0,
        "attributedCompletedPayments": 0
      },
      "internal": {
        "totalCallClicks": 0
      },
      "rates": {
        "visitToRequest": 0
      },
      "funnel": [],
      "traffic": {
        "sources": [],
        "campaigns": [],
        "landingPages": []
      }
    },
    "serviceA": {},
    "serviceB": {}
  },
  "dataQuality": {}
}
```

Each service scope must return:

```text
unique.visits or unique.engagedSessions
unique.starts
unique.callClickSessions
unique.uniqueConvertedSessions
operational.totalRequests
operational.totalPaymentStarts
operational.totalCashRequests
operational.totalCompletedPayments
attributed.requests
attributed.attributedCompletedPayments
internal.totalCallClicks
rates
independently deduplicated funnel stages
source/campaign/landing breakdowns
```

### 19.1 API isolation

The core dashboard report and Recent visitor activity must use separate endpoints or callable functions.

A Recent visitor activity, timeline, query, serialization, permission, or index failure must not make the main dashboard fail.

## 20. Tracking Coverage Notice

When the selected range includes any date before `[TRACKING_STARTED_AT]`, show a visible but non-blocking notice:

> This range includes dates before the current service-specific tracking was deployed. Older [SERVICE_B_NAME], meaningful form-start, campaign, typed-call, and attributable service data may be incomplete. Operational request and payment totals remain authoritative.

The API should return structured coverage warnings instead of forcing the client to guess.

The information button must explain:

- What changed at the deployment timestamp.
- Which metrics can be incomplete.
- Why operational totals remain reliable.

## 21. Data Quality Dashboard

### 21.1 Primary health status

Show one clear status first:

```text
Healthy
Warning
Problem
```

Also show **Limited traffic** when fewer than 20 eligible events were processed in the rolling previous 24 hours.

### 21.2 Rolling rejection rate

Calculate over the rolling previous 24 hours:

```text
rejectionRate =
  rejectedEvents / (acceptedEvents + rejectedEvents)
```

Rules:

- Exclude duplicate batches from accepted events.
- Exclude duplicate batches from rejected events.
- Display duplicates only inside Advanced technical details.
- For parseable rejected batches, count the bounded submitted event envelopes.
- For an unparseable request, count one rejected item.
- Protect against unbounded or malicious envelope counts.

### 21.3 Volume thresholds

When at least 20 eligible events were processed:

```text
Healthy: rejection rate below 2%
Warning: rejection rate from 2% up to but below 10%
Problem: rejection rate 10% or higher
```

When fewer than 20 events were processed:

- Do not escalate health because of one isolated rejection.
- Base health primarily on enabled state and heartbeat.
- Show **Limited traffic**.
- The rejection count can remain visible inside Advanced technical details.

### 21.4 Heartbeat thresholds

```text
Healthy: latest heartbeat is 0–30 minutes old
Warning: latest heartbeat is 31–60 minutes old
Problem: heartbeat is missing or older than 60 minutes
```

Disabled ingestion or disabled reporting is always **Problem**.

### 21.5 Advanced technical details

Move technical values into a collapsed disclosure named:

```text
Advanced technical details
```

Possible values include:

- Ingestion enabled state.
- Reporting enabled state.
- Last heartbeat timestamp.
- Last update timestamp.
- Rollup age.
- Accepted events.
- Rejected events.
- Duplicate batches.
- Accepted batches.
- Rejected batches.
- Low-signal sessions.
- Rollup shards read.
- Consent receipts.
- Analytics consent granted.
- Ads measurement consent granted.
- Consent revocations.

Every technical indicator requires an accessible information button explaining what it means, its date window, and whether the administrator needs to act.

## 22. Recent Visitor Activity

Place Recent visitor activity at the bottom of All Website, `[SERVICE_A_NAME]`, and `[SERVICE_B_NAME]`.

Requirements:

- Collapsed by default.
- Load only when opened, or lazy-load independently after the main report.
- Use a separate request from the main dashboard.
- Filter to the current scope where appropriate.
- Use pseudonymous labels such as `Anonymous session 1`.
- Do not show personal details.
- Do not show raw payloads.
- Do not expose stored identifiers directly.

Translate allowlisted event types into plain language, for example:

| Event key | Visible description |
|---|---|
| `service_activated` | Showed interest in [service] |
| `form_started` | Started the [service] form |
| `funnel_step_viewed` | Reached [approved step label] |
| `call_clicked` | Clicked a [service or website] call button |
| `cash_selected` | Selected cash payment |
| `payment_started` | Online payment started |
| `request_created` | [Service] request created |
| `online_payment_completed` | Online payment completed |

Unknown or unapproved event types must not display raw names or payloads. Use a neutral description or omit them.

If activity or timeline loading fails:

- Keep the main dashboard visible.
- Show a scoped message inside the disclosure.
- Allow retry.
- Do not replace the entire page with `INTERNAL`.
- Log a server-side diagnostic with no personal data.

## 23. Accessible Information Buttons

Add an information button beside every:

- Metric heading.
- Operational result.
- Attributable sub-value.
- Conversion rate.
- Funnel heading.
- Funnel stage or drop-off indicator where clarification is needed.
- Table heading.
- Table column heading.
- Source/campaign/landing selector.
- Health status.
- Limited traffic status.
- Technical indicator.
- Tracking coverage warning.

### 23.1 Interaction requirements

The control must work with:

- Mouse click.
- Touch.
- Keyboard Enter.
- Keyboard Space.
- Tab focus.
- Screen readers.
- Focus and blur behaviour.
- Escape to close where the explanation is displayed as a popover/dialog.

### 23.2 Semantic requirements

- Use a real `<button type="button">`.
- Give it an accessible label such as `More information about Website visits`.
- Do not rely on color alone.
- Maintain visible focus styling.
- Associate tooltip/popover content with the button using appropriate ARIA.
- Do not require hover.
- Keep touch targets at least 44 by 44 CSS pixels where layout permits.
- Prevent explanatory content from being clipped at viewport edges.
- Ensure content remains readable at browser zoom and on mobile screens.

## 24. Loading, Empty, and Error States

### 24.1 Main report

- Show a clear loading state for the selected tab and date range.
- Preserve the previous report until the replacement is ready when appropriate.
- Prevent stale responses from overwriting a newer selected range.
- A failure should show a plain, actionable message with Retry.
- Do not show raw backend strings such as `INTERNAL` to administrators.

### 24.2 Independent panels

Traffic tables, service summaries, and Recent visitor activity should fail as locally as the architecture permits. Recent visitor activity failure must always be isolated from the business report.

### 24.3 Zero values

Display valid zero values as `0`, not as missing data. Use an em dash only when a value is genuinely unavailable or not applicable.

## 25. Database Indexes and Production Error Investigation

Create and deploy every composite index required by:

- Session contribution lookups.
- Service and cohort-date filtering.
- Session event timeline queries.
- Operational event-date queries.
- Pending-attribution retries.
- Recent activity ordered queries.

For a session timeline query shaped like:

```text
analyticsEventBatches
  where sessionId == [session]
  order by receivedAt
```

deploy the corresponding composite index on:

```text
sessionId ASC
receivedAt ASC or DESC, matching the actual query
```

Do not assume that an index is the only cause of a production `INTERNAL` error.

Production investigation procedure:

1. Reproduce the failing callable or endpoint.
2. Inspect function logs for the real exception and error code.
3. Confirm project, region, function version, and query shape.
4. Deploy missing indexes.
5. Wait until the database reports each index as enabled/ready.
6. Invoke the production function again.
7. Check for remaining serialization, permissions, rules, malformed-data, timeout, memory, or response-size errors.
8. Verify that the dashboard and isolated Recent visitor activity both work.
9. Keep user-visible errors in plain language while logging sanitized diagnostics.

## 26. Operational Backfill

Provide an idempotent backfill tool that scans retained authoritative `[SERVICE_A_NAME]` and `[SERVICE_B_NAME]` records and creates missing operational request/payment events using original server timestamps.

### 26.1 Backfill safety

- Default to dry-run mode.
- Report scanned, eligible, already present, to-create, skipped, and invalid counts.
- Require an explicit flag for writes.
- Use idempotent event identifiers.
- Use bounded batches and resumable pagination.
- Log identifiers only when approved and necessary for operations.
- Never change the original business records.
- Do not rewrite current timestamps as historical timestamps.

### 26.2 Reconciliation

Before live writes:

1. Run a dry report.
2. Compare request/payment totals with operational admin records.
3. Investigate differences.
4. Run the write in controlled batches.
5. Rerun dry mode and confirm zero remaining eligible events.
6. Reconcile the analytics operational totals again.

Do not backfill ambiguous:

- Service activations.
- Form starts.
- Call clicks.
- Funnel stages.
- Campaigns.
- Landing-page attribution.
- Consent.

## 27. Security, Consent, and Retention

- Accept attributable client analytics only after valid consent.
- Validate event type, schema version, timestamp bounds, service, step key, source, campaign status, and landing category against allowlists.
- Reject unknown fields where practical.
- Enforce payload and batch size limits.
- Rate-limit ingestion appropriately.
- Keep analytics identifiers pseudonymous.
- Never expose contribution records directly to unauthenticated clients.
- Restrict dashboard reporting to authorized administrators.
- Apply `[ANALYTICS_RETENTION_DAYS]` consistently.
- Delete or aggregate expired event-level data according to the privacy policy.
- Preserve authoritative operational business records according to their separate legal and business retention rules.
- Keep sensitive values out of logs, error messages, URLs, and telemetry.

## 28. Required Information-Button Explanations

Use short, plain-language explanations. Include at least these concepts:

### Website visits

```text
Unique consented website sessions whose first accepted website activity falls inside this date range.
```

### Service-engaged sessions

```text
Unique consented sessions that performed a clear service-specific action. A homepage view alone does not count.
```

### Unique form starts

```text
Sessions that made a meaningful committed form change. Opening, focusing, or scrolling the form does not count.
```

### Unique call-click sessions

```text
Unique sessions that clicked a call button. A click does not prove the phone rang, connected, or was answered.
```

### Total requests

```text
All server-confirmed requests created during the selected operational date range, including requests that cannot be linked to analytics.
```

### Linked to analytics

```text
Server-confirmed results connected to valid consented analytics sessions. This may be lower than the operational total.
```

### Conversion

```text
Calculated only from consented attributable sessions and unique converted sessions. Raw operational request totals are not used as the numerator.
```

### Completed payments

```text
All server-confirmed online payments captured during the selected operational date range. Attribution may belong to an earlier session cohort.
```

### Source/campaign/landing reports

```text
These reports include consented attributable activity only, so totals may be smaller than operational business results.
```

### Data Quality

```text
Health is based on enabled state, heartbeat freshness, recent event volume, and the rolling 24-hour rejection rate.
```

## 29. Verification Tests

Automate tests for all critical reporting and privacy rules.

### 29.1 Reporting consistency

- Operational totals include outcomes without consent.
- Attributable totals exclude outcomes without a valid consented session.
- Conversion rates use unique converted sessions.
- Operational request/payment cards use actual server event dates.
- Attribution uses website/service activation cohort dates.
- A later payment can appear operationally today but remain attributed to an earlier cohort.
- Multiple requests in one session do not inflate unique conversion.

### 29.2 Scope and deduplication

- Homepage views do not activate `[SERVICE_A_NAME]`.
- Service-specific interactions activate only the correct service.
- Generic calls remain All Website only.
- Sessions can activate both services.
- Each service deduplicates independently.
- All Website uses a union across services.
- Service totals may exceed the All Website unique total when added together.

### 29.3 Forms and funnels

- Focus, scrolling, form opening, and page load do not start a form.
- First meaningful change emits one `form_started` event per service/session.
- Repeated meaningful changes do not emit additional starts.
- Stages deduplicate independently.
- Later stages do not synthesize earlier stages.
- Out-of-order events are supported.
- Negative drop-off is prevented.
- Inconsistent counts show an incomplete-tracking note.

### 29.4 Calls and outcomes

- Multiple calls increase internal total clicks but not unique caller sessions.
- A click explanation never implies a connected call.
- Request and payment operational events are idempotent.
- Cash, payment start, request creation, and payment completion remain separate.
- Pending attribution retries without duplicating outcomes.

### 29.5 Acquisition and privacy

- All five source categories classify correctly.
- Campaign reports retain Source.
- Approved campaign slugs map to canonical labels.
- Unknown paid campaigns become Campaign not provided.
- Non-applicable sources use Not applicable.
- Landing paths become fixed categories.
- Pre-consent acquisition signals are never persisted or transmitted.
- Click IDs, search terms, query strings, form values, addresses, and contact data are rejected or discarded.
- Unsafe campaign values never enter storage or reports.

### 29.6 Data Quality

- Rejection rate uses accepted plus rejected events.
- Duplicate batches are excluded from the rate.
- Parseable rejected envelopes are bounded and counted correctly.
- Unparseable requests count as one rejected item.
- Under 20 events shows Limited traffic and does not escalate for one rejection.
- 2% and 10% thresholds work at sufficient volume.
- Heartbeat thresholds work at 30 and 60 minutes.
- Disabled ingestion/reporting is Problem.

### 29.7 Interface and accessibility

- All four tabs work by keyboard and pointer.
- Date-range changes cannot be overwritten by stale responses.
- Every required information button has an accessible name.
- Information content works on hover, focus, click, touch, Enter, and Space.
- Focus is visible.
- Screen readers announce metric context and explanations.
- Recent visitor activity is collapsed and independently loaded.
- A journey/timeline API failure does not affect the dashboard.
- Raw `INTERNAL` errors are not shown.

### 29.8 Required project checks

Run all applicable checks before release:

```text
lint
typecheck
frontend production build
backend/functions build
analytics unit and integration tests
service-specific tests
payment tests
database rules tests
database index verification
privacy/policy tests
bundle-size checks
operational backfill dry-run
```

## 30. Deployment Order

Deploy in this order:

1. Database composite indexes.
2. Wait until every required index is active.
3. Database security rules and required schemas.
4. Backend analytics ingestion and report functions.
5. Outcome-producing request and payment functions.
6. Verify idempotent operational events in a non-production environment.
7. Run the production operational backfill in dry mode.
8. Reconcile dry-run totals with operational admin totals.
9. Run approved production backfill writes.
10. Verify idempotency with another dry run.
11. Deploy the admin dashboard frontend.
12. Deploy public-site tracking changes and updated consent/privacy disclosures.
13. Smoke-test all four tabs and every date range.
14. Test source/campaign/landing modes.
15. Test recent activity independently.
16. Invoke the production timeline query and inspect sanitized function logs.
17. Monitor heartbeat, rolling Data Quality, rejection logs, and operational-versus-attributable totals.

## 31. Final Acceptance Criteria

The analytics redesign is complete only when all conditions below are true:

- The primary analytics navigation contains only All Website, `[SERVICE_A_NAME]`, `[SERVICE_B_NAME]`, and Data Quality.
- The administrator can understand the main business results without opening technical details.
- Operational totals include every authoritative request and completed payment in the selected event-date range.
- Attribution reports include only valid consented sessions and linked outcomes.
- Operational and attributable values are never mixed in conversions or traffic tables.
- The homepage is not automatically classified as a service.
- Both services maintain independent state in the same session.
- All Website unique values are unions across services.
- Meaningful form starts exclude focus, scrolling, page load, and simple form opening.
- Unique call-click sessions are the primary call metric.
- The interface clearly says that a call click does not prove connection or answer.
- Source categories are limited to Google Ads, Google Organic, Direct, Referral, and Other.
- Campaigns use safe canonical labels and retain the source dimension.
- Only fixed landing-page categories are stored.
- Prohibited acquisition signals and personal information are never persistently stored.
- Funnels safely support missing and out-of-order events without negative drop-off.
- Request creation remains authoritative when earlier client events are unavailable.
- Data Quality shows Healthy, Warning, or Problem first.
- Limited traffic logic works below 20 processed events.
- Technical counters are collapsed under Advanced technical details.
- Recent visitor activity is collapsed, separate, private, and failure-isolated.
- Every required explanation control is fully accessible.
- Tracking coverage warnings appear when the selected range crosses the tracking deployment date.
- Required database indexes are active in production.
- The production timeline query has been verified after inspecting the actual function error.
- Backfill is idempotent and reconciles with operational records.
- All tests, builds, rules checks, privacy checks, and smoke tests pass.

