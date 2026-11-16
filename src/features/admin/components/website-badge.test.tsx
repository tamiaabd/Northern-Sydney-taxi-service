// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { WebsiteBadge } from "./website-badge";

afterEach(cleanup);
describe("booking website labels", () => {
  it.each(["sm", "md"] as const)("identifies Silver Cab Sydney in %s displays", (size) => {
    render(<WebsiteBadge websiteId="silver_cab" size={size} />);
    expect(screen.getByText("Silver Cab Sydney").className).toContain("text-sky-800");
  });
  it.each(["sm", "md"] as const)("identifies Airport Taxi in %s displays", (size) => {
    render(<WebsiteBadge websiteId="airport_taxi" size={size} />);
    expect(screen.getByText("Airport Taxi").className).toContain("text-teal-800");
  });
  it.each(["sm", "md"] as const)("renders no placeholder for other origins in %s displays", (size) => {
    for (const websiteId of ["northern_silver_taxi", undefined, null, "", "unknown", 42]) {
      const { container, unmount } = render(<WebsiteBadge websiteId={websiteId} size={size} />);
      expect(container.innerHTML).toBe("");
      unmount();
    }
  });
});
