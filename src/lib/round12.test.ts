/** Round 12 fixes. */
import { describe, expect, it } from "vitest";
import { buildAnalysis } from "./engine/analyze";
import { buildBrief } from "./engine/brief";
import { splitRequests } from "./engine/requests";
import type { SourceDoc } from "./engine/types";

const ref = new Date(2026, 11, 14);
const typed = (text: string): SourceDoc[] => [{ id: "typed", name: "typed", kind: "text", text }];

describe("no stray quote markers in AI questions", () => {
  it("strips \">\" and similar before and after numbering, in the message and the mail link", async () => {
    const { assemble, cleanAiReply, mailtoLink } = await import("./reply");
    const raw = [">Will you provide the text and photos?", "2. >Do you already have a domain?", "> 3) Who will approve the site?", "» Any colours to use?", "&gt; Which pages do you need?"];
    const ai = cleanAiReply({ subject: "Q", goalLine: "", opening: "Thanks!", nextStep: "Next.", questions: raw, defaults: [">If not, I'll suggest some.", "", "", "", ""] });
    expect(ai.questions).toEqual(["Will you provide the text and photos?", "Do you already have a domain?", "Who will approve the site?", "Any colours to use?", "Which pages do you need?"]);
    expect(ai.defaults?.[0]).toBe("If not, I'll suggest some.");
    const reply = assemble({ style: "email", lang: "english", tone: "friendly", confirmed: [], questions: ai.questions }, ai);
    expect(reply.text).not.toMatch(/^\s*\d+\.\s*>/m);
    expect(decodeURIComponent(mailtoLink(reply))).not.toMatch(/\d+\. >/);
  });
});
