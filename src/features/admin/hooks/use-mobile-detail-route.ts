"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";

/** Matches Tailwind's `max-lg`: below this the list and detail panels take turns. */
const COMPACT_LAYOUT_QUERY = "(max-width: 1023.98px)";
/** Marks history entries this hook pushed, so close() knows back stays in the portal. */
const PUSHED_DETAIL_STATE = "adminDetailPushed";

function subscribeToCompactLayout(onStoreChange: () => void) {
  const query = window.matchMedia(COMPACT_LAYOUT_QUERY);

  query.addEventListener("change", onStoreChange);
  return () => query.removeEventListener("change", onStoreChange);
}

function readCompactLayout() {
  return window.matchMedia(COMPACT_LAYOUT_QUERY).matches;
}

function getServerCompactLayout() {
  return false;
}

export function useIsCompactLayout() {
  return useSyncExternalStore(subscribeToCompactLayout, readCompactLayout, getServerCompactLayout);
}

function buildDetailUrl(param: string, id: string | null) {
  const params = new URLSearchParams(window.location.search);

  if (id === null) {
    params.delete(param);
  } else {
    params.set(param, id);
  }

  const search = params.toString();
  return `${window.location.pathname}${search ? `?${search}` : ""}`;
}

/**
 * Gives a list/detail screen a separate detail page on phones.
 *
 * The site is a static export, so there is no route per record. The record id
 * goes in a query param through the History API instead, which keeps the phone's
 * back button and swipe-back working. Desktop shows both panels and ignores it.
 */
export function useMobileDetailRoute(param: string) {
  const isCompact = useIsCompactLayout();
  const searchParams = useSearchParams();
  const openId = isCompact ? searchParams.get(param) : null;
  const listScrollYRef = useRef(0);
  const wasOpenRef = useRef(false);

  const open = useCallback(
    (id: string) => {
      if (!readCompactLayout()) return;

      if (!new URLSearchParams(window.location.search).has(param)) {
        listScrollYRef.current = window.scrollY;
      }
      window.history.pushState({ [PUSHED_DETAIL_STATE]: true }, "", buildDetailUrl(param, id));
    },
    [param],
  );

  const close = useCallback(() => {
    if ((window.history.state as Record<string, unknown> | null)?.[PUSHED_DETAIL_STATE]) {
      window.history.back();
    } else {
      // Opened from a link or a reload: back could leave the portal altogether.
      window.history.replaceState(null, "", buildDetailUrl(param, null));
    }
  }, [param]);

  useLayoutEffect(() => {
    if (openId !== null) {
      window.scrollTo(0, 0);
    } else if (wasOpenRef.current) {
      window.scrollTo(0, listScrollYRef.current);
    }
    wasOpenRef.current = openId !== null;
  }, [openId]);

  return { isCompact, openId, open, close };
}

/**
 * Closes the detail page when its record leaves the list, such as a booking that
 * was just closed. Without this the screen would fall through to another record.
 */
export function useCloseMissingDetail(isMissing: boolean, close: () => void) {
  useEffect(() => {
    if (isMissing) close();
  }, [close, isMissing]);
}
