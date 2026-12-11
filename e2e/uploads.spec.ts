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
    await page.locator('input[type="file"]').setInputFiles({ name: "PTT-20261207-WA0003.wav", mimeType: "audio/wav", buffer: silentWav(8) });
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

  test("when the speech service is down, the screen says to type instead", async ({ page }) => {
    await page.route("**/api/transcribe", (route) =>
      route.fulfill({ status: 503, json: { error: "ai_failed", message: "The speech services could not read this voice note right now. Type or paste the message instead." } }),
    );
    await page.goto("/");
    await page.locator('input[type="file"]').setInputFiles({ name: "note.m4a", mimeType: "audio/mp4", buffer: Buffer.from("x") });
    await expect(page.getByText(/Type or paste the message instead/)).toBeVisible({ timeout: 15_000 });
  });
});
