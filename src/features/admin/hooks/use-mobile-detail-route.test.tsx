// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCloseMissingDetail, useMobileDetailRoute } from "./use-mobile-detail-route";

let locationSearch = "";

// Next feeds pushState and replaceState into useSearchParams; this does the same.
vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");

  return {
    useSearchParams: () =>
      new URLSearchParams(
        useSyncExternalStore(
          (onChange) => {
            window.addEventListener("test-url-change", onChange);
            return () => window.removeEventListener("test-url-change", onChange);
          },
          () => locationSearch,
        ),
      ),
  };
});

function syncUrl() {
  act(() => {
    locationSearch = window.location.search;
    window.dispatchEvent(new Event("test-url-change"));
  });
}

function setViewport(isCompact: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: isCompact,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
}

function setScrollY(value: number) {
  Object.defineProperty(window, "scrollY", { configurable: true, value });
}

beforeEach(() => {
  window.history.replaceState(null, "", "/admin/bookings");
  locationSearch = "";
  setViewport(true);
  setScrollY(0);
  window.scrollTo = vi.fn();
});

afterEach(cleanup);

describe("useMobileDetailRoute", () => {
  it("pushes the record into the URL and keeps the existing filters", () => {
    window.history.replaceState(null, "", "/admin/bookings?from=2026-09-01&to=2026-09-02");
    locationSearch = window.location.search;
    const { result } = renderHook(() => useMobileDetailRoute("booking"));
    const historyLength = window.history.length;

    act(() => result.current.open("abc"));
    syncUrl();

    expect(window.location.search).toBe("?from=2026-09-01&to=2026-09-02&booking=abc");
    expect(window.history.length).toBe(historyLength + 1);
    expect(result.current.openId).toBe("abc");
  });

  it("goes back through history when it opened the record itself", () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const { result } = renderHook(() => useMobileDetailRoute("booking"));

    act(() => result.current.open("abc"));
    act(() => result.current.close());

    expect(back).toHaveBeenCalledOnce();
    back.mockRestore();
  });

  it("stays in the portal when closing a record opened from a link", () => {
    window.history.replaceState(null, "", "/admin/bookings?from=2026-09-01&to=2026-09-02&booking=abc");
    locationSearch = window.location.search;
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const { result } = renderHook(() => useMobileDetailRoute("booking"));

    expect(result.current.openId).toBe("abc");

    act(() => result.current.close());
    syncUrl();

    expect(back).not.toHaveBeenCalled();
    expect(window.location.search).toBe("?from=2026-09-01&to=2026-09-02");
    expect(result.current.openId).toBeNull();
    back.mockRestore();
  });

  it("returns to the same place in the list", () => {
    const { result } = renderHook(() => useMobileDetailRoute("booking"));

    setScrollY(640);
    act(() => result.current.open("abc"));
    syncUrl();
    expect(window.scrollTo).toHaveBeenLastCalledWith(0, 0);

    window.history.replaceState(null, "", "/admin/bookings");
    syncUrl();
    expect(window.scrollTo).toHaveBeenLastCalledWith(0, 640);
  });

  it("keeps the list position when moving between linked jobs", () => {
    const { result } = renderHook(() => useMobileDetailRoute("booking"));

    setScrollY(640);
    act(() => result.current.open("outbound"));
    syncUrl();

    setScrollY(0);
    act(() => result.current.open("return"));
    syncUrl();

    window.history.replaceState(null, "", "/admin/bookings");
    syncUrl();
    expect(window.scrollTo).toHaveBeenLastCalledWith(0, 640);
  });

  it("does nothing on desktop, where both panels are visible", () => {
    setViewport(false);
    window.history.replaceState(null, "", "/admin/bookings?booking=abc");
    locationSearch = window.location.search;
    const { result } = renderHook(() => useMobileDetailRoute("booking"));

    expect(result.current.openId).toBeNull();

    act(() => result.current.open("other"));

    expect(window.location.search).toBe("?booking=abc");
    expect(window.scrollTo).not.toHaveBeenCalled();
  });
});

describe("useCloseMissingDetail", () => {
  it("closes once when the open record leaves the list", () => {
    const close = vi.fn();
    const { rerender } = renderHook(({ isMissing }) => useCloseMissingDetail(isMissing, close), {
      initialProps: { isMissing: false },
    });

    expect(close).not.toHaveBeenCalled();

    rerender({ isMissing: true });
    rerender({ isMissing: true });

    expect(close).toHaveBeenCalledOnce();
  });
});
