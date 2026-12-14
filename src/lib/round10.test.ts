/** Round 10 fixes. */
import { describe, expect, it } from "vitest";
import { buildAnalysis } from "./engine/analyze";
import { buildBrief } from "./engine/brief";
import type { SourceDoc } from "./engine/types";
import { checkAiReply, confirmedLines, type ReplyInput } from "./reply";
import { askIn } from "./phrasing";

const ref = new Date(2026, 11, 14);
const typed = (text: string): SourceDoc[] => [{ id: "typed", name: "typed", kind: "text", text }];

export const CA_EMAIL = `Dear Sir/Madam,

We are Mehra & Sons Chartered Accountants, a CA firm in Indore serving small businesses for over twenty years. We would like a professional website with five pages: Home, Services, About Us, Our Team and Contact Us.

The site should look trustworthy and modern, and clients should be able to send us an enquiry. Our budget is Rs 50,000 and we need the website live before 15 Feb 2027.

Kindly share your quotation and timeline.

Regards,
Suresh Mehra
Partner, Mehra & Sons Chartered Accountants`;

describe("the AI email for a long formal CA-firm email passes the check", () => {
  const a = buildAnalysis(typed(CA_EMAIL), null, {}, undefined, ref);
  const brief = buildBrief(a, ref);
  const questions = a.questions.map((q) => askIn(q, "english", a.projectType));
  const input: ReplyInput = {
    style: "email",
    lang: "english",
    tone: "formal",
    confirmed: confirmedLines(brief, "english"),
    questions,
    clientAsks: ["Kindly share your quotation and timeline."],
    goal: "Website for Mehra & Sons Chartered Accountants",
    clientBusiness: "Mehra & Sons Chartered Accountants",
    clientName: "Suresh",
    said: a.items.flatMap((i) => (i.status === "confirmed" && i.receipt ? [i.receipt.quote] : [])),
  };
  const draft = (opening: string) => ({ subject: "Questions about the Mehra & Sons Chartered Accountants website", goalLine: "", opening, nextStep: "I will share the quotation and timeline with the final brief.", questions });

  it.each([
    "We note the website must be live before 15 Feb 2027.",
    "Your budget of Rs 50,000 is noted.",
    "The five pages are Home, Services, About Us, Our Team and Contact Us.",
    "The site should be live by Sunday, 14 February 2027.",
  ])("accepts: %s", (opening) => {
    expect(checkAiReply(input, draft(opening))).toEqual([]);
  });

  it("still rejects a date and an amount nobody wrote", () => {
    const problems = checkAiReply(input, draft("We can go live by 20 March for Rs 75,000."));
    expect(problems.join(" ")).toMatch(/20|75/);
  });
});

describe("review titles are never numbered", () => {
  it("a second gym website keeps its name, or takes the business name, never \"(2)\"", async () => {
    const { distinctTitle, plainTitle, upgrade } = await import("./drafts");
    const saved = [{ id: "a", title: "Website for the gym" }];
    expect(distinctTitle("Website for the gym", saved)).toBe("Website for the gym");
    expect(distinctTitle("Website for the gym", saved, undefined, "Website for Iron Temple Fitness")).toBe("Website for Iron Temple Fitness");
    expect(plainTitle("Website for the gym (2)")).toBe("Website for the gym");
    const old = upgrade({ id: "b", title: "Website for the gym (2)", brief: { fields: [], deliverables: [] }, questions: [] } as never);
    expect(old.title).toBe("Website for the gym");
  });
});
