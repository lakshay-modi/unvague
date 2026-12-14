/** Round 9 fixes. */
import { describe, expect, it } from "vitest";
import { splitRequests, titleOf } from "./engine/requests";
import type { SourceDoc } from "./engine/types";

const ref = new Date(2026, 11, 14);
const typed = (text: string): SourceDoc[] => [{ id: "typed", name: "typed", kind: "text", text }];

describe("one client's email is one request", () => {
  it("a signed email that mentions the current site and a second job is not split", () => {
    const email = `Dear Sir,

Our current website is very old and hard to update. We are a law firm in Pune and need a new website for our law firm with 5 pages, budget Rs. 60,000. We also need a logo refresh for the firm, budget 10000, by 20 February.

Regards,
Anil Deshpande
Deshpande & Co.`;
    const parts = splitRequests(typed(email), ref);
    expect(parts).toHaveLength(1);
    expect(parts[0].label).not.toMatch(/current/i);
  });

  it("names the request after the firm the email speaks for", () => {
    const email = `Dear Sir/Madam,

I am writing on behalf of Kapoor Legal Associates, a law firm based in Delhi. Our current website was built in 2015. We would like a new website with four pages.

Warm regards,
Ritu Kapoor`;
    expect(titleOf(typed(email))).toBe("Website for Kapoor Legal Associates");
  });

  it("never names a request after the age of the old site", () => {
    expect(titleOf(typed("Our current website is outdated. Need a new website for my gym, 6 pages, budget 30k by March."))).toBe("Website for the gym");
    expect(titleOf(typed("Our old website is slow. We want a new one, 4 pages, 20k."))).not.toMatch(/old|current/i);
  });

  it("still splits two kinds of work a typed message asks for", () => {
    const parts = splitRequests(typed("Hi, I'm Meera from Sattva Yoga. We need a website for our studio and also Instagram posts, total 60k, before Navratri."), ref);
    expect(parts.map((p) => p.label)).toEqual(["Website for Sattva Yoga", "Instagram posts for Sattva Yoga"]);
  });
});
