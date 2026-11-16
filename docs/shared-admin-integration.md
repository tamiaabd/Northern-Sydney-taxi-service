> Release update (2026-09-08): the approved classification policy is now explicit tags only. Missing or invalid website IDs remain Unspecified regardless of timestamp. The legacy cutoff stays empty and no booking backfill is performed. The updated release guard requires this mode and registry parity; earlier instructions requiring a cutover timestamp below are superseded. See shared-admin-label-release.md for this release.

> Current completion audit and release prerequisites: [shared-admin-completion.md](shared-admin-completion.md).
> Content and Analytics are restored locally in Silver Cab and linked from this portal.
> Northern now also has a contact form. The audit below describes the original integration.

# Shared admin integration: one portal for both websites

Northern Silver Taxi and Silver Cab are run by one operator. This document
describes how their **fare settings, bookings, and messages** were consolidated so
both are administered from the existing portal at
<https://silver-texi.web.app/admin>, with every Silver Cab record clearly badged.

Silver Cab has no separate dashboard any more. Its `/admin` route redirects here.

---

## 1. Architecture

**`silver-texi` is the single authoritative backend for the three integrated
features.** Nothing is written twice and no records are merged across projects, so
there are no duplicate bookings, no booking-id collisions, and no competing fare
documents.

Silver Cab's browser runs **two Firebase apps**:

```
Silver Cab site (hosted on silver-cab-sydney-2026)
├── default app  -> silver-cab-sydney-2026    website content, analytics   (UNCHANGED)
└── "shared-backend" app -> silver-texi       settings/fare_silver_cab   (onSnapshot)
                                              previewBookingPayment / createBookingCheckout
                                              bookingStatuses/{id}       (onSnapshot)
                                              submitContactMessage

Northern site + admin portal -> silver-texi   (single app, unchanged)
```

| Feature | Owner | Silver Cab reaches it via |
| --- | --- | --- |
| Fare settings | `silver-texi` · `settings/fare_silver_cab` | shared app, real-time `onSnapshot` |
| Bookings + payments | `silver-texi` · `bookings/*` | shared app, callables |
| Messages | `silver-texi` · `messages/*` | shared app, callable |
| Website content | `silver-cab-sydney-2026` | default app (untouched) |
| Analytics | `silver-cab-sydney-2026` | default app (untouched) |
| Hosting, domain, branding | `silver-cab-sydney-2026` | untouched |

**Why one backend rather than federating two.** The admin portal would otherwise
need a second authenticated Firebase session per admin — a second login, which was
explicitly ruled out — or a service-account proxy. Consolidating keeps the portal's
existing `admins/{uid}` auth and its plain real-time `onSnapshot` queries exactly
as they were.

**Why a second app rather than repointing Silver Cab wholesale.** `websiteContent`
uses a single document id and the analytics rollups are single-tenant. Repointing
the default app would have collided Silver Cab's site copy with Northern's and
polluted Northern's analytics — pulling content and analytics into a phase that
deliberately excludes them.

**Payments are unchanged.** Both websites settle through the existing Stripe
account, so capture-on-complete, refunds, and webhook routing are untouched. The
only payment-path change is that the Stripe return URL now follows the booking's
website, so a Silver Cab customer comes back to the Silver Cab site.

Silver Cab's own Cloud Functions, Firestore data, rules, and admin accounts are
left deployed and intact. They simply stop being the source of truth for these
three features.

---

## 2. The website registry

`functions/src/websites.ts` is authoritative; `src/features/websites/websites.ts`
mirrors it for the browser (the two packages cannot import from each other, the
same constraint that already forces `business-info.ts` to be duplicated). A test
asserts the two copies stay byte-identical below their headers.

```ts
WEBSITE_IDS = ["northern_silver_taxi", "silver_cab"]

WEBSITES.northern_silver_taxi -> { label: "Northern Silver Taxi", fareDocumentId: "fare" }
WEBSITES.silver_cab           -> { label: "Silver Cab",           fareDocumentId: "fare_silver_cab" }
```

`src/features/websites/current-website.ts` names which website a build is. **It is
the only file that differs between the two repositories**, so everything else can
stay identical.

> **`websiteId` is a tenant tag, never authorization.** No code path grants any
> privilege from it, from a client-supplied label, or from an `Origin` header.
> Admin authorization remains exactly `assertAdmin(uid)` against `admins/{uid}`.
> The server validates `websiteId` against its own enum and rejects anything else.

---

## 3. Fare settings

Northern keeps the **original `settings/fare` document, untouched** — no rename, no
migration, so its live pricing and the legacy `fareMultiplier` handling are
preserved exactly. Silver Cab gets a **separate sibling document**,
`settings/fare_silver_cab`. Because they are distinct documents, saving one website's
fares physically cannot alter the other's.

All fourteen fare fields are supported for both websites: the four distance
multipliers, three minimum fares (standard, airport pickup, airport dropoff), the
airport pickup toll, night pricing (enabled, percent, start/end times) and the
online card surcharge (enabled, percent, still clamped to 0–5% behind the same
October-2026 kill switch).

**Admin UI** (`/admin/fare`) gains a labelled website selector. Switching
resubscribes to that website's document, shows a loading state, and confirms
before discarding unsaved edits. Saving sends the `websiteId` and the callable
**echoes it back**; success is shown only if the echo matches the website still
selected. On failure the draft stays dirty and is never reported as saved.

**The website reads the same document the server prices against**, so an admin
change reaches the site immediately over `onSnapshot` with no rebuild. The browser's
total is still never trusted: `createBookingCheckout` re-prices server-side and
rejects on a fingerprint or total mismatch.

The pricing fingerprint now includes the `websiteId`, so a quote from one website
cannot be redeemed against the other even if their fares happened to match.

> **Maintenance constraint.** Each website's browser imports the fare *math* from
> its own repository's `functions/src/fare-pricing.ts`, while this backend prices
> with the copy here. They are currently byte-identical, which is what makes a
> displayed estimate match what is charged. Change that file in both repositories
> in the same batch, or estimates will drift from the charged amount silently.

---

## 4. Bookings

`websiteId` is a **new, separate field**. `bookingSource` keeps its exact meaning
(`"call_booking"` vs absent = website booking) and is never overwritten; no
marketing attribution field is repurposed. A Silver Cab phone booking is
`bookingSource: "call_booking"` **and** `websiteId: "silver_cab"`.

The website label appears in booking list cards, the detail view, and both
copy-to-clipboard payloads (as a `Website` row, next to the existing
`Booking source` row). Its badge is styled distinctly from the violet "Call
booking" chip so the two dimensions are not confused.

A **website filter** (All websites / Northern Silver Taxi / Silver Cab) sits above
the existing status chips and composes with them and with the All/Website/Call hub
tabs. It is persisted in `localStorage` like the existing filter.

### Booking notification recipients

The fourth booking hub tab, **Recipients**, manages the internal operators who
receive new website-booking notifications. Recipient documents live in the shared
`bookingRecipients` collection and can subscribe to either or both websites by
email, SMS, or both. Admins may read the collection directly, but create, update,
pause/resume, and delete operations use authenticated callables so normalization,
duplicate prevention, and the 25-active-recipient limit remain server-enforced.

Emails are sent separately with recipient-specific idempotency keys. SMS messages
are concise booking summaries queued as deterministic `smsJobs` for the existing
Android gateway. Call bookings do not fan out. When no active email-enabled
recipient matches a website—or the recipient lookup fails—the previous
brand-specific admin email remains the fallback, so no migration or backfill is
required.

### Legacy records, and why the rule is narrow

Untagged bookings are classified as Northern **only where their origin is actually
known**, using `WEBSITE_TAGGING_CUTOFF_ISO` in `websites.ts`:

- untagged **and created before** the cutoff → Northern. Silver Cab had not written
  a single record to this project before that instant, so this is a fact about the
  rollout, not an assumption.
- untagged **and created at/after** the cutoff → shown as **"Unspecified"**, never
  silently counted as Northern.

> **Set `WEBSITE_TAGGING_CUTOFF_ISO` to the Silver Cab go-live timestamp before
> deploying.** A later-than-actual cutoff can misattribute Silver Cab records to Northern;
> an earlier cutoff can leave some Northern records Unspecified. The cutoff is
> currently empty and inference is disabled until the actual instant is confirmed.

The Silver Cab filter is pushed into the Firestore query, because Silver Cab is the
lower-volume site and its bookings could otherwise fall outside the 100-record live
window. Northern cannot be queried that way — Firestore cannot match a missing
field — so it is filtered in memory, which is lossless because Northern dominates
the window.

### Idempotency and identifiers

Unchanged, and now covering both websites: the
`checkoutAttempts/{sha256(attemptId)}` transaction replays a stored response and
rejects a mismatched fingerprint, Stripe idempotency keys cover session and email
sends, and `stripeEvents/{id}` dedupes webhooks. Retries and refreshes cannot
create a second booking.

**No id collisions:** both websites draw `displayId` from the same
`counters/dailyBookingSequence` transaction in the same project, so references stay
globally unique. The `DDMMYY`+sequence format is deliberately unchanged — it is
already printed in live SMS and emails — and the badge carries the identity instead.

---

## 5. Messages

Silver Cab previously had no contact form, only `tel:`/`mailto:` links. **Those
links are kept**; a form was added beside them on `/contact-us`.

Enquiries are stored in `messages/{id}` in the shared backend with: website, name,
email and/or phone (at least one required, both validated), optional subject, body,
server-generated `createdAt`, and `read` / `resolved` state.

`submitContactMessage` is public, like the existing checkout callable. It validates
every field server-side and **sets `read`, `resolved`, and `createdAt` itself** —
those are never read from the request, so a caller cannot pre-mark its own message
read or backdate it. Abuse protection is a per-IP hourly cap
(`contactRateLimits`, with the address hashed, never stored raw), an explicit CORS
allowlist, and optional App Check.

The form shows success **only after the callable resolves**. On failure it shows a
specific error, keeps what the customer typed, and allows a retry; submit is
disabled in flight so a double click cannot create two enquiries. Confirmation copy
and fallback contact details stay Silver Cab-branded.

**Admin Messages** (`/admin/messages`) lists enquiries live with a website filter,
read/unread and resolved toggles, and a website badge in both the list and the
detail view. The unread badge is counted on the server (a Firestore count
aggregate) rather than over the loaded page, so it stays correct once there are
more enquiries than fit in one window; it falls back to the loaded page if the
count fails. State changes go through an admin-only callable and are
applied by the snapshot listener, so the list can never show a change the backend
rejected.

The admin **call-booking form gained a website selector**, so a phone booking can be
attributed to either brand while remaining a call booking.

No new SMS provider and no chat system were added; the existing SMS workflow is
untouched.

---

## 6. Security

- Admin authorization is unchanged: Firebase Auth + `admins/{uid}`, enforced in
  rules and by `assertAdmin` in every privileged callable.
- Public visitors cannot read other customers' bookings or messages, cannot read
  the admin inbox, and cannot edit fares or booking statuses.
- `messages` is admin-read and client-unwritable; all writes go through validated
  callables. `contactRateLimits` is readable and writable by nobody.
- `settings/*` stays publicly readable (the websites need their fares) and
  client-unwritable; fare writes only happen through the admin callable.
- `bookingStatuses/{id}` keeps `get: true, list: false`, so a customer can poll
  only their own known booking id and cannot enumerate.
- No secrets were added to any frontend or to source control. The
  `NEXT_PUBLIC_SHARED_FIREBASE_*` values are browser configuration, the same class
  of value as the existing `NEXT_PUBLIC_FIREBASE_*` block. Both built bundles were
  scanned for secret-shaped strings; none are present.

### Firestore rules added

```
match /messages/{messageId} {
  allow read: if isAdmin();
  allow create, update, delete: if false;
}
match /contactRateLimits/{limitId} {
  allow read, write: if false;
}
```

### Indexes added

```
bookings : websiteId ASC, createdAt DESC     website-scoped dashboard query
messages : websiteId ASC, createdAt DESC     website-scoped inbox
messages : websiteId ASC, read ASC           per-website unread count
```

---

## 7. Configuration

No secret values appear below or in the repository.

### Shared backend — `functions/.env.silver-texi`

| Key | Value | Purpose |
| --- | --- | --- |
| `APP_BASE_URL_SILVER_CAB` | `https://silver-cab-sydney-2026.web.app` | Stripe return URL for Silver Cab bookings. Update if Silver Cab moves to a custom domain. |
| `MESSAGES_REQUIRE_APP_CHECK` | `false` | Turn on **after** both domains are registered for App Check. |

### Silver Cab website — `.env.local` (see `.env.example`)

`NEXT_PUBLIC_SHARED_FIREBASE_API_KEY`, `_AUTH_DOMAIN`, `_PROJECT_ID`,
`_STORAGE_BUCKET`, `_MESSAGING_SENDER_ID`, `_APP_ID`, `_FUNCTIONS_REGION`, and the
optional `_APP_CHECK_SITE_KEY` — the browser config for the `silver-texi` web app.

### Console steps (cannot be done from code)

1. Add Silver Cab's domain to the **HTTP-referrer allowlist of the `silver-texi`
   browser API key**, or its cross-origin Firestore reads will be rejected.
2. Add Silver Cab's domain to **App Check / reCAPTCHA Enterprise allowed domains**
   in `silver-texi`, deploy both clients with the site key, verify real tokens and
   successful submissions from both sites, then enable enforcement. Registration
   alone is not enough. See `shared-admin-completion.md`.
3. Confirm `WEBSITE_TAGGING_CUTOFF_ISO` matches the actual Silver Cab go-live time.

---

## 8. Deployment

Rules and indexes first, then the functions that rely on them, then the clients
that call those functions.

```powershell
# 1. Shared backend — silver-texi
cd "D:\Flutter\flutter projects\booking_website"
firebase use silver-texi
firebase deploy --only firestore:indexes        # wait until all indexes report READY
firebase deploy --only firestore:rules
npm --prefix functions run build
firebase deploy --only functions

# 2. Seed Silver Cab fares (dry run first — must not change any price)
npm --prefix functions run seed:fares -- --website=silver_cab
npm --prefix functions run seed:fares -- --website=silver_cab --commit

# 3. Admin portal + Northern website
npm run build
firebase deploy --only hosting

# 4. Silver Cab website
cd "D:\asad\websites\Silver Cab\silver_cad_website"
firebase use silver-cab-sydney-2026
npm run build
firebase deploy --only hosting                  # hosting target unchanged
```

Optional, only if the tag should be made explicit in historical data:

```powershell
npm --prefix functions run backfill:website-id            # dry run
npm --prefix functions run backfill:website-id -- --commit
```

The seed script only ever **creates** a fare document and refuses to overwrite an
existing one. The backfill only touches untagged bookings created before the
cutoff, writes a single field, and is idempotent.

### Rollback

Every step reverts independently.

| Step | Rollback |
| --- | --- |
| Either website's hosting | `firebase hosting:rollback` |
| Functions | redeploy the previous commit |
| Rules / indexes | redeploy the previous files; the added indexes are additive and harmless if left |
| Silver Cab fares | delete `settings/fare_silver_cab` to return to defaults |
| Northern fares | nothing to roll back — `settings/fare` is never written by this work |
| Backfill | opt-in, and only ever adds a field that the portal already infers |

---

## 9. Verification

Run in both repositories:

```
npm run lint
npm run typecheck
npm test
npm --prefix functions run build
npm run build
```

### Historical results from the initial integration (before panel restoration)

| Check | Northern / shared backend | Silver Cab |
| --- | --- | --- |
| `tsc --noEmit` | pass | pass |
| `eslint .` | pass (1 pre-existing error in `steps.tsx`, unrelated and present before this work) | pass, clean |
| `vitest run` | **167 passed**, 4 skipped (was 128) | **121 passed**, 4 skipped (was 110) |
| `functions` build | pass | pass (unchanged) |
| `next build` | pass, `/admin/messages` present | pass, `/admin` is now a single redirect route |

39 new tests in the shared repo and 11 in Silver Cab cover: the website registry
and label safety against untrusted input, fare-document isolation, the
untagged-record cutoff rule in both directions, the fingerprint binding, return-URL
routing, `bookingSource`/`websiteId` orthogonality, filter composition, the
query-pushdown guard, message validation and rate-limit key hashing, the
server-owned message state, the Firestore rules for the inbox, the required
indexes, and Silver Cab's shared-backend wiring and admin redirect.

### Verified without deploying

- Both bundles contain no secret-shaped strings.
- The shared project id is inlined only into Silver Cab's booking, contact, and
  admin bundles — the three surfaces that need it.
- Silver Cab's built `/admin` carries the meta refresh, the portal link, and
  `noindex, nofollow`, and is absent from `sitemap.xml`.
- Both hosting targets and all Silver Cab public/SEO routes are unchanged.
- Both scripts validate their arguments and exit non-zero before touching
  credentials.

### Requires deployment or credentials — not verified here

- Live Stripe Checkout redirect and the Silver Cab return URL.
- The real webhook endpoint end to end.
- App Check enforcement with the production reCAPTCHA key.
- The browser API key HTTP-referrer allowlist for cross-origin Firestore reads.
- Cross-origin callable behaviour from the real Silver Cab domain.
- A fare change in the portal reaching a live Silver Cab estimate, and a live
  booking status change reaching the Silver Cab customer view. Both work by
  construction — one document, one listener — but neither was exercised against a
  deployed backend.
