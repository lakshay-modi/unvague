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
});
