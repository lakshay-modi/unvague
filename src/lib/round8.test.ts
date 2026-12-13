/** Round 8 fixes. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEMO_LINES } from "./demo-lines";
import { faithfulRomanisation } from "./romanize";
import { echoesDemo, keepHeard, unclearSpeech, type Transcript } from "./transcript";

const heard = (text: string, logprob = -0.3): Transcript => ({ text, segments: [{ start: 0, end: 4, text, noSpeech: 0.01, logprob }], words: [], duration: 4 });

describe("voice notes never show demo text", () => {
  it("no example or prompt is ever sent with the audio", () => {
    const route = readFileSync("src/app/api/transcribe/route.ts", "utf8");
    expect(route).not.toMatch(/"prompt"|initial_prompt|HINTS/);
    expect(route).not.toMatch(/before Diwali|website for my shop/);
  });

  it("a transcript that repeats any demo or sample line is refused", () => {
    for (const line of DEMO_LINES) {
      expect(keepHeard(heard(line), DEMO_LINES), line).toBeNull();
      // Most of a longer line, cut off, is refused too.
      const words = line.split(" ");
      if (words.length >= 12) expect(echoesDemo(words.slice(0, Math.ceil(words.length * 0.8)).join(" "), DEMO_LINES), line).toBe(true);
    }
    // The echo the retest saw.
    expect(keepHeard(heard("I need a website for my shop, before Diwali."), DEMO_LINES)).toBeNull();
  });

  it("real requests that share a few words with a demo line are kept", () => {
    for (const said of [
      "Mujhe apni bakery ke liye ek logo chahiye, das din mein. Budget aath hazaar rupaye hai.",
      "I need a website for my yoga studio with class booking, budget 30000.",
      "Need a logo for my florist shop by Friday.",
    ])
      expect(keepHeard(heard(said), DEMO_LINES)?.text).toBe(said);
  });

  it("speech the service itself is unsure of is not shown", () => {
    expect(unclearSpeech(heard("Need a website for my shop", -1.4))).toBe(true);
    expect(unclearSpeech(heard("Need a logo for my bakery", -0.4))).toBe(false);
  });

  it("Hinglish in English letters must keep every number and about the same words", () => {
    const hi = "मुझे अपनी बेकरी के लिए एक लोगो चाहिए, 10 दिन में। बजट 8000 रुपये है।";
    expect(faithfulRomanisation(hi, "Mujhe apni bakery ke liye ek logo chahiye, 10 din mein. Budget 8000 rupaye hai.")).toBe(true);
    // A changed number, an invented line or leftover Devanagari is refused.
    expect(faithfulRomanisation(hi, "Mujhe apni bakery ke liye ek logo chahiye, 10 din mein. Budget 15000 rupaye hai.")).toBe(false);
    expect(faithfulRomanisation(hi, "I need a website for my shop, before Diwali.")).toBe(false);
    expect(faithfulRomanisation(hi, "Mujhe apni बेकरी ke liye ek logo chahiye, 10 din mein. Budget 8000 rupaye hai.")).toBe(false);
  });
});

describe("short titles from the job and the business", () => {
  it("names the job and who it's for, from typed, Hinglish and email wording", async () => {
    const { titleOf } = await import("./engine/requests");
    const t = (text: string) => titleOf([{ id: "typed", name: "t", kind: "text", text }]);
    expect(t("Hi, I'm Meera from Sattva Yoga. We need a website for our studio with class booking. Budget 35,000.")).toBe("Website for Sattva Yoga");
    expect(t("Mujhe apni bakery ke liye ek logo chahiye, das din mein. Budget aath hazaar rupaye hai.")).toBe("Logo for the bakery");
    expect(t("Dear Sir, We are Mehta & Associates, a CA firm. We require a one-page landing page.")).toBe("Landing page for Mehta & Associates");
    // Never the whole message.
    expect(t("can u make something nice for my business, something that really works for us and looks good").length).toBeLessThanOrEqual(49);
  });
});
