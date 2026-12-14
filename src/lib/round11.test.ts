/** Round 11 fixes. */
import { describe, expect, it } from "vitest";
import { buildAnalysis } from "./engine/analyze";
import { buildBrief } from "./engine/brief";
import { splitRequests } from "./engine/requests";
import type { SourceDoc } from "./engine/types";

const ref = new Date(2026, 11, 14);
const typed = (text: string): SourceDoc[] => [{ id: "typed", name: "typed", kind: "text", text }];

describe("uploads from different clients are separate requests", () => {
  it("a coaching institute's PDF and a photographer's screenshot give two named requests", () => {
    const parts = splitRequests(
      [
        { id: "f1", name: "brochure.pdf", kind: "pdf", text: "Excel Coaching Institute\nWe are a coaching institute in Kota preparing students for JEE and NEET. We need a new website with course details and faculty profiles. Budget: Rs 60,000." },
        { id: "f2", name: "chat.png", kind: "image", text: "Priya Lens Photography\nHi! I am a wedding photographer. Need a portfolio website to show my work, around 4 pages. Budget 25k." },
      ] as SourceDoc[],
      ref,
    );
    expect(parts.map((p) => p.label)).toEqual(["Website for Excel Coaching Institute", "Website for Priya Lens Photography"]);
  });
  it("a chat screenshot from someone else is named for its sender, never a fragment", () => {
    const parts = splitRequests(
      [
        { id: "f1", name: "a.pdf", kind: "pdf", text: "Bright Future Academy - website requirements. 5 pages, online fee payment. Budget 80000." },
        { id: "f2", name: "b.jpg", kind: "image", text: "[10/12/26, 4:05 pm] Rahul Shoots: bhai mujhe ek logo chahiye apne photography business ke liye, budget 5000, next week tak" },
      ] as SourceDoc[],
      ref,
    );
    expect(parts.map((p) => p.label)).toEqual(["Website for Bright Future Academy", "Logo for Rahul Shoots"]);
    expect(splitRequests(typed("We coach students for JEE and NEET and need a website. Budget 50000."), ref)[0].label).not.toMatch(/jee/i);
  });
});
