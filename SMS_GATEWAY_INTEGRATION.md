# Android SMS Gateway connection

The website and Android app must use the **same Firebase project** and the same Firebase Authentication email/password account. The account must also have a document at `admins/{uid}` in Firestore, exactly like the website administrator.

## Callable Functions

Use the Firebase Functions region `us-central1` (or the value of `NEXT_PUBLIC_FIREBASE_FUNCTIONS_REGION`). The Android app must call these Firebase **callable** functions while signed in:

| Function | Request | Result / use |
| --- | --- | --- |
| `claimNextSmsJob` | `{}` | Returns `{ job: null }` or `{ job: { id, phone, message, type, bookingId } }`. Poll immediately on start; after empty responses back off 15, 30, then 60 seconds, capped at 60. Reset after receiving work. |
| `reportSmsJob` | `{ jobId, status: "sent" }` | Call after Android reports the SMS was sent to the carrier. |
| `reportSmsJob` | `{ jobId, status: "failed", errorMessage }` | Call if Android cannot send the SMS. |

The app must use Android's SIM SMS API after claiming a job. Do not use the Messaging app UI. A job is marked `sending` before it is returned, so report the result for every claimed job.

## Website functions

- `createManualSmsJob({ phone, message })` creates an SMS from the website admin page.
- `assignBookingRider({ bookingId, riderPhone, requestId })` stores the latest rider assignment and queues the booking's dispatch details for that rider.
- `updateBookingTaxi({ bookingId, taxiNumber, requestId })` stores a replacement taxi number and queues the taxi-only customer update; website bookings fall back to email when no valid SMS number is available.
- `retrySmsJob({ jobId })` moves a failed or stuck job back to `pending`.
- A booking confirmation job is created automatically in the same database transaction as every new booking.

Rider and taxi jobs keep `type: "manual"` for Android compatibility. Their Firestore records include `purpose: "rider_assignment"` or `purpose: "taxi_update"` for the admin history. The Android gateway does not need special handling for these purposes.

All functions reject users who are not present in Firestore's `admins` collection. SMS jobs cannot be created or altered directly from a browser or the Android app; only the protected functions can do that.

## Deploy

Deploy the website and backend together after checking the environment values:

```powershell
npm run build
firebase deploy --only functions,firestore:rules,firestore:indexes,hosting
```

After deployment, log in on the Android phone with the same admin email/password, grant SMS permission, enable Gateway mode, and submit a manual SMS from `/admin` â†’ **SMS**.
