import { expect, test } from "@playwright/test";

test.describe("round 11", () => {
  test("at 500px the header shows \"How it works\" in full, on one line", async ({ page }) => {
    await page.setViewportSize({ width: 500, height: 900 });
    await page.goto("/");
    const link = page.getByRole("link", { name: "How it works" }).first();
    await expect(link.getByText("How it works", { exact: true })).toBeVisible();
    await expect(link.getByText("How", { exact: true })).toBeHidden();
    const box = await link.boundingBox();
    expect(box!.height).toBeLessThan(48);
    expect(box!.x + box!.width).toBeLessThanOrEqual(500);
  });
});
