# Silver taxi Sydney Booking Website

Next.js booking flow with Google Maps, Places autocomplete, map-click pickup/destination selection, route drawing, Firebase booking submission, and an admin dispatch dashboard.

## Start

```powershell
npm install
npm run dev
```

Open `http://localhost:3000`. If you use `http://127.0.0.1:3000`, add that host to your Google Maps key restrictions too.

## Google Maps Setup

Paste your browser-restricted Google Maps API key in `.env.local` in the project root:

```env
NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=your_google_maps_key_here
```

Get the key from Google Cloud Console:

1. Select your project.
2. Open **APIs & Services** > **Library**.
3. Enable billing, then enable these APIs:

- Maps JavaScript API
- Places API
- Directions API
- Distance Matrix API
- Geocoding API

4. Open **APIs & Services** > **Credentials**.
5. Click **Create credentials** > **API key**.
6. Open the key settings and restrict it:
   - Application restrictions: **Websites**
   - Website restrictions for local testing: `http://localhost:3000/*` and `http://127.0.0.1:3000/*`
   - Add your production website later, for example: `https://yourdomain.com/*`
   - API restrictions: select only the five APIs listed above.

Restart `npm run dev` after changing `.env.local`.

For trusted server-side pricing, also set a server Maps key for Cloud Functions:

```powershell
firebase functions:secrets:set GOOGLE_MAPS_SERVER_API_KEY
```

Use a server-restricted key that can call Distance Matrix API.

## Firebase Setup

Create or open the Firebase project from `.firebaserc`:

```json
silver-texi
```

Enable these Firebase products:

- Firestore Database
- Authentication with Email/Password provider
- Cloud Functions
- Hosting

Create a Firebase Web App in Project Settings and copy its config values into `.env.local`:

```env
NEXT_PUBLIC_FIREBASE_API_KEY=...
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=silver-texi.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=silver-texi
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=silver-texi.appspot.com
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...
NEXT_PUBLIC_FIREBASE_APP_ID=...
NEXT_PUBLIC_FIREBASE_FUNCTIONS_REGION=us-central1
```

## Stripe Setup

Stripe is used through hosted Checkout. Customers authorize the exact disclosed payment total (ride fare plus any eligible website card surcharge), and the admin dashboard captures that locked amount only when the ride is marked `completed`.

The frontend does not need a Stripe publishable key. Keep `sk_...` keys only in Cloud Functions secrets.

Set the Cloud Functions secrets:

```powershell
firebase functions:secrets:set STRIPE_SECRET_KEY
firebase functions:secrets:set STRIPE_WEBHOOK_SECRET
```

Set the app base URL for Checkout return URLs. For local emulator work this can stay as `http://localhost:3000`; for production set it to your deployed Hosting domain:

```env
APP_BASE_URL=https://yourdomain.com
STRIPE_SURCHARGE_PAYMENT_METHOD_CONFIGURATION_ID=pmc_your_reviewed_card_configuration
ONLINE_SURCHARGE_OCTOBER_2026_VERIFIED=false
```

Create a Stripe webhook endpoint pointing to the deployed `stripeWebhook` function and subscribe to:

- `checkout.session.completed`
- `checkout.session.expired`
- `payment_intent.succeeded`
- `payment_intent.canceled`
- `payment_intent.payment_failed`
- `refund.created`
- `refund.updated`
- `refund.failed`

## Resend Email Setup

Cloud Functions sends admin notifications immediately after a website booking is saved. The Resend API key stays server-side in Firebase Functions secrets.

Set the Cloud Functions secret:

```powershell
firebase functions:secrets:set RESEND_API_KEY
```

Verify `northernsilvertaxisydney.com.au` in Resend before production sending. By default, Northern booking emails are sent from `Northern Silver Taxi Sydney <book@northernsilvertaxisydney.com.au>` to `silvercabsydney6@gmail.com`; Silver Cab uses its configured booking address.

Override the defaults with Cloud Functions runtime parameters if needed:

```env
RESEND_ADMIN_EMAIL=silvercabsydney6@gmail.com
RESEND_FROM_EMAIL="Northern Silver Taxi Sydney <book@northernsilvertaxisydney.com.au>"
```

Install and build the backend when needed:

```powershell
cd functions
npm install
npm run build
```

Deploy Firestore rules, Functions, and Hosting in that order:

```powershell
firebase deploy --only firestore:rules
npm --prefix functions run build
firebase deploy --only functions
npm run build
firebase deploy --only hosting
```

## Admin Access

1. Create an admin user in Firebase Authentication.
2. Copy that user's UID.
3. In Firestore, create `admins/{uid}` with any simple field, for example `{ "role": "admin" }`.
4. Open `/admin` and sign in with that email/password.

### Multiple booking recipients

Open `/admin/bookings` and select the **Recipients** tab to add, edit, pause, or delete internal notification recipients. Each recipient can subscribe to Northern Silver Taxi, Silver Cab Sydney, or both, using email, SMS, or both channels. A maximum of 25 recipients can be active at once.

Only website bookings trigger these notifications, and online bookings trigger them only once Stripe authorizes the payment. Email recipients receive the full booking email individually, while SMS recipients receive a concise booking summary and admin link through the connected Android SMS gateway. If a brand has no matching active email recipient, or every recipient email fails, the existing brand email above is used. Recipient contact details are readable only by allowlisted admins, and every change is validated by an authenticated Cloud Function.

## Customer Emails From the Admin

Admin actions send the customer nothing unless the admin chooses to. Status changes, taxi numbers, arrival updates, refunds and new call bookings each show a popup with **SMS** and **Email** tick boxes, both unticked. Leaving both unticked does the action without a message, and **Cancel** does nothing. An email uses the same text as its SMS. The popup is skipped when the booking has no valid phone number or email address. Customer cancellations and refunds made directly in Stripe have no admin to ask, so they send both automatically. Assigning a rider always sends the rider their job SMS.

Open bookings have an **Edit** button beside **Copy**. Before saving, the admin chooses whether to send the update by customer SMS, customer email and rider SMS; all three start unticked. Card-paid fares are locked, because a Stripe authorization cannot be raised. Each save is recorded in the `edits` subcollection of the booking.

**SMS history** appears on both **Messages** and **Call bookings** and lists the latest 80 SMS of every status, including those still waiting for the Android gateway. The **New SMS** button on those pages opens a popup for typing one SMS to any number. A number with no country code is read as Australian. The popup shows the SMS status live, and the send counts toward the limit of 60 manual SMS per hour for each admin.

The booking details show the latest customer email and its result. A failed email can be sent again with **Retry email**.

Bookings are stored in `bookings/{bookingId}` with status `payment_pending` until Stripe authorizes the card, then `pending`. Admins update status through a Cloud Function so `completed` captures payment and `rejected`/`cancelled` release uncaptured authorizations.

## Booking Flow

- Select pickup and destination from the form using Google Places autocomplete.
- Or click the map once for pickup and a second time for destination.
- Use the map toggle to replace either pickup or destination after both points are set.
- The app draws the driving route, shows markers, updates distance/duration, and recalculates the fare.
- Payment checkout calls a Firebase Cloud Function, which recalculates distance and fare server-side, creates a Stripe hosted Checkout Session, stores the booking in Firestore, and redirects the customer to Stripe.
- Stripe webhook confirmation moves authorized bookings into the dispatch queue.
- Payment is captured only when admin marks the ride `completed`.

## Browser Extension Warning

If React shows a hydration warning containing attributes like `bis_skin_checked` or `data-gr-ext-installed`, it is caused by browser extensions changing the page before React loads. Test in Incognito or disable extensions for `localhost`.
