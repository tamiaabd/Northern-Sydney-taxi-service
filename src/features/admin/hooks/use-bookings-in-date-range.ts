"use client";

import { useEffect, useMemo, useState } from "react";
import {
  collection,
  onSnapshot,
  query,
  Timestamp,
  where,
  type Firestore,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { parseSydneyDateTimeLocal } from "@/features/booking/lib/fare-config";
import type { BookingRecord } from "@/features/booking/types/booking";
import { visibleBookingRecords } from "@/features/admin/lib/admin-bookings";
import type { DateBounds } from "@/features/admin/lib/booking-calendar";

interface KeyedDocs {
  key: string;
  docs: QueryDocumentSnapshot[];
}

export interface BookingsInDateRange {
  bookings: BookingRecord[];
  loading: boolean;
  error: string | null;
}

/**
 * Live bookings whose calendar day falls in [start, endExclusive), independent
 * of the dashboard's newest-first paging, so old and far-future days are complete.
 *
 * Scheduled jobs match on their Sydney-local `scheduledAt` string (which sorts
 * like a date); "Book for now" jobs have no pickup time and match on the Sydney
 * day they were received. The second query needs the `bookingType + createdAt`
 * composite index in firestore.indexes.json.
 */
export function useBookingsInDateRange(
  db: Firestore | null,
  bounds: DateBounds | null,
): BookingsInDateRange {
  const start = bounds?.start ?? null;
  const endExclusive = bounds?.endExclusive ?? null;
  const rangeKey = db && start && endExclusive ? `${start}|${endExclusive}` : null;
  const [scheduled, setScheduled] = useState<KeyedDocs | null>(null);
  const [bookNow, setBookNow] = useState<KeyedDocs | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);

  useEffect(() => {
    if (!db || !start || !endExclusive) {
      return;
    }

    const key = `${start}|${endExclusive}`;
    const bookings = collection(db, "bookings");
    const receivedFrom = parseSydneyDateTimeLocal(`${start}T00:00`);
    const receivedUntil = parseSydneyDateTimeLocal(`${endExclusive}T00:00`);
    const handleError = (snapshotError: Error) => setError({ key, message: snapshotError.message });

    const unsubscribeScheduled = onSnapshot(
      query(bookings, where("scheduledAt", ">=", start), where("scheduledAt", "<", endExclusive)),
      (snapshot) => setScheduled({ key, docs: snapshot.docs }),
      handleError,
    );
    const unsubscribeBookNow =
      receivedFrom && receivedUntil
        ? onSnapshot(
            query(
              bookings,
              where("bookingType", "==", "now"),
              where("createdAt", ">=", Timestamp.fromDate(receivedFrom)),
              where("createdAt", "<", Timestamp.fromDate(receivedUntil)),
            ),
            (snapshot) => setBookNow({ key, docs: snapshot.docs }),
            handleError,
          )
        : () => {};

    return () => {
      unsubscribeScheduled();
      unsubscribeBookNow();
    };
  }, [db, start, endExclusive]);

  return useMemo(() => {
    if (!rangeKey) {
      return { bookings: [], loading: false, error: null };
    }

    // Results tagged with an older range belong to the previous selection.
    const scheduledDocs = scheduled?.key === rangeKey ? scheduled.docs : null;
    const bookNowDocs = bookNow?.key === rangeKey ? bookNow.docs : null;
    const currentError = error?.key === rangeKey ? error.message : null;
    const docsById = new Map<string, QueryDocumentSnapshot>();

    for (const bookingDoc of [...(scheduledDocs ?? []), ...(bookNowDocs ?? [])]) {
      docsById.set(bookingDoc.id, bookingDoc);
    }

    return {
      bookings: visibleBookingRecords([...docsById.values()]),
      loading: !currentError && (scheduledDocs === null || bookNowDocs === null),
      error: currentError,
    };
  }, [bookNow, error, rangeKey, scheduled]);
}
