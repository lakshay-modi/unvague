import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { join } from "node:path";

/** A deadline this many days from today ("2 January"), so a plan test doesn't fail once a fixed date has passed. */
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toLocaleDateString("en-GB", { day: "numeric", month: "long" });

async function expectNoSeriousA11yIssues(page: Page) {
  // Let one-off entrance animations finish (looping ones are ignored);
  // half-faded text would fail contrast checks.
  await page.waitForTimeout(1200);
  await page
    .waitForFunction(
      () =>
        document
          .getAnimations()
          .every(
            (a) =>
              a.playState !== "running" ||
              a.effect?.getTiming().iterations === Infinity ||
              // Scroll-linked reveals never "finish": they follow the scroll position.
              a.timeline !== document.timeline,
          ),
      undefined,
      { timeout: 6000 },
    )
    .catch(() => {});
  await page.waitForTimeout(300);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  const serious = violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  expect(
    serious.map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 120)).join(" | ")}`,
    ),
  ).toEqual([]);
}

test("paste → review → brief → questions, rules only", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expectNoSeriousA11yIssues(page);

  await page
    .getByLabel("Client request")
    .fill(
      "Hi! We need a modern website for our café, quickly. Should have a menu and online booking. Keep it simple. Budget ₹25,000.",
    );
  await page.getByRole("button", { name: "Review request" }).click();

  // Review screen
  await expect(page.getByText(/% ?clear|percent clear/i).first()).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole("heading", { name: /Confirmed/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Unclear/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Missing/ })).toBeVisible();
  // Every receipt shown is the client's exact words.
  const text =
    "Hi! We need a modern website for our café, quickly. Should have a menu and online booking. Keep it simple. Budget ₹25,000.";
  for (const q of await page
    .locator("span.font-mono", { hasText: /^“.*”$/ })
    .allTextContents()) {
    expect(text).toContain(q.replace(/^“|”$/g, ""));
  }
  // The café receipt keeps its accent.
  await expect(page.getByText("“website for our café”").first()).toBeVisible();
  await expectNoSeriousA11yIssues(page);

  // Meter segments jump to their point.
  const seg = page.getByRole("button", {
    name: /Budget: Confirmed\. Show this point/,
  });
  await seg.click();
  await expect(page.locator(".border-2.border-ink").first()).toBeInViewport();
  await page.getByRole("button", { name: /\d+ Missing/ }).click();
  await expect(page.getByRole("heading", { name: /Missing/ })).toBeInViewport();

  // Relabel a point via the ⋯ menu
  const firstMenu = page
    .getByRole("button", { name: /^Change label for/ })
    .first();
  await firstMenu.click();
  await expect(page.getByRole("menuitem").first()).toBeVisible();
  await page.keyboard.press("Escape");

  // Brief
  await page
    .getByRole("button", { name: "Build the brief", exact: true })
    .click();
  await expect(
    page.getByText("Built only from confirmed points"),
  ).toBeVisible();
  await expect(page.locator(".receipt-chip").first()).toBeVisible();
  // Editing a field marks it as set by you; receipts can be hidden.
  const editor = page.locator(".field-editor").first();
  await editor.click();
  await page.keyboard.press("End");
  await page.keyboard.type(" plus delivery");
  await expect(page.getByText("set by you").first()).toBeVisible();
  await page.getByLabel("Show receipts").uncheck();
  await expect(page.locator(".receipt-chip").first()).toBeHidden();
  await page.getByLabel("Show receipts").check();
  await expectNoSeriousA11yIssues(page);

  // Questions
  await page
    .getByRole("button", { name: "Go to questions", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Ask the client" }),
  ).toBeVisible();
  await expect(page.getByRole("listitem").first()).toBeVisible();
  await expectNoSeriousA11yIssues(page);

  // Ready-to-send reply: template first, copy works with or without the Clipboard API.
  await expect(
    page.getByRole("heading", { name: "Ready-to-send reply" }),
  ).toBeVisible();
  await expect(page.getByLabel("Message to send")).toHaveValue(/^Hi!/);
  await page.getByRole("button", { name: "Add names (optional)" }).click();
  await page.getByLabel("Client’s name").fill("Priya");
  await page.getByLabel("Your name").fill("Asha");
  await expect(page.getByLabel("Message to send")).toHaveValue(/^Hi Priya![\s\S]*Asha$/);
  await page.getByRole("button", { name: "Copy message" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Message copied" })).toBeVisible();
  await page.waitForTimeout(2400);
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: undefined,
      configurable: true,
    }),
  );
  await page.getByRole("radio", { name: "Email" }).click();
  await expect(page.getByLabel("Message to send")).toHaveValue(/^Dear Priya,/);
  await expect(page.getByRole("link", { name: "Open in mail app" })).toHaveAttribute("href", /^mailto:\?subject=/);
  await page.getByRole("button", { name: "Copy email" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Email copied" })).toBeVisible();
  await expectNoSeriousA11yIssues(page);
});

test("ready-to-send reply: a checked AI draft is used, an unsupported claim falls back to the template", async ({
  page,
}) => {
  let promise = false;
  await page.route("**/api/reply", (route) => {
    const body = route.request().postDataJSON() as { questions: string[] };
    route.fulfill({
      json: {
        reply: {
          subject: "Quick questions",
          opening: "Thanks a lot for the details!",
          questions: body.questions.map((q) => `Could you tell me: ${q}`),
          nextStep: promise ? "I will deliver it in 3 days for 5000." : "Once you reply I’ll share the brief.",
        },
      },
    });
  });
  await page.goto("/");
  await page
    .getByLabel("Client request")
    .fill("Need a logo for my bakery by 20 December.");
  await page.getByRole("button", { name: "Review request" }).click();
  await expect(page.getByText("in the request").first()).toBeVisible({
    timeout: 30_000,
  });
  await page
    .getByRole("button", { name: "Build the brief", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Go to questions", exact: true })
    .click();
  await page.getByRole("button", { name: "Write it with AI" }).click();
  await expect(page.getByText("Written by AI, checked by code")).toBeVisible();
  await expect(page.getByLabel("Message to send")).toHaveValue(/Thanks a lot for the details!/);
  promise = true;
  await page.getByRole("button", { name: "Write it again" }).click();
  await expect(page.getByText(/mentioned something that isn’t in the brief/)).toBeVisible();
  await expect(page.getByLabel("Message to send")).not.toHaveValue(/3 days/);
});

test("no tab switcher at the top; progress pills navigate", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByLabel("Client request")
    .fill("Need a logo for my bakery by 20 December.");
  await page.getByRole("button", { name: "Review request" }).click();
  await expect(page.getByText("in the request").first()).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole("tab")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Go to Questions", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Ask the client" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Go to Review", exact: true }).click();
  await expect(page.getByRole("heading", { name: /Missing/ })).toBeVisible();
});

test("home has no footer strip and the header scrolls away", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("footer")).toHaveCount(0);
  await expect(page.getByText("Source code")).toHaveCount(0);
  await page.mouse.wheel(0, 1500);
  await page.waitForTimeout(400);
  await expect(
    page.getByRole("link", { name: "How it works" }).first(),
  ).not.toBeInViewport();
});

test("how-it-works page shows measured accuracy", async ({ page }) => {
  await page.goto("/how");
  await expect(
    page.getByRole("heading", { name: /How it works/ }),
  ).toBeVisible();
  // Rules-only and AI numbers are labelled apart, the AI ones with their date and what they miss.
  await expect(page.getByRole("heading", { name: /^Rules only, scored \d{4}-\d\d-\d\d$/ })).toBeVisible();
  await expect(page.getByText("Receipts that are exact quotes", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: /^AI path, scored \d{4}-\d\d-\d\d$/ })).toBeVisible();
  await expect(page.getByText("AI path: decisions labelled correctly")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Where the AI path still misses" })).toBeVisible();
  await expectNoSeriousA11yIssues(page);
});

test("security headers are set", async ({ request }) => {
  const res = await request.get("/");
  expect(res.headers()["x-content-type-options"]).toBe("nosniff");
  expect(res.headers()["x-frame-options"]).toBe("DENY");
  expect(res.headers()["strict-transport-security"]).toContain("max-age=");
});

test("API refuses empty input and reports AI availability", async ({
  request,
}) => {
  const status = await request.get("/api/analyze");
  expect(await status.json()).toEqual({ ai: false, providers: [] });
  const bad = await request.post("/api/analyze", { data: { sources: [] } });
  expect([400, 503]).toContain(bad.status());
});

test.describe("dark theme", () => {
  test("opens dark by default; a saved light choice stays light", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.evaluate(() => localStorage.setItem("unvague-theme", "light"));
    await page.reload();
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    await expectNoSeriousA11yIssues(page);
  });

  test("every screen is readable in dark mode", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expectNoSeriousA11yIssues(page);
    await page.getByRole("button", { name: "Is it free?" }).click();
    await expect(page.getByText(/There is no sign-up/)).toBeVisible();
    await expectNoSeriousA11yIssues(page);

    await page
      .getByLabel("Client request")
      .fill(
        "Need an app for my gym ASAP. Make it look premium. Budget around ₹40,000.",
      );
    await page.getByRole("button", { name: "Review request" }).click();
    await expect(page.getByText("in the request").first()).toBeVisible({
      timeout: 30_000,
    });
    await expectNoSeriousA11yIssues(page);
    await page
      .getByRole("button", { name: "Build the brief", exact: true })
      .click();
    await expectNoSeriousA11yIssues(page);
    await page
      .getByRole("button", { name: "Go to questions", exact: true })
      .click();
    await expectNoSeriousA11yIssues(page);

    await page.goto("/how");
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expectNoSeriousA11yIssues(page);
    await page.getByRole("button", { name: "Switch to light theme" }).click();
    await expect(page.locator("html")).not.toHaveClass(/dark/);
  });

  test("toggle switches theme and remembers it", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Switch to light theme" }).click();
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    await page
      .evaluate(() => localStorage.getItem("unvague-theme"))
      .then((v) => expect(v).toBe("light"));
  });
});

test("unknown pages show the branded 404", async ({ page }) => {
  const res = await page.goto("/does-not-exist");
  expect(res?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: /This page is unclear/ }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Paste a request" }).click();
  await expect(page.getByLabel("Client request")).toBeVisible();
});

test("a very long paste becomes an attached text file instead of being cut off", async ({
  page,
}) => {
  await page.goto("/");
  const long =
    "We need a website for our coaching institute with course pages and fee details. ".repeat(
      100,
    );
  await page.getByLabel("Client request").focus();
  await page.evaluate((text) => {
    const dt = new DataTransfer();
    dt.setData("text/plain", text);
    document.getElementById("req")!.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: dt,
        bubbles: true,
        cancelable: true,
      }),
    );
  }, long);
  await expect(page.getByText("Pasted text 1.txt")).toBeVisible();
  await expect(
    page.getByText(/added as a text file. Nothing was cut off/),
  ).toBeVisible();
  await expect(page.getByLabel("Client request")).toHaveValue("");
});

test("cancelling while reading returns to the request with the text kept", async ({
  page,
}) => {
  await page.route("**/api/analyze", async (route) => {
    if (route.request().method() === "POST")
      await new Promise((r) => setTimeout(r, 3000));
    await route.fallback();
  });
  await page.goto("/");
  await page.getByLabel("Client request").fill("Need a logo for my bakery.");
  await page.getByRole("button", { name: "Review request" }).click();
  await page
    .getByRole("button", { name: "Cancel and edit the request" })
    .click();
  await expect(page.getByLabel("Client request")).toHaveValue(
    "Need a logo for my bakery.",
  );
  await page.waitForTimeout(3500);
  // The late result must not pull the user to the review.
  await expect(page.getByLabel("Client request")).toBeVisible();
});

test("a deleted draft can be restored with Undo", async ({ page }) => {
  await page.goto("/");
  await page
    .getByLabel("Client request")
    .fill("Need a logo for my bakery by 20 December.");
  await page.getByRole("button", { name: "Review request" }).click();
  await expect(page.getByText("in the request").first()).toBeVisible({
    timeout: 30_000,
  });
  await page
    .getByRole("button", { name: "New request", exact: false })
    .first()
    .click();
  await page
    .getByRole("button", { name: /Delete draft/ })
    .first()
    .click();
  await expect(page.getByText("Draft deleted")).toBeVisible();
  await expect(page.getByRole("button", { name: /Delete draft/ })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: /Delete draft/ })).toHaveCount(
    1,
  );
});

test("no screen scrolls sideways, even with a long draft title", async ({
  page,
}) => {
  const fits = async () => {
    // Compare with the real screen width: phone browsers widen innerWidth to fit overflowing content.
    const screen = page.viewportSize()!.width;
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(sw).toBeLessThanOrEqual(screen);
  };
  await page.goto("/");
  await page
    .getByLabel("Client request")
    .fill(
      "Supercalifragilistic-website-for-my-extraordinarily-long-named-boutique-business please, by 20 December. Should have a menu and online booking and a very long feature list for payments.",
    );
  await page.getByRole("button", { name: "Review request" }).click();
  await expect(page.getByText("in the request").first()).toBeVisible({
    timeout: 30_000,
  });
  await fits();
  await page
    .getByRole("button", { name: "Build the brief", exact: true })
    .click();
  await fits();
  await page
    .getByRole("button", { name: "Go to questions", exact: true })
    .click();
  await fits();
  await page.getByRole("button", { name: "Go to Plan", exact: true }).click();
  await fits();
  await page.getByRole("button", { name: "New request" }).first().click();
  await expect(
    page.getByRole("button", { name: /Delete draft/ }),
  ).toBeVisible();
  await fits();
});

test("refreshing on a review keeps you on that review", async ({ page }) => {
  await page.goto("/");
  await page
    .getByLabel("Client request")
    .fill("Need a logo for my bakery by 20 December.");
  await page.getByRole("button", { name: "Review request" }).click();
  await expect(page.getByText("in the request").first()).toBeVisible({
    timeout: 30_000,
  });
  await page.reload();
  await expect(page.getByText("in the request").first()).toBeVisible();
  await expect(page.getByLabel("Client request")).toHaveCount(0);
  await page.goBack();
  await expect(page.getByLabel("Client request")).toBeVisible();
});

test("sample projects load into the drafts and open", async ({ page }) => {
  await page.goto("/");
  // A busy test machine can still be hydrating after "load": a click on the server-rendered button
  // then does nothing. The app marks <html data-view> from an effect, once React has taken over.
  await page.locator("html[data-view]").waitFor({ state: "attached", timeout: 30_000 });
  await page.getByRole("button", { name: "Load sample projects" }).click();
  // Eight requests are read and saved one by one: allow for a busy machine.
  await expect(page.getByRole("button", { name: /Delete draft/ })).toHaveCount(
    8,
    { timeout: 20_000 },
  );
  await page.getByText("Dukaan ki website (Hinglish)").click();
  await expect(page.getByText("in the request").first()).toBeVisible();
  await expect(
    page.getByText("Sample project · read by the built-in rules."),
  ).toBeVisible();
});

test("build plan: plan, fit check, blockers and calendar export", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByLabel("Client request")
    .fill(`Need a logo for my bakery by ${inDays(10)}.`);
  await page.getByRole("button", { name: "Review request" }).click();
  await expect(page.getByText("in the request").first()).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole("button", { name: "Go to Plan", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Work plan" })).toBeVisible();
  await expect(page.getByText("Design: Logo", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("status").filter({ hasText: /deadline/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Waiting on the client" }),
  ).toBeVisible();
  await page.getByRole("spinbutton", { name: "Hours per week" }).fill("1");
  await expect(page.getByText(/misses the client’s deadline/i)).toBeVisible();
  // The overrun is shown phase by phase, and one tap sets the hours that fit.
  await expect(page.getByText("late", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: /^Fit it: work \d+ h a week$/ }).click();
  await expect(page.getByText(/Fits the client’s deadline/)).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Add to calendar (.ics)" }).click();
  expect((await download).suggestedFilename()).toBe("logo-for-the-bakery-plan.ics");
  await expectNoSeriousA11yIssues(page);
});

test("home shows the problem, pipeline, proof and who it's for; trust page is readable", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      name: /A vague message is where most project trouble starts/,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: /Source: PMI/ }).first(),
  ).toHaveAttribute("href", /pmi\.org/);
  await page.getByRole("tab", { name: /Mask/ }).click();
  await expect(page.getByText("[EMAIL_1]").first()).toBeVisible();
  await page.getByRole("tab", { name: /Check quotes/ }).click();
  await expect(page.getByText(/not in the message, dropped/)).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Measured, not promised." }),
  ).toBeVisible();
  await expect(
    page.getByRole("columnheader", { name: "ChatGPT alone" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Freelancers" }),
  ).toBeVisible();
  await expectNoSeriousA11yIssues(page);

  await page.goto("/trust");
  await expect(
    page.getByRole("heading", {
      name: "What happens to your client’s message",
    }),
  ).toBeVisible();
  for (const h of ["Privacy", "How the AI is used", "Security", "Terms of use"])
    await expect(
      page.getByRole("heading", { name: h, exact: true }),
    ).toBeVisible();
  await expectNoSeriousA11yIssues(page);
});

test("a pasted WhatsApp chat is cleaned, and a festival deadline gets a real date", async ({ page }) => {
  await page.goto("/");
  const chat = [
    "05/12/26, 10:41 am - Messages and calls are end-to-end encrypted.",
    "05/12/26, 10:42 am - Ravi Kumar: Bhai dukaan ki website chahiye",
    "05/12/26, 10:43 am - Ravi Kumar: Diwali se pehle ho jaye. Budget 15000 hai.",
  ].join("\n");
  await page.getByLabel("Client request").focus();
  await page.evaluate((text) => {
    const dt = new DataTransfer();
    dt.setData("text/plain", text);
    document.getElementById("req")!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, chat);
  await expect(page.getByLabel("Client request")).toHaveValue("Bhai dukaan ki website chahiye\nDiwali se pehle ho jaye. Budget 15000 hai.");
  await expect(page.getByText(/WhatsApp chat cleaned: kept 2 messages/)).toBeVisible();
  await page.getByRole("button", { name: "Review request" }).click();
  await expect(page.getByText("“Diwali se pehle”").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/by \w+, \d+ \w+ 20\d\d \(Diwali is \d+ \w+ 20\d\d\)/).first()).toBeVisible();
});

// The page clips sideways overflow, so scrollWidth alone can hide content cut off at the edge.
// This walks every visible element on a small phone and fails if any pokes past the screen.
test("nothing is cut off at the edge of a 360px phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const cutOff = () =>
    page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const clipped = (el: Element) => {
        for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
          if (/(hidden|auto|scroll|clip)/.test(getComputedStyle(a).overflowX)) {
            const r = a.getBoundingClientRect();
            if (r.right <= vw + 1 && r.left >= -1) return true;
          }
        }
        return false;
      };
      const bad: string[] = [];
      for (const el of document.querySelectorAll("body *")) {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        if (el.closest('[aria-hidden="true"].pointer-events-none')) continue;
        if ((r.right > vw + 1 || r.left < -1) && !clipped(el)) bad.push(`${el.tagName} ${Math.round(r.left)}→${Math.round(r.right)}`);
      }
      return { bodyW: document.body.scrollWidth, vw, bad: bad.slice(0, 5) };
    });
  const expectFits = async () => {
    await page.waitForTimeout(1500);
    const r = await cutOff();
    expect(r.bad).toEqual([]);
    expect(r.bodyW).toBeLessThanOrEqual(r.vw);
  };
  await page.goto("/");
  await expectFits();
  await page.getByLabel("Client request").fill("Hi, mujhe apni bakery ke liye website chahiye. Simple sa but premium look. Diwali se pehle chahiye.");
  await page.getByRole("button", { name: "Review request" }).click();
  await expect(page.getByText("in the request").first()).toBeVisible({ timeout: 30_000 });
  await expectFits();
  await page.getByRole("button", { name: "Go to Brief", exact: true }).click();
  await expectFits();
  await page.getByRole("button", { name: "Go to Questions", exact: true }).click();
  await expectFits();
});

test("a greeting is not read as a project", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Client request").fill("hi");
  await page.getByRole("button", { name: "Review request" }).click();
  const alert = page.getByRole("alert").filter({ hasText: "is a greeting, not a request" });
  await expect(alert).toBeVisible();
  await expect(page.getByLabel("Client request")).toBeVisible();
  await page.getByLabel("Client request").fill("hi, need a logo for my bakery");
  await expect(alert).toHaveCount(0);
});

test("Hinglish example: one count everywhere, real values, safe links", async ({ page }) => {
  await page.route("**/api/analyze", (route) => route.fulfill({ status: 503, json: { error: "no_ai", message: "Read by rules only." } }));
  await page.goto("/");
  await page.getByRole("button", { name: "Try a Hinglish example" }).click();
  await expect(page.getByLabel("Client request")).toHaveValue(/10 din me chahiye/, { timeout: 10_000 });
  // Every frame of the score count-up stays within 0–100.
  await page.evaluate(() => {
    const w = window as unknown as { scores: number[] };
    w.scores = [];
    new MutationObserver(() => {
      for (const el of document.querySelectorAll("span.tabular-nums")) if (/%$/.test(el.textContent ?? "")) w.scores.push(parseInt(el.textContent ?? ""));
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  await page.getByRole("button", { name: "Review request" }).click();
  await expect(page.getByText("in the request").first()).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1000);
  const scores = await page.evaluate(() => (window as unknown as { scores: number[] }).scores);
  expect(scores.length).toBeGreaterThan(0);
  expect(Math.min(...scores)).toBeGreaterThanOrEqual(0);
  expect(Math.max(...scores)).toBeLessThanOrEqual(100);

  // "x of y", the chips, the group headers and the meter all count the same points.
  const facts = await page.evaluate(() => {
    const m = document.body.innerText.match(/(\d+) of (\d+) key decisions/)!;
    const chip = (l: string) => parseInt([...document.querySelectorAll("button")].find((b) => new RegExp(`^\\d+ ${l}$`).test(b.textContent!.trim()))!.textContent!);
    const head = (id: string) => parseInt(document.querySelector(`#${id} h2`)!.textContent!.match(/\d+/)![0]);
    return {
      settled: +m[1],
      total: +m[2],
      chips: [chip("Confirmed"), chip("Unclear"), chip("Missing")],
      heads: [head("group-confirmed"), head("group-unclear"), head("group-missing")],
      segments: document.querySelectorAll('[aria-label="Key decisions"] button').length,
    };
  });
  expect(facts.chips.reduce((a, b) => a + b, 0)).toBe(facts.total);
  expect(facts.chips[0]).toBe(facts.settled);
  expect(facts.heads).toEqual(facts.chips);
  expect(facts.segments).toBe(facts.total);
  const open = facts.total - facts.settled;
  await expect(page.getByText(new RegExp(`^${open} points still open`))).toBeVisible();

  // The brief shows rupees and a real date; the plan uses that date.
  await page.getByRole("button", { name: "Build the brief", exact: true }).click();
  await expect(page.getByText("₹15,000").first()).toBeVisible();
  await expect(page.getByText(/Within 10 days, by \w{3}, \d+ \w{3} \d{4}/).first()).toBeVisible();

  // One question per open point, numbered 1..n in order.
  await page.getByRole("button", { name: "Go to questions", exact: true }).click();
  const labels = await page.locator("label", { hasText: /^Question \d+$/ }).allTextContents();
  expect(labels).toEqual(Array.from({ length: open }, (_, i) => `Question ${i + 1}`));

  // wa.me and mailto carry the exact text: Hinglish, emoji and line breaks.
  const text = (await page.locator("#reply-text").inputValue()).trim();
  const wa = (await page.getByRole("link", { name: /Open in WhatsApp/ }).getAttribute("href"))!;
  expect(wa.startsWith("https://wa.me/?text=")).toBe(true);
  expect(decodeURIComponent(wa.slice("https://wa.me/?text=".length))).toBe(text);
  expect(text).toContain("\n");
  await page.getByRole("radio", { name: "Email" }).click();
  const mail = (await page.getByRole("link", { name: /Open in mail app/ }).getAttribute("href"))!;
  expect(mail.startsWith("mailto:?subject=")).toBe(true);
  const body = decodeURIComponent(mail.split("&body=")[1]);
  expect(body).toContain("\r\n");
  expect(body.replace(/\r\n/g, "\n")).toBe((await page.locator("#reply-text").inputValue()).trim());

  await page.getByRole("button", { name: "Make a work plan" }).click();
  await expect(page.getByText(/isn’t confirmed/)).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: /deadline \(/ })).toBeVisible();
  await expectNoSeriousA11yIssues(page);
});

test.describe("fixes from the live review", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/analyze", (route) => route.fulfill({ status: 503, json: { error: "no_ai", message: "Read by rules only." } }));
  });

  test("keyboard mashing and lorem ipsum are refused like “hi”, and the note clears as you type", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Client request").fill("asdkjh qwe zzz lorem ipsum");
    await page.getByRole("button", { name: "Review request" }).click();
    const alert = page.getByRole("alert").filter({ hasText: /placeholder text|doesn’t read like a request/ });
    await expect(alert).toBeVisible();
    await expect(page.getByText("in the request")).toHaveCount(0);
    await page.getByLabel("Client request").press("End");
    await page.getByLabel("Client request").pressSequentially(" x");
    await expect(alert).toHaveCount(0);
  });

  test("two separate requests are not merged: pick one, or review both with the clashes flagged", async ({ page }) => {
    await page.goto("/");
    await page
      .getByLabel("Client request")
      .fill("Need a website for my gym, budget Rs25,000, due 15 Jan. Also a logo for my bakery, budget 8000, by 20 Dec.");
    await page.getByRole("button", { name: "Review request" }).click();
    await expect(page.getByRole("heading", { name: "This looks like 2 separate requests" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("heading", { name: "Website for the gym" })).toBeVisible();
    await expect(page.getByText("Budget ₹25,000")).toBeVisible();
    await expect(page.getByText("Budget ₹8,000")).toBeVisible();
    await expectNoSeriousA11yIssues(page);

    await page.getByRole("button", { name: /Review them together, with the different budgets and deadlines flagged/ }).click();
    await expect(page.getByText("in the request").first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/2 different budgets in the message/)).toBeVisible();
    await page.getByRole("button", { name: "Build the brief", exact: true }).click();
    await expect(page.getByText(/The message gives 2 different budgets: ₹25,000 and ₹8,000/)).toBeVisible();
    await page.getByRole("button", { name: "Go to Plan", exact: true }).click();
    await expect(page.getByText(/Two deadlines in the request/)).toBeVisible();

    // Back to the choice, and just the logo this time: one budget, one date, nothing mixed in.
    await page.goBack();
    await expect(page.getByRole("heading", { name: "This looks like 2 separate requests" })).toBeVisible();
    await page.getByRole("listitem").filter({ hasText: "Logo for the bakery" }).getByRole("button", { name: "Review this one" }).click();
    await expect(page.getByText("in the request").first()).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Build the brief", exact: true }).click();
    await expect(page.getByText("₹8,000").first()).toBeVisible();
    await expect(page.getByText("₹25,000")).toHaveCount(0);
  });

  test("the same file twice is skipped, a broken PDF gets a plain message and doesn't take a place", async ({ page, isMobile }) => {
    test.skip(isMobile, "covered on desktop");
    await page.goto("/");
    const input = page.locator('input[type="file"]');
    await input.setInputFiles(join(__dirname, "fixtures", "request.pdf"));
    await expect(page.getByText(/\d+ chars/)).toHaveCount(1, { timeout: 30_000 });
    await input.setInputFiles(join(__dirname, "fixtures", "request.pdf"));
    await expect(page.getByRole("alert").filter({ hasText: "“request.pdf” is already attached, so it was skipped." })).toBeVisible();

    const same = "Need a logo for my bakery by 20 December. Budget 8000.";
    await input.setInputFiles([
      { name: "a.txt", mimeType: "text/plain", buffer: Buffer.from(same) },
      { name: "b.txt", mimeType: "text/plain", buffer: Buffer.from(same) },
    ]);
    await expect(page.getByText(/Same text as “(?:a\.txt|request\.pdf)”, so it was left out/)).toBeVisible({ timeout: 15_000 });

    await input.setInputFiles({ name: "broken.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 this is not really a pdf") });
    await expect(page.getByText(/Couldn’t open this PDF\. It may be damaged/)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/Invalid PDF structure/)).toHaveCount(0);
    // request.pdf and one of the .txt files count; the copy and the broken PDF don't.
    await expect(page.getByText("2/5")).toBeVisible();
  });

  test("steps are ticked only once opened; a removed question can be undone and leaves the plan", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Client request").fill("Need a logo for my bakery by 20 December. Call me on 98765 43210.");
    await page.getByRole("button", { name: "Review request" }).click();
    await expect(page.getByText("in the request").first()).toBeVisible({ timeout: 30_000 });

    await page.getByRole("button", { name: "Go to Plan", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Work plan" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Go to Review", exact: true })).toHaveAttribute("data-done", "true");
    await expect(page.getByRole("button", { name: "Go to Brief", exact: true })).not.toHaveAttribute("data-done", "true");
    await expect(page.getByRole("button", { name: "Go to Questions", exact: true })).not.toHaveAttribute("data-done", "true");
    await expect(page.getByText(/You skipped the brief and questions/)).toBeVisible();
    const waiting = page.locator("div", { has: page.getByRole("heading", { name: "Waiting on the client" }) }).last();
    await expect(waiting.getByRole("button", { name: /^Budget · question \d+$/ })).toBeVisible();

    await page.getByRole("button", { name: "Go to Brief", exact: true }).click();
    // The phone number is a contact detail, not part of the brief.
    await expect(page.getByRole("heading", { name: "Contact details" })).toBeVisible();
    await expect(page.getByText("98765 43210").first()).toBeVisible();

    await page.getByRole("button", { name: "Go to Questions", exact: true }).click();
    const wa = (await page.getByRole("link", { name: /Open in WhatsApp/ }).getAttribute("href"))!;
    expect(wa.startsWith("https://wa.me/919876543210?text=")).toBe(true);
    const asks = page.locator("textarea[id^=q-]");
    const n = await asks.count();
    const texts = await asks.evaluateAll((els) => els.map((e) => (e as HTMLTextAreaElement).value));
    expect(texts.join(" ")).not.toMatch(/98765/);
    const k = texts.findIndex((t) => /budget/i.test(t));
    expect(k).toBeGreaterThanOrEqual(0);
    await page.getByRole("button", { name: `Remove question ${k + 1}` }).click();
    await expect(asks).toHaveCount(n - 1);
    await page.getByRole("status").getByRole("button", { name: "Undo" }).click();
    await expect(asks).toHaveCount(n);
    await expect(asks.nth(k)).toHaveValue(texts[k]);
    await page.getByRole("button", { name: `Remove question ${k + 1}` }).click();
    await expect(asks).toHaveCount(n - 1);

    await page.getByRole("button", { name: "Go to Plan", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Waiting on the client" })).toBeVisible();
    await expect(waiting.getByRole("button", { name: /^Budget/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Go to Brief", exact: true })).toHaveAttribute("data-done", "true");
  });
});

test("the opening screen plays on every load, lets clicks through, and fades with reduced motion", async ({ page, browser }) => {
  // Note, at first paint, whether the opening screen is set to play (no timing race with its 1.7 s).
  const watch = () => {
    const w = window as unknown as { introAtStart?: boolean };
    const obs = new MutationObserver(() => {
      if (!document.body) return;
      w.introAtStart = !document.documentElement.classList.contains("no-intro");
      obs.disconnect();
    });
    obs.observe(document, { childList: true, subtree: true });
  };
  const playedAtStart = (p: Page) => p.evaluate(() => (window as unknown as { introAtStart?: boolean }).introAtStart);
  await page.addInitScript(watch);
  await page.goto("/");
  expect(await playedAtStart(page)).toBe(true);
  // The logo, the name and the loading bar on a dark screen.
  const intro = page.locator(".intro");
  await expect(intro.locator(".intro-logo")).toBeAttached();
  await expect(intro.locator(".intro-bar")).toBeAttached();
  // The page underneath works straight away.
  await page.getByRole("button", { name: "Try a Hinglish example" }).click();
  await expect(page.getByLabel("Client request")).toHaveValue(/10 din me chahiye/, { timeout: 10_000 });
  await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains("no-intro")), { timeout: 5_000 }).toBe(true);
  expect(await intro.evaluate((e) => getComputedStyle(e).display)).toBe("none");
  // Every load plays it again: a reload, another tab, a direct link.
  await page.reload();
  expect(await playedAtStart(page)).toBe(true);
  const tab = await page.context().newPage();
  await tab.addInitScript(watch);
  await tab.goto("/#req");
  expect(await playedAtStart(tab)).toBe(true);
  await tab.close();
  // Other pages don't have it.
  await page.goto("/how");
  expect(await page.evaluate(() => document.documentElement.classList.contains("no-intro"))).toBe(true);

  // Motion turned off: still shown, as a short fade with nothing moving.
  const calm = await browser.newContext({ reducedMotion: "reduce" });
  const still = await calm.newPage();
  await still.addInitScript(watch);
  await still.goto("/");
  expect(await playedAtStart(still)).toBe(true);
  const style = await still.locator(".intro").evaluate((e) => ({ name: getComputedStyle(e).animationName, duration: getComputedStyle(e).animationDuration, logo: getComputedStyle(e.querySelector(".intro-logo")!).animationName }));
  expect(style).toEqual({ name: "intro-out", duration: "0.3s", logo: "none" });
  await expect.poll(() => still.evaluate(() => document.documentElement.classList.contains("no-intro")), { timeout: 2_000 }).toBe(true);
  await calm.close();
});

test.describe("round 4 fixes", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/analyze", (route) => route.fulfill({ status: 503, json: { error: "no_ai", message: "Read by rules only." } }));
  });

  const review = async (page: Page, text: string) => {
    await page.goto("/");
    await page.getByLabel("Client request").fill(text);
    await page.getByRole("button", { name: "Review request" }).click();
    await expect(page.getByText("in the request").first()).toBeVisible({ timeout: 30_000 });
  };

  test("the greeting alert goes on the first keystroke, typed straight into the box", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Client request").fill("hi");
    await page.getByRole("button", { name: "Review request" }).click();
    const alert = page.getByRole("alert").filter({ hasText: "is a greeting" });
    await expect(alert).toBeVisible();
    // Focus moved to the box: no click needed before typing.
    await expect(page.getByLabel("Client request")).toBeFocused();
    await page.keyboard.press("Backspace");
    await expect(alert).toHaveCount(0);
    await page.keyboard.type("i");
    await expect(alert).toHaveCount(0);
  });

  test("score, segments and plan bars are drawn complete at once; undo restores a question fully", async ({ page }) => {
    await page.goto("/");
    await page.evaluate(() => {
      const w = window as unknown as { scores: string[] };
      w.scores = [];
      new MutationObserver(() => {
        for (const el of document.querySelectorAll("span.tabular-nums")) if (/%$/.test(el.textContent ?? "")) w.scores.push(el.textContent!);
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    await page.getByLabel("Client request").fill("Need a website for my gym with membership booking, clean and modern, budget 25000 by 15 Jan.");
    await page.getByRole("button", { name: "Review request" }).click();
    await expect(page.getByText("in the request").first()).toBeVisible({ timeout: 30_000 });
    const scores = await page.evaluate(() => (window as unknown as { scores: string[] }).scores);
    expect(new Set(scores).size).toBe(1);
    expect(await page.locator('[aria-label="Key decisions"] button').evaluateAll((els) => els.map((e) => getComputedStyle(e).transform))).toEqual(
      expect.arrayContaining(["none"]),
    );
    expect(await page.locator('[aria-label="Key decisions"] button').evaluateAll((els) => els.every((e) => /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/.test(getComputedStyle(e).transform)))).toBe(true);

    // The panel with the step buttons doesn't move with scrolling: a click lands where it's aimed.
    expect(await page.getByRole("list", { name: "Progress" }).evaluate((ol) => getComputedStyle(ol.closest("section")!).animationName)).toBe("none");
    await page.getByRole("button", { name: "Go to Questions", exact: true }).click();
    const items = page.locator("ol > li");
    const n = await items.count();
    await page.getByRole("button", { name: "Remove question 1" }).click();
    await page.getByRole("status").getByRole("button", { name: "Undo" }).click();
    // The bar goes at once, and the question is back in full: visible, full height, in place.
    await expect(page.getByRole("status").filter({ hasText: "Question removed" })).toHaveCount(0);
    await expect(items).toHaveCount(n);
    await expect.poll(() => items.first().evaluate((e) => [getComputedStyle(e).opacity, e.getBoundingClientRect().height > 40].join())).toBe("1,true");

    await page.getByRole("button", { name: "Go to Plan", exact: true }).click();
    // Deliverables and features are counted apart (the AI reads "membership booking" as a feature; the rules may not).
    await expect(page.getByText(/^1 confirmed deliverable(?: and \d+ features?)? scheduled$/)).toBeVisible();
    const bars = page.locator("[title*='Dec'], [title*='Jan']").filter({ has: page.locator("xpath=self::div") });
    expect(await bars.evaluateAll((els) => els.every((e) => getComputedStyle(e).transform === "none"))).toBe(true);
  });

  test("a toast belongs to its step; step banners say what was skipped or already done", async ({ page }) => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await review(page, "Need a logo for my bakery by 20 December.");
    await page.getByRole("button", { name: "Go to Questions", exact: true }).click();
    await page.getByRole("button", { name: "Copy message" }).click();
    await expect(page.getByRole("status").filter({ hasText: /copied|clipboard/i })).toBeVisible();
    await page.getByRole("button", { name: "Go to Plan", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: /copied|clipboard/i })).toHaveCount(0);
    // Questions seen, brief not: the banner is about the brief only.
    await expect(page.getByText("Plan ready. You skipped the brief", { exact: true })).toBeVisible();
    await expect(page.getByText(/it lists what they confirmed, and the plan is built from it/)).toBeVisible();
    // Back on Questions, the plan exists: "View plan", not "Now plan the work".
    await page.getByRole("button", { name: "Go to Questions", exact: true }).click();
    await expect(page.getByText("Questions ready. Now plan the work")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "View plan" })).toBeVisible();
  });

  test("the reply: an honest header, and a language choice for the email too", async ({ page }) => {
    await review(page, "Bhai mujhe apni dukaan ke liye ek website chahiye, simple sa but premium lagna chahiye. Online order wala feature bhi ho. Budget 15000 hai aur 10 din me chahiye.");
    await page.getByRole("button", { name: "Go to Questions", exact: true }).click();
    await expect(page.getByText(/only the questions above; the email also lists what’s confirmed/)).toBeVisible();
    // "simple" is asked about once, inside the simple-vs-premium question.
    const asks = await page.locator("textarea[id^=q-]").evaluateAll((els) => els.map((e) => (e as HTMLTextAreaElement).value));
    expect(asks.filter((q) => /simple/i.test(q))).toHaveLength(1);
    await page.getByRole("radio", { name: "Email" }).click();
    await expect(page.getByText("only confirmed points and the questions above")).toBeVisible();
    const lang = page.getByLabel("Language");
    await expect(lang).toHaveValue("english");
    await expect(page.locator("#reply-text")).toHaveValue(/^Hello,/);
    await lang.selectOption("hinglish");
    await expect(page.locator("#reply-text")).toHaveValue(/^Namaste,[\s\S]*Dhanyavaad,/);
    // WhatsApp keeps its own language.
    await page.getByRole("radio", { name: "WhatsApp" }).click();
    await expect(page.getByLabel("Language")).toHaveValue("hinglish");
  });

  test("split requests: exact quotes, the other one saved as a draft; one draft per request", async ({ page }) => {
    await page.goto("/");
    const text = "Need a website for my gym, budget Rs25,000, due 15 Jan. Mail ravi@gymfit.in for photos. Also a logo for my bakery, budget 8000, by 20 Dec.";
    await page.getByLabel("Client request").fill(text);
    await page.getByRole("button", { name: "Review request" }).click();
    await expect(page.getByRole("heading", { name: "This looks like 2 separate requests" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/ravi@gymfit\.in/)).toBeVisible();
    await expect(page.getByText(/gymfit\. in/)).toHaveCount(0);
    await expect(page.getByText(/saved to your drafts on the home page/)).toBeVisible();
    await page.getByRole("listitem").filter({ hasText: "Website for the gym" }).getByRole("button", { name: "Review this one" }).click();
    await expect(page.getByText("in the request").first()).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: /New request/ }).first().click();
    const drafts = page.locator("section", { has: page.getByRole("heading", { name: "Pick up where you left off" }) });
    // Split drafts are named for what they are, not by their first words.
    await expect(drafts.getByText("Logo for the bakery", { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(drafts.getByText("Website for the gym", { exact: true })).toBeVisible();

    // Reading the same request again updates its draft instead of adding a copy.
    const before = await drafts.getByText(/Logo for the bakery/).count();
    await page.getByLabel("Client request").fill("Also a logo for my bakery, budget 8000, by 20 Dec.");
    await page.getByRole("button", { name: "Review request" }).click();
    await expect(page.getByText("in the request").first()).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: /New request/ }).first().click();
    await expect(drafts.getByText(/Logo for the bakery/)).toHaveCount(before);
  });

  test("a link to #req lands on the whole request card; chips and upload errors behave", async ({ page, isMobile }) => {
    await page.goto("/#req");
    await page.waitForTimeout(500);
    // The glowing border can't be scrolled by the link (that showed its gradient as a block).
    expect(await page.locator(".glow-ring").evaluate((e) => e.scrollTop)).toBe(0);
    // …and the card is on screen from its top (example chips) to the request box.
    const card = (await page.locator(".glow-ring").boundingBox())!;
    expect(card.y).toBeGreaterThanOrEqual(0);
    await expect(page.locator("#req")).toBeInViewport();
    test.skip(isMobile, "chips and uploads are covered on desktop");
    await page.getByRole("button", { name: /Logo for a bakery/ }).click();
    const tick = page.getByRole("button", { name: /Logo for a bakery/ }).locator("svg");
    await expect(tick).toBeVisible();
    expect(await tick.evaluate((e) => e.getBoundingClientRect().width)).toBeGreaterThan(8);
    await page.locator('input[type="file"]').setInputFiles({ name: "broken.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 broken") });
    await expect(page.getByText(/Couldn’t open this PDF/)).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: /Remove broken\.pdf/ }).click();
    // Gone at once: nothing left to slide over the Attach / Record row.
    await expect(page.getByText("broken.pdf")).toHaveCount(0);
  });
});

test.describe("round 5 fixes", () => {
  test("a new visitor gets the dark theme from the very first frame, even with a light device setting", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    // Recorded before the first paint: the theme class and the page colour the browser will draw.
    await page.addInitScript(() => {
      requestAnimationFrame(() => {
        const html = document.documentElement;
        (window as unknown as { firstFrame: unknown }).firstFrame = { dark: html.classList.contains("dark"), bg: getComputedStyle(html).backgroundColor };
      });
    });
    await page.goto("/");
    const first = await page.evaluate(() => (window as unknown as { firstFrame: { dark: boolean; bg: string } }).firstFrame);
    expect(first.dark).toBe(true);
    const [r, g, b] = first.bg.match(/\d+/g)!.map(Number);
    expect(r + g + b).toBeLessThan(120);
  });

  test("the theme button says what it will do, in both themes", async ({ page }) => {
    await page.goto("/");
    const toLight = page.getByRole("button", { name: "Switch to light theme" });
    await expect(toLight).toBeVisible();
    await toLight.click();
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    const toDark = page.getByRole("button", { name: "Switch to dark theme" });
    await expect(toDark).toBeVisible();
    await toDark.click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(toLight).toBeVisible();
  });

  test("switching theme repaints at once: no colour fades on the switch", async ({ page }) => {
    await page.goto("/");
    // A button with its own colour transition: right after the click it must already show the new colour.
    const btn = page.getByRole("button", { name: "Load sample projects" });
    const before = await btn.evaluate((e) => getComputedStyle(e).backgroundColor);
    const after = await page.evaluate(() => {
      (document.querySelector('[aria-label="Switch to light theme"]') as HTMLButtonElement).click();
      const el = [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Load sample projects"))!;
      return { bg: getComputedStyle(el).backgroundColor, transition: getComputedStyle(el).transitionDuration };
    });
    expect(after.transition).toMatch(/^0s/);
    await page.waitForTimeout(500);
    expect(await btn.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(after.bg);
    expect(after.bg).not.toBe(before);
  });

  test("a finished draft reopens on its last step, every step ticked, with View plan (after Back too)", async ({ page }) => {
    await page.route("**/api/analyze", (route) => route.fulfill({ status: 503, json: { error: "no_ai", message: "Read by rules only." } }));
    await page.goto("/");
    await page.getByLabel("Client request").fill("Need a logo for my bakery Sweet Crumbs by 20 December, budget 8000.");
    await page.getByRole("button", { name: "Review request" }).click();
    await expect(page.getByText("in the request").first()).toBeVisible({ timeout: 30_000 });
    for (const step of ["Brief", "Questions", "Plan"]) await page.getByRole("button", { name: `Go to ${step}`, exact: true }).click();
    const steps = page.getByRole("list", { name: "Progress" }).getByRole("button");
    const ticks = () => steps.evaluateAll((bs) => bs.map((b) => (b as HTMLElement).dataset.done === "true"));
    await expect.poll(ticks).toEqual([true, true, true, true]);

    // Home with the Back button (the list there was loaded before this progress), then reopen.
    await page.goBack();
    await expect(page.getByLabel("Client request")).toBeVisible();
    await page.getByRole("button", { name: /Sweet Crumbs/ }).first().click();
    await expect(page.getByRole("button", { name: "Go to Plan", exact: true })).toHaveAttribute("aria-current", "step");
    await expect.poll(ticks).toEqual([true, true, true, true]);
    // From the earlier steps, the plan is one click away.
    await page.getByRole("button", { name: "Go to Review", exact: true }).click();
    await page.getByRole("button", { name: "View plan" }).click();
    await expect(page.getByRole("button", { name: "Go to Plan", exact: true })).toHaveAttribute("aria-current", "step");
  });

  test("Review on the same text reopens its review with progress kept; edited text asks first", async ({ page }) => {
    await page.route("**/api/analyze", (route) => route.fulfill({ status: 503, json: { error: "no_ai", message: "Read by rules only." } }));
    const text = "Need a logo for my bakery Sweet Crumbs by 20 December, budget 8000.";
    await page.goto("/");
    await page.getByLabel("Client request").fill(text);
    await page.getByRole("button", { name: "Review request" }).click();
    await expect(page.getByText("in the request").first()).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Go to Brief", exact: true }).click();
    await page.getByRole("button", { name: "Go to Plan", exact: true }).click();

    // Home (the text is still in the box) and Review again, unchanged: the same review, same step.
    await page.getByRole("button", { name: "Unvague home" }).click();
    await expect(page.getByLabel("Client request")).toHaveValue(text);
    await page.getByRole("button", { name: "Review request" }).click();
    await expect(page.getByRole("button", { name: "Go to Plan", exact: true })).toHaveAttribute("aria-current", "step");
    await expect(page.getByRole("button", { name: "Go to Brief", exact: true })).toHaveAttribute("data-done", "true");

    // Edited: nothing is replaced without asking.
    await page.getByRole("button", { name: "Unvague home" }).click();
    await page.getByLabel("Client request").fill(text.replace("20 December", "24 December"));
    await page.getByRole("button", { name: "Review request" }).click();
    const ask = page.getByRole("alertdialog", { name: "You changed this request after reviewing it" });
    await expect(ask).toBeVisible();
    await ask.getByRole("button", { name: "Cancel" }).click();
    await expect(ask).toHaveCount(0);
    await page.getByRole("button", { name: "Review request" }).click();
    await ask.getByRole("button", { name: "Review as a new request" }).click();
    await expect(page.getByText("in the request").first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("button", { name: "Go to Review", exact: true })).toHaveAttribute("aria-current", "step");
    // Both reviews are kept.
    await page.getByRole("button", { name: "Unvague home" }).click();
    const drafts = page.locator("section", { has: page.getByRole("heading", { name: "Pick up where you left off" }) });
    await expect(drafts.getByRole("listitem").filter({ hasText: "Sweet Crumbs" })).toHaveCount(2);
  });

  test("attachments are cleared once their request is reviewed", async ({ page }) => {
    await page.route("**/api/analyze", (route) => route.fulfill({ status: 503, json: { error: "no_ai", message: "Read by rules only." } }));
    await page.goto("/");
    await page.locator('input[type="file"]').setInputFiles({
      name: "brief.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("Need a logo for my bakery Sweet Crumbs by 20 December, budget 8000."),
    });
    await expect(page.getByText("brief.txt")).toBeVisible();
    await page.getByRole("button", { name: "Review request" }).click();
    await page.getByRole("button", { name: "Looks right, review it" }).click();
    await expect(page.getByText("in the request").first()).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Unvague home" }).click();
    await expect(page.getByLabel("Client request")).toBeVisible();
    await expect(page.getByText("brief.txt")).toHaveCount(0);
  });

  test("a real PNG screenshot is read, also after a cut-off model was cached", async ({ page }) => {
    test.setTimeout(180_000);
    const png = join(__dirname, "fixtures", "bakery-request.png");
    const chip = page.getByRole("listitem").filter({ hasText: "bakery-request.png" });
    await page.goto("/");
    await page.locator('input[type="file"]').setInputFiles(png);
    await expect(chip).toContainText(/\d+ chars/, { timeout: 90_000 });

    // Cut the cached models short, as a closed tab or a full disk would, and read it again.
    await page.getByRole("button", { name: "Remove bakery-request.png" }).click();
    const cut = await page.evaluate(
      () =>
        new Promise<number>((done) => {
          const open = indexedDB.open("keyval-store");
          open.onsuccess = () => {
            const store = open.result.transaction("keyval", "readwrite").objectStore("keyval");
            const keys = store.getAllKeys();
            keys.onsuccess = () => {
              for (const key of keys.result) {
                const get = store.get(key);
                get.onsuccess = () => store.put((get.result as Uint8Array).slice(0, 50_000), key);
              }
              done(keys.result.length);
            };
          };
        }),
    );
    expect(cut).toBeGreaterThan(0);
    await page.locator('input[type="file"]').setInputFiles(png);
    await expect(chip).toContainText(/\d+ chars/, { timeout: 90_000 });
    await page.getByRole("button", { name: "Review request" }).click();
    await expect(page.locator("textarea").first()).toHaveValue(/bakery Sweet\s+Crumbs[\s\S]*15,000/);
  });

  test("the plan's deadline label sits on the dashed deadline line", async ({ page }) => {
    await page.route("**/api/analyze", (route) => route.fulfill({ status: 503, json: { error: "no_ai", message: "Read by rules only." } }));
    for (const text of [
      // Due at the timeline's end, and due mid-way through a plan that overruns.
      `Need a website for my gym with booking and payments, budget 40000, by ${inDays(20)}.`,
      `Need a website for my gym with class booking, payments, a blog and a shop, budget 60000, by ${inDays(8)}.`,
    ]) {
      await page.goto("/");
      await page.getByLabel("Client request").fill(text);
      await page.getByRole("button", { name: "Review request" }).click();
      await expect(page.getByText("in the request").first()).toBeVisible({ timeout: 30_000 });
      await page.getByRole("button", { name: "Go to Plan", exact: true }).click();
      const label = (await page.locator("[data-deadline-label]").boundingBox())!;
      const lineX = await page.locator("[data-deadline-line]").first().evaluate((e) => e.getBoundingClientRect().left);
      expect(lineX).toBeGreaterThanOrEqual(label.x - 2);
      expect(lineX).toBeLessThanOrEqual(label.x + label.width + 2);
    }
  });

  test("each open field in the brief asks the same thing as its question", async ({ page }) => {
    await page.route("**/api/analyze", (route) => route.fulfill({ status: 503, json: { error: "no_ai", message: "Read by rules only." } }));
    await page.goto("/");
    await page.getByLabel("Client request").fill("Can you design a nice logo for my bakery Sweet Crumbs? Something clean and fresh, I need it by 20 December.");
    await page.getByRole("button", { name: "Review request" }).click();
    await expect(page.getByText("in the request").first()).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Go to Questions", exact: true }).click();
    const questions = await page.locator("textarea[id^=q-]").evaluateAll((els) => els.map((e) => (e as HTMLTextAreaElement).value.trim()));
    const style = questions.find((q) => q.includes("“nice”"))!;
    expect(style).toBeTruthy();
    await page.getByRole("button", { name: "Go to Brief", exact: true }).click();
    // The look-and-feel hint is that very question, word for word…
    await expect(page.getByText(`Ask: ${style}`, { exact: true })).toBeVisible();
    // …and every hint is one of the questions.
    const hints = await page.getByText(/^Ask: /).allTextContents();
    expect(hints.length).toBeGreaterThan(0);
    for (const h of hints) expect(questions).toContain(h.replace(/^Ask: /, "").trim());
  });

  test("the opening screen plays on every screen size, ends within 2 seconds, and a key ends it at once", async ({ browser, isMobile }) => {
    test.skip(isMobile, "screen sizes are set one by one below");
    // Notes whether the opening screen is up when the page first has a body, and how long it stays
    // (from then until it ends), so a slow page load on a busy machine isn't counted as intro time.
    const playedAtStart = () => {
      const w = window as unknown as { introAtStart?: boolean; introFrom?: number; introMs?: number };
      const obs = new MutationObserver(() => {
        if (!document.body) return;
        w.introAtStart = !document.documentElement.classList.contains("no-intro");
        w.introFrom = performance.now();
        obs.disconnect();
        new MutationObserver((_, o) => {
          if (!document.documentElement.classList.contains("no-intro")) return;
          w.introMs = performance.now() - w.introFrom!;
          o.disconnect();
        }).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
      });
      obs.observe(document, { childList: true, subtree: true });
    };
    const visit = async (size: { width: number; height: number }) => {
      const context = await browser.newContext({ viewport: size });
      const page = await context.newPage();
      await page.addInitScript(playedAtStart);
      await page.goto("/");
      const played = await page.evaluate(() => (window as unknown as { introAtStart?: boolean }).introAtStart);
      return { context, page, played };
    };
    // Laptop, big monitor (returning visitors on a PC), tablet, phone: it plays on all of them.
    for (const size of [{ width: 1280, height: 720 }, { width: 1920, height: 1000 }, { width: 1024, height: 1250 }, { width: 390, height: 664 }, { width: 768, height: 1400 }]) {
      const { context, page, played } = await visit(size);
      expect(played, `${size.width}x${size.height}`).toBe(true);
      await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains("no-intro")), { timeout: 3_000 }).toBe(true);
      // 1.7 s on screen: under 2 seconds.
      expect(await page.evaluate(() => (window as unknown as { introMs?: number }).introMs)).toBeLessThan(2_000);
      await context.close();
    }
    // A key press ends it at once.
    const first = await visit({ width: 1920, height: 1000 });
    expect(first.played).toBe(true);
    await first.page.keyboard.press("Shift");
    expect(await first.page.evaluate(() => document.documentElement.classList.contains("no-intro"))).toBe(true);
    await first.context.close();
  });

  test("the browser's bar colour follows the theme, and step changes never show a dark band", async ({ page }) => {
    await page.route("**/api/analyze", (route) => route.fulfill({ status: 503, json: { error: "no_ai", message: "Read by rules only." } }));
    const bar = () => page.evaluate(() => [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].map((m) => m.content));
    await page.goto("/");
    expect(await bar()).toEqual(["#0e0f12"]);
    await page.getByRole("button", { name: "Switch to light theme" }).click();
    expect(await bar()).toEqual(["#f5f5f2"]);
    // Set before first paint on the next load too.
    await page.reload();
    expect(await bar()).toEqual(["#f5f5f2"]);

    // In the light theme, nothing dark spans the bottom of the screen while the steps change.
    await page.getByLabel("Client request").fill("Need a website for my gym with booking and payments, clean and modern, budget 40000, by 30 December.");
    await page.getByRole("button", { name: "Review request" }).click();
    await expect(page.getByText("in the request").first()).toBeVisible({ timeout: 30_000 });
    await page.evaluate(() => {
      const w = window as unknown as { darkBottom: number };
      w.darkBottom = 0;
      const check = () => {
        // What is painted along the bottom edge, from the very left to the very right: cards keep a
        // margin from the screen's sides, so only a band could be dark at both edges.
        const y = innerHeight - 2;
        const spans = [1, innerWidth / 2, innerWidth - 2].map((x) => {
          let el = document.elementFromPoint(x, y) as HTMLElement | null;
          while (el && getComputedStyle(el).backgroundColor.replace(/\s/g, "").match(/rgba\(\d+,\d+,\d+,0\)|transparent/)) el = el.parentElement;
          const [r, g, b] = (el ? getComputedStyle(el).backgroundColor : getComputedStyle(document.documentElement).backgroundColor).match(/\d+/g)!.map(Number);
          return r + g + b < 150;
        });
        if (spans.every(Boolean)) w.darkBottom++;
        requestAnimationFrame(check);
      };
      requestAnimationFrame(check);
    });
    for (const step of ["Brief", "Questions", "Plan", "Review"]) {
      const go = page.getByRole("button", { name: `Go to ${step}`, exact: true });
      await go.scrollIntoViewIfNeeded();
      await go.click();
      await expect(go).toHaveAttribute("aria-current", "step");
      await page.waitForTimeout(700);
    }
    expect(await page.evaluate(() => (window as unknown as { darkBottom: number }).darkBottom)).toBe(0);
  });

  test("the home page draws its lower sections only near the screen, and they show once scrolled to", async ({ page }) => {
    await page.goto("/");
    const lower = page.locator(".home-below > *");
    expect(await lower.count()).toBeGreaterThan(5);
    // Off screen, they are skipped by the browser…
    expect(await lower.evaluateAll((els) => els.map((e) => getComputedStyle(e).contentVisibility))).toEqual(
      expect.arrayContaining(["auto"]),
    );
    const last = lower.last();
    // The section's own box stays; what's inside it is skipped until it nears the screen.
    const inside = (e: Element) => e.querySelector("*")!.checkVisibility({ contentVisibilityAuto: true });
    expect(await last.evaluate(inside)).toBe(false);
    // …and drawn as soon as they are scrolled to, staying where the scroll put them.
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    expect(await last.evaluate(inside)).toBe(true);
    await page.waitForTimeout(300);
    await expect(last).toBeInViewport();
  });
});

test.describe("round 6 fixes", () => {
  test("the same request as two files whose text differs by one character is attached once", async ({ page, isMobile }) => {
    test.skip(isMobile, "covered on desktop");
    await page.goto("/");
    const text = "Hi, I need a website for my gym by 20 December. Budget Rs.25,000. Need membership booking online.";
    await page.locator('input[type="file"]').setInputFiles([
      { name: "request.txt", mimeType: "text/plain", buffer: Buffer.from(text) },
      { name: "request-copy.txt", mimeType: "text/plain", buffer: Buffer.from(text.replace("membership", "rnembership")) },
    ]);
    await expect(page.getByText(/Almost the same text as “request(?:-copy)?\.txt”, so it was left out/)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("1/5")).toBeVisible();
  });

  test("split drafts get short titles, and picking an already reviewed part opens it instead of a copy", async ({ page }) => {
    await page.route("**/api/analyze", (route) => route.fulfill({ status: 503, json: { error: "no_ai", message: "Read by rules only." } }));
    await page.goto("/");
    const text = "Hi, I need a website for my gym by 20 December. Budget Rs.25,000. Need membership booking online. Also, separately, my sister runs a small bakery and needs a logo. Budget about ₹8,000. Can you also suggest colours?";
    const pick = async (label: string) => {
      await page.getByLabel("Client request").fill(text);
      await page.getByRole("button", { name: "Review request" }).click();
      await expect(page.getByRole("heading", { name: "This looks like 2 separate requests" })).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText(/Budget About/)).toHaveCount(0);
      await page.getByRole("listitem").filter({ hasText: label }).getByRole("button", { name: "Review this one" }).click();
      await expect(page.getByRole("heading", { level: 1, name: label })).toBeVisible({ timeout: 30_000 });
      await page.getByRole("button", { name: /New request/ }).first().click();
    };
    await pick("Logo for the bakery");
    const drafts = page.locator("section", { has: page.getByRole("heading", { name: "Pick up where you left off" }) });
    await expect(drafts.getByText("Website for the gym", { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(drafts.getByText(/Also, separately/)).toHaveCount(0);
    // The gym part was saved when the logo was picked: picking it now opens that draft, no second "Website for the gym".
    await pick("Website for the gym");
    await expect(drafts.getByText(/^Website for the gym/)).toHaveCount(1);
    await expect(drafts.getByText(/^Logo for the bakery/)).toHaveCount(1);
  });

  test("removing a question keeps the others' numbers, as in the review", async ({ page }) => {
    await page.route("**/api/analyze", (route) => route.fulfill({ status: 503, json: { error: "no_ai", message: "Read by rules only." } }));
    await page.goto("/");
    await page.getByLabel("Client request").fill("Hi, I need a website for my gym by 20 December. Budget Rs.25,000. Need membership booking online.");
    await page.getByRole("button", { name: "Review request" }).click();
    await expect(page.getByText("in the request").first()).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Go to Questions", exact: true }).click();
    const labels = () => page.locator("textarea[id^=q-]").evaluateAll((els) => els.map((e) => document.querySelector(`label[for="${e.id}"]`)?.textContent?.trim() ?? ""));
    // Read once the list has settled: every question has its label.
    await expect.poll(async () => (await labels()).every(Boolean)).toBe(true);
    const before = await labels();
    expect(before.length).toBeGreaterThan(2);
    await page.getByRole("button", { name: "Remove question 2", exact: true }).click();
    await expect.poll(labels).toEqual(before.filter((l) => l !== "Question 2"));
  });

  test("reviewing the same text again opens the saved review with a short note", async ({ page }) => {
    await page.route("**/api/analyze", (route) => route.fulfill({ status: 503, json: { error: "no_ai", message: "Read by rules only." } }));
    await page.goto("/");
    const text = "Need a logo for my bakery Sweet Crumbs by 20 December, budget 8000.";
    await page.getByLabel("Client request").fill(text);
    await page.getByRole("button", { name: "Review request" }).click();
    await expect(page.getByText("in the request").first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("You reviewed this exact text before.")).toHaveCount(0);
    await page.getByRole("button", { name: /New request/ }).first().click();
    await page.getByLabel("Client request").fill(text);
    await page.getByRole("button", { name: "Review request" }).click();
    const note = page.getByRole("status").filter({ hasText: "You reviewed this exact text before." });
    await expect(note).toBeVisible({ timeout: 15_000 });
    await note.getByRole("button", { name: "OK" }).click();
    await expect(note).toHaveCount(0);
  });

  test("jumping straight to Questions marks Brief as skipped, with a link to it", async ({ page }) => {
    await page.route("**/api/analyze", (route) => route.fulfill({ status: 503, json: { error: "no_ai", message: "Read by rules only." } }));
    await page.goto("/");
    await page.getByLabel("Client request").fill("Need a logo for my bakery Sweet Crumbs by 20 December, budget 8000.");
    await page.getByRole("button", { name: "Review request" }).click();
    await expect(page.getByText("in the request").first()).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Go to Questions", exact: true }).click();
    const brief = page.getByRole("button", { name: "Go to Brief", exact: true });
    await expect(brief).toHaveAttribute("data-skipped", "true");
    await expect(brief).not.toHaveAttribute("data-done", "true");
    await page.getByRole("button", { name: "Check the brief" }).click();
    await expect(brief).toHaveAttribute("aria-current", "step");
    await page.getByRole("button", { name: "Go to Questions", exact: true }).click();
    await expect(brief).toHaveAttribute("data-done", "true");
    await expect(page.getByText("You skipped the brief.")).toHaveCount(0);
  });

  test("Save as PDF and the calendar download each confirm on screen", async ({ page }) => {
    await page.route("**/api/analyze", (route) => route.fulfill({ status: 503, json: { error: "no_ai", message: "Read by rules only." } }));
    await page.addInitScript(() => {
      window.print = () => {
        (window as unknown as { printed: number }).printed = ((window as unknown as { printed?: number }).printed ?? 0) + 1;
      };
    });
    await page.goto("/");
    await page.getByLabel("Client request").fill("Need a website for my gym with class booking by 20 December, budget 25000.");
    await page.getByRole("button", { name: "Review request" }).click();
    await expect(page.getByText("in the request").first()).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Go to Brief", exact: true }).click();
    await page.getByRole("button", { name: "Save as PDF" }).click();
    await expect(page.getByRole("status").filter({ hasText: "choose “Save as PDF” as the printer" })).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "Print window closed" })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);

    await page.getByRole("button", { name: "Go to Plan", exact: true }).click();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Add to calendar (.ics)" }).click();
    expect((await download).suggestedFilename()).toMatch(/^[a-z0-9-]+-plan\.ics$/);
    await expect(page.getByRole("status").filter({ hasText: /Calendar file downloaded: website-for-[a-z-]+-plan\.ics/ })).toBeVisible();
  });
});

test.describe("Quick check and Full brief", () => {
  const review = async (page: Page, text: string) => {
    await page.route("**/api/analyze", (route) => route.fulfill({ status: 503, json: { error: "no_ai", message: "Read by rules only." } }));
    await page.goto("/");
    await page.getByLabel("Client request").fill(text);
    await page.getByRole("button", { name: "Review request" }).click();
    await expect(page.getByText("in the request").first()).toBeVisible({ timeout: 30_000 });
  };

  test("Go deeper adds only the gym's extra checks, sends the Quick check as context, and puts its questions in the reply", async ({ page }) => {
    let sent: { quick: { asked: string[] }; checks: { id: string }[] } | null = null;
    await page.route("**/api/deeper", async (route) => {
      sent = route.request().postDataJSON();
      await route.fulfill({ status: 503, json: { error: "no_ai", message: "AI is not switched on. Extra checks read by rules only." } });
    });
    await review(page, "Hi, I need a website for my gym by 20 December. Budget Rs.25,000. Need membership booking online.");
    await expect(page.getByText(/^Quick check · Website request/)).toBeVisible();
    const before = await page.locator("[id^=item-]").evaluateAll((els) => els.map((e) => e.textContent));
    await page.getByRole("button", { name: "Go deeper" }).click();

    const full = page.locator("[data-full-brief]");
    await expect(full).toBeVisible({ timeout: 15_000 });
    // The Quick check went along as context; only the new checks were asked for.
    expect(sent!.quick.asked.length).toBeGreaterThan(0);
    expect(sent!.checks.map((c) => c.id)).toEqual(expect.arrayContaining(["gym-timings", "gym-plans"]));
    expect(sent!.checks.map((c) => c.id)).not.toContain("deadline");
    await expect(full.locator('[data-check="gym-timings"]')).toContainText("Ask the client");
    await expect(full.locator('[data-check="languages"]')).toContainText("Assumed");
    await expect(full.locator("[data-check=food-menu]")).toHaveCount(0);
    // The Quick check's points are exactly as they were.
    expect(await page.locator("[id^=item-]").evaluateAll((els) => els.map((e) => e.textContent))).toEqual(before);

    // The named feature is found; only the 4 most important asks are in the reply, one tick adds another.
    await expect(full.locator('[data-check="features-list"]')).toContainText("Found in the message");
    await expect(full.getByRole("checkbox", { name: "In the reply" })).toHaveCount(4);
    const optionalId = await full.locator("[data-check]").filter({ has: page.locator("input[type=checkbox]:not(:checked)") }).first().getAttribute("data-check");
    const optional = full.locator(`[data-check="${optionalId}"]`);
    await optional.getByRole("checkbox").check();
    await expect(full.getByRole("checkbox", { name: "In the reply" })).toHaveCount(5);
    await optional.getByRole("checkbox").uncheck();

    // The bar counts every question the reply will hold, Go deeper's included.
    const bar = await page.getByText(/still open, \d+ questions to send/).first().innerText();
    const toSend = Number(/(\d+) questions to send/.exec(bar)![1]);

    await full.getByRole("button", { name: "See the questions" }).click();
    await expect(page.getByText("Full brief · extra check")).toHaveCount(4);
    const reply = page.locator("#reply-text");
    await expect(reply).toHaveValue(/class timings/);
    expect(((await reply.inputValue()).match(/pay/gi) ?? []).length).toBe(1);
    await expect(reply).not.toHaveValue(/GST|rounds of changes|measure/);
    expect((await reply.inputValue()).match(/^\d+\. /gm)?.length).toBe(toSend);
  });

  test("a logo's Full brief has no hosting or legal checks, and finds the client's colours", async ({ page }) => {
    await page.route("**/api/deeper", (route) => route.fulfill({ status: 503, json: { error: "no_ai" } }));
    await review(page, "My sister runs a small bakery and needs a logo. Budget about ₹8,000. Can you also suggest colours?");
    await page.getByRole("button", { name: "Go deeper" }).click();
    const full = page.locator("[data-full-brief]");
    await expect(full).toBeVisible({ timeout: 15_000 });
    expect(await full.locator("[data-check]").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.check))).toEqual(["goal", "audience", "brand-colours", "brand-fonts"]);
    await expect(full.locator('[data-check="brand-colours"]')).toContainText("Found in the message");
    await expect(full.locator('[data-check="brand-fonts"]')).toContainText("Ask the client");
    await expect(full).not.toContainText(/measure/i);
    await expect(full).not.toContainText(/hosting|privacy|GST/i);
  });

  test("after Go deeper the brief keeps assumptions in their own block and says so", async ({ page }) => {
    await page.route("**/api/deeper", (route) => route.fulfill({ status: 503, json: { error: "no_ai" } }));
    await review(page, "Hi, I need a website for my gym by 20 December. Budget Rs.25,000. Need membership booking online.");
    await page.getByRole("button", { name: "Go deeper" }).click();
    await expect(page.locator("[data-full-brief]")).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "Go to Brief", exact: true }).click();
    const assumed = page.locator("[data-brief-assumed]");
    await expect(assumed.getByRole("heading", { name: "Assumed, check with the client" })).toBeVisible();
    await expect(assumed).toContainText("Devices:");
    await expect(assumed).toContainText("Languages: English only.");
    await expect(page.locator("[data-brief-extra]")).not.toContainText(/Assumed|English only/);
    await expect(page.getByText("Built only from confirmed points")).toHaveCount(0);
    await expect(page.getByText("Nothing here was added by guessing.")).toHaveCount(0);
  });

  test("a long email is copied before the mail app opens and is never cut; a short one opens in full", async ({ page }) => {
    await page.route("**/api/deeper", (route) => route.fulfill({ status: 503, json: { error: "no_ai" } }));
    await review(page, "Hi, I need a website for my gym by 20 December. Budget Rs.25,000. Need membership booking online.");
    await page.getByRole("button", { name: "Go deeper" }).click();
    const full = page.locator("[data-full-brief]");
    await expect(full).toBeVisible({ timeout: 15_000 });
    // With the 4 extra questions, the gym's email still fits: it opens whole.
    await full.getByRole("button", { name: "See the questions" }).click();
    await page.getByRole("radio", { name: "Email" }).click();
    const reply = page.locator("#reply-text");
    const link = page.getByRole("link", { name: /Open in mail app/ });
    await expect(link).toBeVisible();
    const body = decodeURIComponent((await link.getAttribute("href"))!.split("&body=")[1]).replace(/\r\n/g, "\n");
    expect(body).toBe((await reply.inputValue()).trim());
    expect(body).not.toMatch(/paste it here/);

    // Every optional question added: too long for a link, so it says to paste first, and copies first.
    await page.getByRole("button", { name: "Go to Review", exact: true }).click();
    // A ticked box is renamed "In the reply", so tick the first optional one until none is left.
    const optional = full.getByRole("checkbox", { name: /Optional/ });
    while ((await optional.count()) > 0) await optional.first().check();
    await full.getByRole("button", { name: "See the questions" }).click();
    // Up to 1,800 characters go in the link (Round 11): past that, it says to paste first.
    await reply.fill(`${(await reply.inputValue()).trim()}\n\n${"P.S. A few more details to share before we start. ".repeat(40).trim()}`);
    await expect(page.locator("[data-mail-too-long]")).toBeVisible();
    await expect(page.getByRole("link", { name: /Open in mail app/ })).toHaveCount(0);
    await page.getByRole("button", { name: /Copy email, then open mail app/ }).click();
    await expect(page.getByRole("status").filter({ hasText: "Email copied. Paste it into the new email" })).toBeVisible();
    // (Windows' clipboard hands text back with CRLF line breaks.)
    expect((await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n")).toBe((await reply.inputValue()).trim());
  });

  test("the removed-question Undo stays through other clicks until dismissed", async ({ page }) => {
    await review(page, "Hi, I need a website for my gym by 20 December. Budget Rs.25,000. Need membership booking online.");
    await page.getByRole("button", { name: "Go to Questions", exact: true }).click();
    await page.getByRole("button", { name: "Remove question 1" }).click();
    const bar = page.getByRole("status").filter({ hasText: "Question removed" });
    await expect(bar).toBeVisible();
    await page.getByRole("radio", { name: "Email" }).click();
    await page.getByRole("button", { name: /Copy email/ }).click();
    await page.locator("#reply-text").click();
    await page.waitForTimeout(9_000);
    await expect(bar).toBeVisible();
    await bar.getByRole("button", { name: "Dismiss" }).click();
    await expect(bar).toHaveCount(0);
  });

  test("with saved drafts, the sample-projects offer never flashes on load", async ({ page }) => {
    await page.goto("/");
    await page.locator("html[data-view]").waitFor({ state: "attached", timeout: 30_000 });
    await page.getByRole("button", { name: "Load sample projects" }).click();
    await expect(page.getByRole("button", { name: /Delete draft/ })).toHaveCount(8, { timeout: 20_000 });
    // Watch every frame of the next load for the offer, from the first byte of HTML.
    await page.addInitScript(() => {
      const w = window as unknown as { sawOffer?: boolean };
      const look = () => {
        if (document.body?.textContent?.includes("Just looking around?")) w.sawOffer = true;
      };
      new MutationObserver(look).observe(document, { childList: true, subtree: true, characterData: true });
    });
    await page.reload();
    await expect(page.getByRole("button", { name: /Delete draft/ })).toHaveCount(8);
    expect(await page.evaluate(() => (window as unknown as { sawOffer?: boolean }).sawOffer ?? false)).toBe(false);
    // With no drafts, the offer still shows once they've been read.
    await page.evaluate(() => new Promise((r) => { const q = indexedDB.deleteDatabase("unvague"); q.onsuccess = q.onerror = q.onblocked = r; }));
    await page.reload();
    await expect(page.getByText("Just looking around?")).toBeVisible();
  });

  test("the Record button is in the first HTML, at 1280 wide, before any script runs", async ({ page, request }) => {
    const html = await (await request.get("/")).text();
    expect(html).toContain('aria-label="Record a voice note"');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.route(/\.js(\?|$)/, (route) => route.abort());
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Record a voice note" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Attach files" })).toBeVisible();
  });

  test("in the dark theme the brief still prints on white paper, with page margins", async ({ page }) => {
    await page.route("**/api/deeper", (route) => route.fulfill({ status: 503, json: { error: "no_ai" } }));
    await review(page, "Hi, I need a website for my gym by 20 December. Budget Rs.25,000. Need membership booking online.");
    await page.getByRole("button", { name: "Go deeper" }).click();
    await expect(page.locator("[data-full-brief]")).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "Go to Brief", exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.classList.contains("dark"))).toBe(true);
    await page.emulateMedia({ media: "print" });
    const look = await page.locator(".print-card").evaluate((card) => {
      const assumed = card.querySelector("[data-brief-assumed]")!;
      return [getComputedStyle(card).backgroundColor, getComputedStyle(card).color, getComputedStyle(document.documentElement).backgroundColor, getComputedStyle(assumed).color];
    });
    expect(look[0]).toBe("rgb(255, 255, 255)");
    expect(look[1]).toBe("rgb(18, 18, 18)");
    expect(look[2]).toBe("rgb(255, 255, 255)");
    expect(look[3]).not.toBe("rgb(241, 241, 236)");
    const pdf = await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  });

  test("the AI reply greets by name, restates the goal, puts blockers first, highlights changes, and a rewrite asks for a new version", async ({ page }) => {
    const bodies: { tone: string; variant: number; avoid: string; goal: string; plan: { blocker: boolean; fallback?: string }[] }[] = [];
    await page.route("**/api/reply", (route) => {
      const b = route.request().postDataJSON();
      bodies.push(b);
      const v = bodies.length;
      route.fulfill({
        json: {
          reply: {
            subject: "",
            goalLine: v === 1 ? "You'd like a website for Kabir Weddings with online booking." : "So the plan is a website for Kabir Weddings where couples can book online.",
            opening: v === 1 ? "A few things first." : "Just a couple of points to settle.",
            questions: b.questions.map((q: string) => (v === 1 ? `Quick one: ${q}` : `${q} (whenever you can)`)),
            defaults: b.plan.map((p: { fallback?: string }) => p.fallback ?? ""),
            answers: b.clientAsks.map(() => "Yes, I'll send a quotation along with the final brief."),
            nextStep: v === 1 ? "Once you reply, I'll send the final brief." : "As soon as I hear back, the final brief comes your way.",
          },
        },
      });
    });
    await review(page, "Hi, I'm Kabir. I run Kabir Weddings, a photography studio. Need a website with couple galleries and online booking. Budget 40,000, needed by 20 January. Can you send a quotation?");
    await page.getByRole("button", { name: "Go to Questions", exact: true }).click();
    await page.getByRole("button", { name: "Write it with AI" }).click();
    await expect(page.getByText("Written by AI, checked by code")).toBeVisible();
    const view = page.locator("[data-reply-changes]");
    await expect(view).toContainText("Hi Kabir!");
    await expect(view).toContainText("You'd like a website for Kabir Weddings");
    await expect(view).toContainText(/Before I can start, I need th(is|ese) answers?:/);
    await expect(view).toContainText("You asked: “Can you send a quotation?”");
    expect(await view.locator("[data-changed]").count()).toBeGreaterThan(4);
    expect(bodies[0].goal).toBe("Website for Kabir Weddings");
    expect(bodies[0].plan.some((p) => p.blocker)).toBe(true);
    // A rewrite sends the last version to move away from, and the text changes.
    const first = await page.locator("#reply-text").inputValue();
    await page.getByRole("button", { name: "Write it again" }).click();
    await expect(view).toContainText("So the plan is");
    expect(bodies[1].variant).toBe(1);
    expect(bodies[1].avoid).toContain("You'd like a website for Kabir Weddings");
    expect(await page.locator("#reply-text").inputValue()).not.toBe(first);
    // Tone: Formal changes the greeting (the AI version is then out of date, so the template shows).
    await page.getByRole("radio", { name: "Formal" }).click();
    await expect(page.locator("#reply-text")).toHaveValue(/^Hello Kabir,|^Dear Kabir,/);
  });
});

test("a request too unclear to plan gets no plan, only what is needed first; a design-only one gets design phases", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Client request").fill("can u make something nice for my business");
  await page.getByRole("button", { name: "Review request" }).click();
  await expect(page.getByText("in the request").first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Go to Plan", exact: true }).click();
  const gate = page.locator("[data-plan-gate]");
  await expect(gate.getByText("Need these first:")).toBeVisible();
  expect(await gate.locator("li").count()).toBeGreaterThan(0);
  await expect(page.getByText(/^Build:/)).toHaveCount(0);

  await page.goto("/");
  await page.getByLabel("Client request").fill("Redesign of our fitness app FitPro, only UI/UX design in Figma, no development. Budget 60000, by 15 February. Screens: login, home, workouts, profile.");
  await page.getByRole("button", { name: "Review request" }).click();
  await expect(page.getByText("in the request").first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Go to Plan", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Work plan" })).toBeVisible();
  await expect(page.getByText("Wireframes").first()).toBeVisible();
  await expect(page.getByText("Design handoff").first()).toBeVisible();
  await expect(page.getByText(/^Build:|Store release/)).toHaveCount(0);
});
