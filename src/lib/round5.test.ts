/** Round 5 fixes: telling an edited request from a different one; spotting a cut-off OCR model. */
import { describe, expect, it } from "vitest";
import { likeness } from "./drafts";
import { modelLooksWhole } from "./ocr-cache";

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

describe("a cached language model cut short is spotted", () => {
  // A model file: how many parts, where each begins (-1: not present), then the parts.
  const model = (size: number, starts: number[]) => {
    const data = new Uint8Array(size);
    const view = new DataView(data.buffer);
    view.setInt32(0, starts.length, true);
    starts.forEach((at, i) => view.setBigInt64(4 + i * 8, BigInt(at), true));
    return data;
  };
  const starts = [196, -1, -1, 5000, -1, 90000];

  it("a whole model passes", () => {
    expect(modelLooksWhole(model(100_000, starts))).toBe(true);
  });

  it("the same model cut off passes no more, nor does anything that isn't a model", () => {
    expect(modelLooksWhole(model(100_000, starts).slice(0, 50_000))).toBe(false);
    expect(modelLooksWhole(new Uint8Array(8))).toBe(false);
    expect(modelLooksWhole("eng.traineddata")).toBe(false);
    expect(modelLooksWhole(undefined)).toBe(false);
  });
});
