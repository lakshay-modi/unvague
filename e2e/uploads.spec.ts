import { expect, test } from "@playwright/test";
import { join } from "node:path";

const fixture = (f: string) => join(__dirname, "fixtures", f);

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
          segments: [
            { start: 0, end: 3, text: "Bhai mujhe ek website chahiye." },
            { start: 3, end: 8, text: "Budget 15000 hai aur 10 din me chahiye." },
          ],
          provider: "mock",
        },
      }),
    );
    await page.route("**/api/analyze", (route) => route.fulfill({ status: 503, json: { error: "no_ai", message: "Read by rules only." } }));
    await page.goto("/");
    await page.locator('input[type="file"]').setInputFiles({
      name: "PTT-20261207-WA0003.opus",
      mimeType: "audio/ogg",
      buffer: Buffer.from("OggS fake audio"),
    });
    await expect(page.getByText("transcribed")).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "Review request" }).click();
    await expect(page.getByRole("heading", { name: "Check the text we read" })).toBeVisible();
    await expect(page.getByLabel(/Recording: PTT/)).toBeAttached();
    await page.getByRole("button", { name: "Looks right, review it" }).click();
    await expect(page.getByText("in the request").first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("button", { name: /Play the voice note from 0:03/ }).first()).toBeVisible();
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
