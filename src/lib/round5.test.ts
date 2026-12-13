/** Round 5 fixes: telling an edited request from a different one. */
import { describe, expect, it } from "vitest";
import { likeness } from "./drafts";

describe("an edited request vs a new one", () => {
  const original = "Need a logo for my bakery Sweet Crumbs by 20 December, budget 8000.";

  it("an edit (a date or budget changed, a line added) stays above half alike", () => {
    expect(likeness(original, "Need a logo for my bakery Sweet Crumbs by 24 December, budget 10000.")).toBeGreaterThanOrEqual(0.5);
    expect(likeness(original, original + " Colours: pink and brown.")).toBeGreaterThanOrEqual(0.5);
  });

  it("another client's request is far below", () => {
    expect(likeness(original, "Website for my gym with class booking, ₹25,000, by 15 Jan.")).toBeLessThan(0.2);
    expect(likeness(original, "")).toBe(0);
  });
});
