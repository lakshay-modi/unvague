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
