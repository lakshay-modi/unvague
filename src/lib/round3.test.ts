import { describe, expect, it } from "vitest";
import { buildAnalysis } from "./engine/analyze";
import { buildBrief } from "./engine/brief";
import { kindOf } from "./extract";
import {
  assemble,
  basisOf,
  checkAiReply,
  cleanAiReply,
  confirmedLines,
  detectLang,
  mailtoLink,
  templateReply,
  unsupportedClaims,
  type ReplyInput,
} from "./reply";
import { formatTime, isAudio, readSegments, timeAt } from "./transcript";

const ref = new Date(2026, 11, 7);
const briefOf = (text: string) => {
  const sources = [{ id: "s1", name: "m", kind: "text" as const, text }];
  const a = buildAnalysis(sources, null, {}, undefined, ref);
  return { a, brief: buildBrief(a), sources };
};

describe("voice notes", () => {
  it("recognises WhatsApp and recorded audio files", () => {
    expect(isAudio("PTT-20261207-WA0003.opus")).toBe(true);
    expect(isAudio("note", "audio/webm")).toBe(true);
    expect(isAudio("brief.pdf", "application/pdf")).toBe(false);
    expect(kindOf(new File(["x"], "Voice note.m4a"))).toBe("audio");
    expect(kindOf(new File(["x"], "shot.png", { type: "image/png" }))).toBe("image");
  });

  it("turns Whisper's answer into one line per segment", () => {
    const r = readSegments({
      text: " Bhai website chahiye. Budget 15000 hai.",
      duration: 9.4,
      segments: [
        { start: 0, end: 3.2, text: " Bhai website chahiye." },
        { start: 3.2, end: 9.4, text: " Budget 15000 hai." },
      ],
    });
    expect(r.text).toBe("Bhai website chahiye.\nBudget 15000 hai.");
    expect(r.duration).toBe(9.4);
    // Cloudflare puts the duration under transcription_info and may send no segments.
    const cf = readSegments({ text: "Need a logo.", transcription_info: { duration: 2 } });
    expect(cf.segments).toHaveLength(1);
    expect(cf.duration).toBe(2);
  });

  it("splits a long segment into sentences at their first word, for Groq and Cloudflare shapes", () => {
    const text = " Hi, I need a website for my bakery. It should have a menu. My budget is 15000 rupees.";
    const words = [
      ["Hi", 0.0], ["I", 0.6], ["need", 0.8], ["a", 1.0], ["website", 1.1], ["for", 1.6], ["my", 1.8], ["bakery", 2.0],
      ["It", 3.1], ["should", 3.3], ["have", 3.6], ["a", 3.8], ["menu", 4.0],
      ["My", 5.2], ["budget", 5.5], ["is", 5.9], ["15000", 6.1], ["rupees", 6.8],
    ].map(([word, start]) => ({ word, start, end: (start as number) + 0.2 }));
    const groq = readSegments({ text, duration: 7.4, segments: [{ start: 0, end: 7.4, text }], words });
    expect(groq.segments.map((x) => x.start)).toEqual([0, 3.1, 5.2]);
    expect(groq.text).toBe("Hi, I need a website for my bakery.\nIt should have a menu.\nMy budget is 15000 rupees.");
    expect(timeAt(groq.text, groq.segments, groq.text.indexOf("15000"))).toBe(5.2);

    const cf = readSegments({ text, segments: [{ start: 0, end: 7.4, text, words: words.map((w) => ({ ...w, word: ` ${w.word}` })) }] });
    expect(cf.segments.map((x) => x.start)).toEqual([0, 3.1, 5.2]);

    // A sentence whose first word has no timing stays with the one before it.
    const gap = readSegments({ text, segments: [{ start: 0, end: 7.4, text }], words: words.filter((w) => w.word !== "It") });
    expect(gap.segments.map((x) => x.start)).toEqual([0, 5.2]);
    expect(gap.segments[0].text).toBe("Hi, I need a website for my bakery. It should have a menu.");

    // The browser re-reads the server's answer (no word timings): it must come back unchanged.
    expect(readSegments(groq).segments).toEqual(groq.segments);
  });

  it("finds when a quote was said, even after the user fixed another line", () => {
    const segments = [
      { start: 0, end: 3, text: "Bhai website chahiye." },
      { start: 3, end: 7, text: "Budget 15000 hai." },
      { start: 7, end: 11, text: "10 din me chahiye." },
    ];
    const text = "Bhai website chahiye.\nBudget 15000 hai.\n10 din me chahiye.";
    expect(timeAt(text, segments, text.indexOf("15000"))).toBe(3);
    expect(timeAt(text, segments, text.indexOf("10 din"))).toBe(7);
    // The user corrected a misheard word in line 2: line 3 still has its time, line 2 has none.
    const fixed = "Bhai website chahiye.\nBudget 18000 hai.\n10 din me chahiye.";
    expect(timeAt(fixed, segments, fixed.indexOf("18000"))).toBeNull();
    expect(timeAt(fixed, segments, fixed.indexOf("10 din"))).toBe(7);
    expect(timeAt(text, undefined, 0)).toBeNull();
    expect(formatTime(75.9)).toBe("1:15");
  });
});

describe("ready-to-send reply", () => {
  it("detects Hinglish from the client's own words", () => {
    expect(detectLang([{ text: "Bhai mujhe apni dukaan ke liye ek website chahiye, budget 15000 hai aur 10 din me chahiye." }])).toBe("hinglish");
    expect(detectLang([{ text: "Need a modern website for our café, quickly. Keep it simple." }])).toBe("english");
  });

  it("recaps only confirmed points", () => {
    const { brief } = briefOf("Need a logo for my bakery by 20 December. Budget around ₹8,000.");
    const lines = confirmedLines(brief);
    expect(lines.some((l) => l.startsWith("Deliverable:"))).toBe(true);
    expect(lines.some((l) => /8,000/.test(l))).toBe(true);
    expect(lines.every((l) => !/To be confirmed/.test(l))).toBe(true);
  });

  const input: ReplyInput = {
    style: "whatsapp",
    lang: "english",
    confirmed: ["Deliverable: A logo for my bakery", "Deadline: 20 December", "Budget: ₹8,000"],
    questions: ["What colours do you like?", "How many logo options do you want to see?"],
    clientName: "Priya",
    userName: "Asha",
    business: "Asha Designs",
  };

  it("builds both styles: WhatsApp informal, email formal with subject, recap and sign-off", () => {
    const wa = templateReply(input);
    expect(wa.text).toMatch(/^Hi Priya!/);
    expect(wa.text).toContain("1. What colours do you like?\n2. How many logo options");
    expect(wa.text).toMatch(/Asha\nAsha Designs$/);
    expect(wa.subject).toBeUndefined();

    const mail = templateReply({ ...input, style: "email", lang: "hinglish" });
    expect(mail.subject).toBeTruthy();
    expect(mail.text).toMatch(/^Dear Priya,/);
    expect(mail.text).toContain("- Budget: ₹8,000");
    expect(mail.text).toMatch(/Best regards,\nAsha\nAsha Designs$/);
    // Email stays formal English even for a Hinglish client.
    expect(mail.text).not.toMatch(/chahiye|sawaal/);
    expect(mailtoLink(mail)).toMatch(/^mailto:\?subject=.+&body=Dear%20Priya/);

    const hi = templateReply({ ...input, lang: "hinglish", clientName: "" });
    expect(hi.text).toMatch(/^Hi!/);
    expect(hi.text).toContain("sawaal");
  });

  it("blocks any price, date or number that isn't in the brief or the questions", () => {
    const allowed = input.confirmed.concat(input.questions).join("\n");
    expect(unsupportedClaims("Your budget of ₹8,000 works and I can deliver by 20 December.", allowed)).toEqual([]);
    expect(unsupportedClaims("Budget 8k is fine.", allowed)).toEqual([]);
    expect(unsupportedClaims("I can finish by Friday for ₹10,000.", allowed)).toEqual(["10,000", "Friday"]);
    expect(unsupportedClaims("Diwali se pehle ho jayega", allowed)).toEqual(["Diwali"]);
    expect(unsupportedClaims("You may like 3 options", allowed)).toEqual(["3"]);
  });

  it("accepts a clean AI draft and rejects one that adds or drops anything", () => {
    const good = cleanAiReply({
      subject: "Quick questions about your logo",
      opening: "Thanks for the details about the logo!",
      questions: ["1. Which colours do you like?", "2) How many logo options would you like to see?"],
      nextStep: "Once you reply, I'll share the final brief.",
    });
    expect(good.questions[0]).toBe("Which colours do you like?");
    expect(checkAiReply(input, good)).toEqual([]);
    expect(assemble(input, good).text).toContain("1. Which colours do you like?");

    expect(checkAiReply(input, { ...good, nextStep: "I'll deliver it in 5 days." })).toHaveLength(1);
    expect(checkAiReply(input, { ...good, questions: good.questions.slice(0, 1) })[0]).toMatch(/count/);
  });

  it("knows when a saved draft is out of date", () => {
    expect(basisOf(input)).toBe(basisOf({ ...input, clientName: "Someone else" }));
    expect(basisOf(input)).not.toBe(basisOf({ ...input, questions: input.questions.slice(1) }));
  });
});
