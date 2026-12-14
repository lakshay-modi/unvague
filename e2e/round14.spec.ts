import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const dark = async (page: Page) => page.addInitScript(() => localStorage.setItem("unvague-theme", "dark"));

const review = async (page: Page, text: string) => {
  await page.goto("/");
  await page.getByLabel("Client request").fill(text);
  await page.getByRole("button", { name: "Review request" }).click();
  await expect(page.getByText("in the request").first()).toBeVisible({ timeout: 30_000 });
};

/** WCAG contrast of two CSS colours (rgb/rgba; a translucent background is laid over the one behind it). */
const contrast = (fg: number[], bg: number[]) => {
  const lum = (c: number[]) => {
    const [r, g, b] = c.slice(0, 3).map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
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

for (const [theme, width] of [["dark", 375], ["dark", 1280], ["light", 375]] as const)
test(`the AI's new and reworded lines are readable (${theme}, ${width}px)`, async ({ page }) => {
  if (theme === "dark") await dark(page);
  else await page.addInitScript(() => localStorage.setItem("unvague-theme", "light"));
  await page.setViewportSize({ width, height: 812 });
  await page.route("**/api/reply", (route) => {
    const body = route.request().postDataJSON() as { questions: string[] };
    route.fulfill({ json: { reply: { subject: "Quick questions", opening: "Thanks a lot for the details!", questions: body.questions.map((q) => `Could you tell me: ${q}`), nextStep: "Once you reply I’ll share the brief." } } });
  });
  await review(page, "Need a logo for my bakery by 20 December.");
  await page.getByRole("button", { name: "Go to Questions", exact: true }).click();
  await page.getByRole("button", { name: "Write it with AI" }).click();
  await expect(page.getByText("Written by AI, checked by code")).toBeVisible();
  const marked = [page.locator("[data-changed]").first(), page.locator("mark", { hasText: "Highlighted" })];
  for (const el of marked) {
    await expect(el).toBeVisible();
    const [fg, bg] = await el.evaluate((node) => {
      const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number);
      let back = rgb(getComputedStyle(node).backgroundColor);
      // A translucent highlight sits on the panel behind it.
      for (let up = node.parentElement; back.length === 4 && back[3] < 1 && up; up = up.parentElement) {
        const under = rgb(getComputedStyle(up).backgroundColor);
        if (under.length === 3 || (under.length === 4 && under[3] > 0)) back = back.slice(0, 3).map((v, i) => v * back[3] + under[i] * (1 - back[3]));
      }
      return [rgb(getComputedStyle(node).color), back];
    });
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
  }
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
});
