"use client";

import { useEffect, useState } from "react";
import { collection, getCountFromServer, query, where } from "firebase/firestore";
import { getClientDb, isFirebaseConfigured } from "@/lib/firebase";
import type { WebsiteId } from "@/features/websites/websites";

interface UnreadMessageCountOptions {
  websiteFilter?: "all" | WebsiteId;
  /** Recounts when this changes. */
  refreshKey?: unknown;
  enabled?: boolean;
}

/**
 * Unread enquiries, counted on the server rather than over the loaded page so it
 * stays correct once there are more than fit in one window. A one-off count, not
 * a listener, so it costs a single aggregation read each time it runs. Null until
 * known, or if the count fails.
 */
export function useUnreadMessageCount({
  websiteFilter = "all",
  refreshKey,
  enabled = true,
}: UnreadMessageCountOptions = {}) {
  const [unreadCount, setUnreadCount] = useState<number | null>(null);

  useEffect(() => {
    if (!isFirebaseConfigured || !enabled) {
      return;
    }

    let cancelled = false;

    async function countUnread() {
      try {
        const unreadQuery = query(
          collection(getClientDb(), "messages"),
          ...(websiteFilter === "all" ? [] : [where("websiteId", "==", websiteFilter)]),
          where("read", "==", false),
        );
        const snapshot = await getCountFromServer(unreadQuery);

        if (!cancelled) {
          setUnreadCount(snapshot.data().count);
        }
      } catch {
        // A failed count must not break the page; callers fall back or hide it.
        if (!cancelled) {
          setUnreadCount(null);
        }
      }
    }

    void countUnread();

    return () => {
      cancelled = true;
    };
  }, [enabled, refreshKey, websiteFilter]);

  return unreadCount;
}
