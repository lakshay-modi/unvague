import { expect, test } from "@playwright/test";

test.describe("round 9 fixes", () => {
  test("home cards show their real score at once, with animation frames paused", async ({ page }) => {
    // No animation frames or timers run: the score must not depend on them.
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.clock.install();
    await page.goto("/");
    await expect(page.getByText("56%").first()).toBeAttached();
    const demo = page.getByText(/clear · 2 of 9 decisions settled/);
    await demo.scrollIntoViewIfNeeded();
    await expect(demo.locator("xpath=..")).toContainText("22%");
    await expect(page.getByText(/^0%$/)).toHaveCount(0);
  });

  test("a pasted WhatsApp chat greets the client by name; Short keeps every question", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Client request").fill(
      "[12/12/26, 10:02 AM] Simran: Hi! Mujhe apni bakery ke liye ek website chahiye\n[12/12/26, 10:03 AM] Simran: Budget 20k hai, Valentine's se pehle chahiye",
    );
    await page.getByRole("button", { name: "Review request" }).click();
    await expect(page.getByText("in the request").first()).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Go to Questions", exact: true }).click();
    await expect(page.getByText("Names: to Simran")).toBeVisible();
    const message = page.getByLabel("Message to send");
    await expect(message).toHaveValue(/^Hi Simran!/);
    await expect(message).not.toHaveValue(/\p{Extended_Pictographic}/u);
    const before = ((await message.inputValue()).match(/^\d+\. /gm) ?? []).length;
    await page.getByRole("radiogroup", { name: "Tone" }).getByRole("radio", { name: "Short" }).click();
    await expect(message).toHaveValue(/Shuru karne se pehle kuch quick sawaal|quick questions before I start/);
    const lines = ((await message.inputValue()).match(/^\d+\. /gm) ?? []).length;
    expect(lines).toBe(before);
  });

  test("a menu card is named for the café and planned as print design", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Client request").fill("Hi, I run Chai Corner near the station. Need a menu card designed, A4 size, two-sided, print ready. About 30 items with prices. Budget 3000.");
    await page.getByRole("button", { name: "Review request" }).click();
    await expect(page.getByText("in the request").first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("heading", { name: "Menu card for Chai Corner" })).toBeVisible();
    await page.getByRole("button", { name: "Go to Plan", exact: true }).click();
    await expect(page.getByText("Print-ready files").first()).toBeVisible();
    await expect(page.getByText(/what name.*logo show|file formats/i)).toHaveCount(0);
  });
});
