"use client";

import { useEffect, useSyncExternalStore } from "react";
import { resumeBookingSubmission } from "../lib/background-submission";
import { useBookingSubmissionStore } from "../store/booking-submission-store";
import { useBookingStore } from "../store/booking-store";

export function BookingSubmissionProvider() {
  const pending = useBookingSubmissionStore((state) => state.pending);
  const hydrated = useSyncExternalStore(
    (notify) => {
      const stopSubmission = useBookingSubmissionStore.persist.onFinishHydration(notify);
      const stopForm = useBookingStore.persist.onFinishHydration(notify);
      return () => { stopSubmission(); stopForm(); };
    },
    () => useBookingSubmissionStore.persist.hasHydrated() && useBookingStore.persist.hasHydrated(),
    () => false,
  );

  useEffect(() => {
    if (hydrated && pending?.status === "sending") void resumeBookingSubmission();
  }, [hydrated, pending]);
  return null;
}
