"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { BookingRequestPayload } from "../types/booking";

export interface PendingSubmission {
  status: "sending" | "failed";
  payload: BookingRequestPayload;
  error: string | null;
  canReview: boolean;
}

interface SubmissionState {
  pending: PendingSubmission | null;
  begin: (payload: BookingRequestPayload) => boolean;
  retry: () => void;
  clear: () => void;
}

// Keep the immutable request separate from the editable form. Navigation and
// hydration must never replace an in-flight request with today's form values.
export const useBookingSubmissionStore = create<SubmissionState>()(
  persist(
    (set, get) => ({
      pending: null,
      begin: (payload) => {
        if (get().pending) return false;
        const snapshot = JSON.parse(JSON.stringify(payload)) as BookingRequestPayload;
        set({ pending: { status: "sending", payload: snapshot, error: null, canReview: false } });
        return true;
      },
      retry: () => set((state) => ({
        pending: state.pending ? { ...state.pending, status: "sending", error: null } : null,
      })),
      clear: () => set({ pending: null }),
    }),
    { name: "northern-taxi-pending-submission", partialize: ({ pending }) => ({ pending }) },
  ),
);
