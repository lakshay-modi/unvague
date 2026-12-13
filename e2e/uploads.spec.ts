import { expect, test } from "@playwright/test";
import { join } from "node:path";

const fixture = (f: string) => join(__dirname, "fixtures", f);

/** A silent mono 8 kHz WAV of the given length: real audio the browser can decode and play. */
function silentWav(seconds: number): Buffer {
  const rate = 8000;
  const n = rate * seconds;
  const b = Buffer.alloc(44 + n);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + n, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate, 28);
  b.writeUInt16LE(1, 32);
  b.writeUInt16LE(8, 34);
  b.write("data", 36);
  b.writeUInt32LE(n, 40);
  b.fill(128, 44);
  return b;
}

/** 16-bit mono 16 kHz WAV from samples in -1..1. */
function wav(samples: Float32Array, rate = 16000): Buffer {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + samples.length * 2, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
  return b;
}

/** Sound shaped like speech: ~4 syllables a second, voiced vowels with a moving pitch, breathy consonants between. */
function speechWav(seconds: number): Buffer {
  const rate = 16000;
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const out = new Float32Array(rate * seconds);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    const syl = (t * 4.2) % 1;
    phase += (2 * Math.PI * (120 + 60 * Math.sin(t * 2.3) + 25 * Math.sin(t * 7.1))) / rate;
    const vowel = syl < 0.6 ? Math.sin((Math.PI * syl) / 0.6) : 0;
    const voiced = (Math.sin(phase) + 0.5 * Math.sin(2 * phase) + 0.3 * Math.sin(3 * phase + 1)) * 0.25 * vowel * (0.6 + 0.4 * Math.sin(t * 1.7));
    out[i] = voiced + (syl > 0.7 && syl < 0.85 ? rand() * 0.12 : 0) + rand() * 0.002;
  }
  return wav(out, rate);
}

/** Three seconds of beeps: a sound, but no words. */
const beepWav = () => wav(new Float32Array(48000).map((_, i) => ((i / 16000) % 0.5 < 0.2 ? 0.4 * Math.sin((2 * Math.PI * 880 * i) / 16000) : 0)));

test.describe("file uploads are read in the browser", () => {
  test.skip(({ isMobile }) => isMobile, "covered on desktop");

  test("Word and PDF files become text, then a review", async ({ page }) => {
    await page.goto("/");
    await page.locator('input[type="file"]').setInputFiles([fixture("request.docx"), fixture("request.pdf")]);
    await expect(page.getByText("request.docx")).toBeVisible();
    await expect(page.getByText("request.pdf")).toBeVisible();
    await expect(page.getByText(/\d+ chars/)).toHaveCount(2, { timeout: 30_000 });

    await page.getByRole("button", { name: "Review request" }).click();
    // Extracted text is shown for checking before review.
    await expect(page.getByText(/portfolio website for our architecture studio/).first()).toBeVisible({ timeout: 15_000 });
  });
});

test.describe("voice notes", () => {
  test.skip(({ isMobile }) => isMobile, "covered on desktop");

  test("a voice note is transcribed, checked, reviewed, and receipts replay the moment it was said", async ({ page }) => {
    // The speech service is mocked: tests never spend the free quota or need keys.
    await page.route("**/api/transcribe", (route) =>
      route.fulfill({
        json: {
          text: "Bhai mujhe ek website chahiye.\nBudget 15000 hai aur 10 din me chahiye.",
          duration: 8,
          language: "hi",
          segments: [
            { start: 0, end: 3, text: "Bhai mujhe ek website chahiye." },
            { start: 3, end: 8, text: "Budget 15000 hai aur 10 din me chahiye." },
          ],
          words: [
            ["Bhai", 0], ["mujhe", 0.5], ["ek", 1], ["website", 1.3], ["chahiye", 2.1],
            ["Budget", 3.4], ["15000", 4.2], ["hai", 5], ["aur", 5.3], ["10", 5.6], ["din", 6], ["me", 6.3], ["chahiye", 6.6],
          ].map(([word, start]) => ({ word, start })),
          provider: "mock",
        },
      }),
    );
    await page.route("**/api/analyze", (route) => route.fulfill({ status: 503, json: { error: "no_ai", message: "Read by rules only." } }));
    await page.goto("/");
    await page.getByLabel("Language of voice notes").selectOption("hi");
    await page.locator('input[type="file"]').setInputFiles({ name: "PTT-20261207-WA0003.wav", mimeType: "audio/wav", buffer: speechWav(8) });
    await expect(page.getByText("transcribed")).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "Review request" }).click();
    await expect(page.getByRole("heading", { name: "Check the text we read" })).toBeVisible();
    await expect(page.getByText(/speech service in Hindi/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Play voice note" })).toBeEnabled();
    await page.getByRole("button", { name: "Looks right, review it" }).click();
    await expect(page.getByText("in the request").first()).toBeVisible({ timeout: 30_000 });

    // Each point has its own moment: "website" at 0:01, "Budget 15000" at 0:03, "10 din me" at 0:05.
    await expect(page.getByRole("button", { name: "Play the voice note from 0:01" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Play the voice note from 0:03" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Play the voice note from 0:05" })).toBeVisible();
    // The waveform has a mark per point.
    await expect(page.getByRole("button", { name: /said at 0:0\d/ }).first()).toBeVisible();

    // "said at" plays the note from that moment.
    await page.getByRole("button", { name: "Play the voice note from 0:03" }).click();
    await expect(page.getByRole("button", { name: "Pause voice note" })).toBeVisible();
    await expect(page.getByText(/^0:0[3-6] \/ 0:08$/)).toBeVisible();
    await page.getByRole("button", { name: "Pause voice note" }).click();
    await expect(page.getByRole("button", { name: "Play voice note" })).toBeVisible();
  });

  test("a recording of beeps or silence is refused: nothing is written down", async ({ page }) => {
    let asked = 0;
    // If the recording ever reached the speech service, it would "hear" the prompt hint.
    await page.route("**/api/transcribe", (route) => {
      asked++;
      return route.fulfill({ json: { text: "BUDGET 15000", duration: 3, language: "en", segments: [], words: [], provider: "mock" } });
    });
    await page.goto("/");
    await page.locator('input[type="file"]').setInputFiles({ name: "beep.wav", mimeType: "audio/wav", buffer: beepWav() });
    await expect(page.getByText(/has a tone or noise but no speech, so nothing was written down/)).toBeVisible({ timeout: 15_000 });
    await page.locator('input[type="file"]').setInputFiles({ name: "quiet.wav", mimeType: "audio/wav", buffer: silentWav(3) });
    await expect(page.getByText(/I couldn.t understand that clearly: no speech was found/)).toBeVisible({ timeout: 15_000 });
    expect(asked).toBe(0);
    await expect(page.getByText("BUDGET 15000")).toHaveCount(0);
    // Failed files don't take a place: the count stays at 0 of 5.
    await expect(page.getByText("0/5")).toBeVisible();
    await expect(page.getByRole("button", { name: "Review request" })).toBeDisabled();
  });

  test("when the speech service is down, the screen says to type instead", async ({ page }) => {
    await page.route("**/api/transcribe", (route) =>
      route.fulfill({ status: 503, json: { error: "ai_failed", message: "The speech services could not read this voice note right now. Type or paste the message instead." } }),
    );
    await page.goto("/");
    await page.locator('input[type="file"]').setInputFiles({ name: "note.m4a", mimeType: "audio/mp4", buffer: Buffer.from("x") });
    await expect(page.getByText(/Type or paste the message instead/)).toBeVisible({ timeout: 15_000 });
  });

  test("a voice note that couldn't be understood offers Retry and Try Hindi, and Try Hindi reads it as Hindi", async ({ page }) => {
    const langs: string[] = [];
    await page.route("**/api/transcribe", async (route) => {
      const lang = /name="language"\r\n\r\n(\w+)/.exec(route.request().postDataBuffer()?.toString("latin1") ?? "")?.[1] ?? "?";
      langs.push(lang);
      if (lang !== "hi")
        return route.fulfill({ status: 422, json: { error: "unclear", message: "I couldn’t understand that clearly, so nothing was written down. Try again, or choose Hindi if it was in Hindi." } });
      return route.fulfill({ json: { text: "मुझे अपनी बेकरी के लिए एक लोगो चाहिए।", duration: 3, language: "hi", segments: [{ start: 0, end: 3, text: "मुझे अपनी बेकरी के लिए एक लोगो चाहिए।" }], words: [], provider: "mock" } });
    });
    await page.goto("/");
    await page.locator("html[data-view]").waitFor({ state: "attached", timeout: 30_000 });
    await page.locator('input[type="file"]').setInputFiles({ name: "note.m4a", mimeType: "audio/mp4", buffer: Buffer.from("x") });
    await expect(page.getByText("I couldn’t understand that clearly", { exact: false })).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "Retry" }).click();
    await expect(page.getByText("I couldn’t understand that clearly", { exact: false })).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "Try Hindi" }).click();
    await expect(page.getByText("transcribed")).toBeVisible({ timeout: 15_000 });
    expect(langs).toEqual(["auto", "auto", "hi"]);
    await expect(page.getByRole("button", { name: "Review request" })).toBeEnabled();
  });
});
