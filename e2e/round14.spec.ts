import { expect, test, type Page } from "@playwright/test";

const dark = async (page: Page) => page.addInitScript(() => localStorage.setItem("unvague-theme", "dark"));

const review = async (page: Page, text: string) => {
  await page.goto("/");
  await page.getByLabel("Client request").fill(text);
  await page.getByRole("button", { name: "Review request" }).click();
  await expect(page.getByText("in the request").first()).toBeVisible({ timeout: 30_000 });
};

for (const theme of ["light", "dark"] as const) {
  test(`"To be confirmed" has the same weight in the brief and the Full brief (${theme})`, async ({ page }) => {
    if (theme === "dark") await dark(page);
    await page.route("**/api/deeper", (route) => route.fulfill({ status: 503, json: { error: "no_ai" } }));
    await review(page, "Need a website for my bakery by 20 December. Budget Rs.25,000.");
    await page.getByRole("button", { name: "Go to Brief", exact: true }).click();
    const quick = await page.locator(".field-editor p.is-editor-empty").first().evaluate((el) => {
      const s = getComputedStyle(el, "::before");
      return { weight: s.fontWeight, text: s.content };
    });
    expect(quick.text).toContain("To be confirmed");
    await page.getByRole("button", { name: "Go to Review", exact: true }).click();
    await page.getByRole("button", { name: "Go deeper" }).click();
    await expect(page.locator("[data-full-brief]")).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "Go to Brief", exact: true }).click();
    const full = page.locator("[data-brief-extra]").getByText("To be confirmed", { exact: true }).first();
    await expect(full).toBeVisible({ timeout: 15_000 });
    expect(await full.evaluate((el) => getComputedStyle(el).fontWeight)).toBe(quick.weight);
  });
}

