import { test, expect, type MockApi } from "./fixtures";
import type { Page } from "@playwright/test";

const ON = { enabled: true, dailyLimit: 30, remainingToday: 30 };
const launcher = (page: Page) => page.getByRole("button", { name: "Ask Pairy" });
const panel = (page: Page) => page.getByRole("dialog", { name: "Pairy" });

async function openPairy(page: Page) {
  await launcher(page).click();
  await expect(panel(page)).toBeVisible();
  return panel(page);
}

function statusOn(api: MockApi, status: object = ON) {
  api.on("GET", "/api/assistant/status", status);
}

test.describe("Ask Pairy", () => {
  test("Pairy waves in the corner of every dashboard page", async ({ page, api }) => {
    statusOn(api);
    await page.goto("/dashboard");
    await expect(launcher(page)).toBeVisible();
    await expect(page.getByRole("link", { name: /Ask AirPairy/ })).toHaveCount(0);
    await page.goto("/dashboard/vouchers");
    await expect(launcher(page)).toBeVisible();
  });

  test("greets once a day, about the business", async ({ page, api }) => {
    statusOn(api);
    await page.goto("/dashboard");
    await expect(page.getByText("Hi, I'm Pairy 👋")).toBeVisible();
    await expect(page.getByText("Ask me about your business.")).toBeVisible();
    await page.getByRole("button", { name: "Dismiss greeting" }).click();
    await expect(page.getByText("Hi, I'm Pairy 👋")).toHaveCount(0);
    await page.reload();
    await expect(launcher(page)).toBeVisible();
    await expect(page.getByText("Hi, I'm Pairy 👋")).toHaveCount(0);
  });

  test("greets again on a new day", async ({ page, api }) => {
    statusOn(api);
    await page.addInitScript(() => localStorage.setItem("pairy-greeted:1", "2000-01-01"));
    await page.goto("/dashboard");
    await expect(page.getByText("Hi, I'm Pairy 👋")).toBeVisible();
  });

  test("asks a starter question, shows the answer and the questions left", async ({ page, api }) => {
    statusOn(api);
    api.on("POST", "/api/assistant/chat", { reply: "This week you made UGX 420,000, up 12% on last week.", remainingToday: 29 });
    await page.goto("/dashboard");
    const p = await openPairy(page);
    await expect(p.getByText("30 of 30 questions left today")).toBeVisible();
    await p.getByRole("button", { name: "How much did I make this week compared to last week?" }).click();
    await expect(p.getByText("This week you made UGX 420,000, up 12% on last week.")).toBeVisible();
    await expect(p.getByText("29 of 30 questions left today")).toBeVisible();
    const sent = api.calls("/api/assistant/chat", "POST")[0].postDataJSON();
    expect(sent).toEqual({ messages: [{ role: "user", text: "How much did I make this week compared to last week?" }] });
  });

  test("a follow-up sends the whole conversation in order", async ({ page, api }) => {
    statusOn(api);
    let n = 0;
    api.on("POST", "/api/assistant/chat", () => ({ reply: ++n === 1 ? "Two routers are offline." : "Gate went offline at 09:40.", remainingToday: 30 - n }));
    await page.goto("/dashboard");
    const p = await openPairy(page);
    const box = p.getByLabel("Your question");
    await box.fill("Are any routers offline?");
    await box.press("Enter");
    await expect(p.getByText("Two routers are offline.")).toBeVisible();
    await box.fill("Since when?");
    await p.getByRole("button", { name: "Ask", exact: true }).click();
    await expect(p.getByText("Gate went offline at 09:40.")).toBeVisible();
    const second = api.calls("/api/assistant/chat", "POST")[1].postDataJSON();
    expect(second.messages.map((m: { role: string }) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(second.messages[2].text).toBe("Since when?");
  });

  test("a failed question shows why and puts it back in the box", async ({ page, api }) => {
    statusOn(api, { enabled: true, dailyLimit: 30, remainingToday: 1 });
    api.on("POST", "/api/assistant/chat", { status: 429, body: { message: "You have used today's 30 questions. You can ask again tomorrow." } });
    await page.goto("/dashboard");
    const p = await openPairy(page);
    const box = p.getByLabel("Your question");
    await box.fill("Sales today?");
    await box.press("Enter");
    await expect(p.getByRole("alert").filter({ hasText: "You have used today's 30 questions. You can ask again tomorrow." })).toBeVisible();
    await expect(box).toHaveValue("Sales today?");
    await expect(p.locator('[data-role="user"]')).toHaveCount(0);
  });

  test("the chat follows the owner across pages", async ({ page, api }) => {
    statusOn(api);
    api.on("POST", "/api/assistant/chat", { reply: "Your wallet holds UGX 88,000.", remainingToday: 29 });
    await page.goto("/dashboard");
    let p = await openPairy(page);
    await p.getByLabel("Your question").fill("Wallet balance?");
    await p.getByLabel("Your question").press("Enter");
    await expect(p.getByText("Your wallet holds UGX 88,000.")).toBeVisible();
    await page.goto("/dashboard/vouchers");
    p = await openPairy(page);
    await expect(p.getByText("Wallet balance?")).toBeVisible();
    await expect(p.getByText("Your wallet holds UGX 88,000.")).toBeVisible();
  });

  test("a different business starts its own chat", async ({ page, api }) => {
    statusOn(api);
    await page.addInitScript(() => sessionStorage.setItem("ask-airpairy:999", JSON.stringify([{ role: "user", text: "Other business secret" }])));
    await page.goto("/dashboard");
    const p = await openPairy(page);
    await expect(p.getByText("Other business secret")).toHaveCount(0);
  });

  test("Esc closes the panel and focus returns to Pairy", async ({ page, api }) => {
    statusOn(api);
    await page.goto("/dashboard");
    await openPairy(page);
    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
    await expect(launcher(page)).toBeFocused();
  });

  test("the old Ask AirPairy link opens Pairy", async ({ page, api }) => {
    statusOn(api);
    await page.goto("/dashboard/assistant");
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(panel(page)).toBeVisible();
  });

  test("switched off: no Pairy at all", async ({ page, api }) => {
    statusOn(api, { enabled: false, dailyLimit: 30, remainingToday: 30 });
    await page.goto("/dashboard");
    await expect.poll(() => api.calls("/api/assistant/status").length).toBeGreaterThan(0);
    await page.waitForTimeout(300);
    await expect(launcher(page)).toHaveCount(0);
  });

  test("hidden on the print page", async ({ page, api }) => {
    statusOn(api);
    await page.goto("/dashboard/vouchers/print?selection=1");
    await expect(page.getByText("Nothing to print")).toBeVisible();
    await expect(launcher(page)).toHaveCount(0);
  });

  test("hidden when printing", async ({ page, api }) => {
    statusOn(api);
    await page.goto("/dashboard");
    await expect(launcher(page)).toBeVisible();
    await page.emulateMedia({ media: "print" });
    await expect(launcher(page)).toBeHidden();
  });

  test("Pairy really waves when motion is allowed", async ({ page, api }) => {
    statusOn(api);
    await page.goto("/dashboard");
    await expect(launcher(page)).toBeVisible();
    const anim = await page.locator("[data-pairy-arm]").first().evaluate((el) => getComputedStyle(el).animationName);
    expect(anim).toBe("pairy-wave");
  });

  test("stays still for people who turn off motion", async ({ page, api }) => {
    statusOn(api);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/dashboard");
    await expect(launcher(page)).toBeVisible();
    const anim = await page.locator("[data-pairy-arm]").first().evaluate((el) => getComputedStyle(el).animationName);
    expect(anim).toBe("none");
  });

  test("@phone the chat is a floating card that fits the phone", async ({ page, api }) => {
    statusOn(api);
    await page.goto("/dashboard");
    const p = await openPairy(page);
    const box = (await p.boundingBox())!;
    const vp = page.viewportSize()!;
    expect(box.x).toBeGreaterThanOrEqual(8);
    expect(box.x + box.width).toBeLessThanOrEqual(vp.width - 8);
    expect(box.y).toBeGreaterThan(8);
    expect(box.height).toBeLessThan(vp.height - 60);
    await expect(p.getByLabel("Your question")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("closing Pairy while it answers keeps the answer and the chat in order", async ({ page, api }) => {
    statusOn(api);
    let n = 0;
    api.on("POST", "/api/assistant/chat", async () => {
      n += 1;
      if (n === 1) await new Promise((r) => setTimeout(r, 900));
      return { reply: n === 1 ? "You made UGX 50,000 today." : "Yesterday was UGX 40,000.", remainingToday: 30 - n };
    });
    await page.goto("/dashboard");
    let p = await openPairy(page);
    await p.getByLabel("Your question").fill("Sales today?");
    await p.getByLabel("Your question").press("Enter");
    await page.getByRole("button", { name: "Close Pairy" }).click();
    await expect(panel(page)).toHaveCount(0);
    await page.waitForTimeout(1200);
    p = await openPairy(page);
    await expect(p.getByText("You made UGX 50,000 today.")).toBeVisible();
    await p.getByLabel("Your question").fill("And yesterday?");
    await p.getByLabel("Your question").press("Enter");
    await expect(p.getByText("Yesterday was UGX 40,000.")).toBeVisible();
    const second = api.calls("/api/assistant/chat", "POST")[1].postDataJSON();
    expect(second.messages.map((m: { role: string }) => m.role)).toEqual(["user", "assistant", "user"]);
  });

  test("questions left stay right after closing and reopening", async ({ page, api }) => {
    statusOn(api);
    api.on("POST", "/api/assistant/chat", { reply: "Done.", remainingToday: 29 });
    await page.goto("/dashboard");
    let p = await openPairy(page);
    await p.getByLabel("Your question").fill("Hi");
    await p.getByLabel("Your question").press("Enter");
    await expect(p.getByText("29 of 30 questions left today")).toBeVisible();
    await page.keyboard.press("Escape");
    p = await openPairy(page);
    await expect(p.getByText("29 of 30 questions left today")).toBeVisible();
  });

  test("Pairy leaves room for buttons at the bottom of the page", async ({ page, api }) => {
    statusOn(api);
    await page.goto("/dashboard");
    await expect(launcher(page)).toBeVisible();
    const pad = await page.locator("main").first().evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom));
    expect(pad).toBeGreaterThanOrEqual(110);
    const before = (await launcher(page).boundingBox())!.y;
    await page.evaluate(() => { const bar = document.createElement("div"); bar.setAttribute("data-sticky-actions", ""); document.body.appendChild(bar); });
    await expect.poll(async () => (await launcher(page).boundingBox())!.y).toBeLessThan(before - 50);
  });

  test("a narrow laptop window still gets the small card, not full screen", async ({ page, api }) => {
    statusOn(api);
    await page.setViewportSize({ width: 560, height: 820 });
    await page.goto("/dashboard");
    const p = await openPairy(page);
    const box = (await p.boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(400);
    expect(box.height).toBeLessThan(820);
    await expect(p).toHaveAttribute("aria-modal", "false");
  });

  test("the panel follows the app's dark theme", async ({ page, api }) => {
    statusOn(api);
    await page.addInitScript((key) => localStorage.setItem(key, "dark"), "wb_theme");
    await page.goto("/dashboard");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    const p = await openPairy(page);
    const bg = await p.evaluate((el) => getComputedStyle(el).backgroundColor);
    const surface = await page.evaluate(() => {
      const probe = document.createElement("div");
      probe.style.background = "var(--surface)";
      document.body.appendChild(probe);
      const c = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return c;
    });
    expect(bg).toBe(surface);
    expect(bg).not.toBe("rgb(255, 255, 255)");
  });

  test("the chat animates open from Pairy and animates away when closed", async ({ page, api }) => {
    statusOn(api);
    await page.goto("/dashboard");
    const p = await openPairy(page);
    await expect(p).toHaveAttribute("data-state", "open");
    expect(await p.evaluate((el) => getComputedStyle(el).animationName)).not.toBe("none");
    await page.getByRole("button", { name: "Close Pairy" }).click();
    await expect(page.locator('[role="dialog"][data-state="closing"]')).toHaveCount(1);
    await expect(panel(page)).toHaveCount(0);
  });

  test("no open or close animation for people who turn off motion", async ({ page, api }) => {
    statusOn(api);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/dashboard");
    const p = await openPairy(page);
    expect(await p.evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
    await page.getByRole("button", { name: "Close Pairy" }).click();
    await expect(panel(page)).toHaveCount(0);
  });
});
