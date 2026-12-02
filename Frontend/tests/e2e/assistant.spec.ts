import { test, expect } from "./fixtures";

test.describe("Ask AirPairy", () => {
  test("asks a starter question, shows the answer and the questions left", async ({ page, api }) => {
    api.on("GET", "/api/assistant/status", { enabled: true, dailyLimit: 30, remainingToday: 30 });
    api.on("POST", "/api/assistant/chat", { reply: "This week you made UGX 420,000, up 12% on last week.", remainingToday: 29 });
    await page.goto("/dashboard/assistant");

    await expect(page.getByText("30 of 30 questions left today")).toBeVisible();
    await page.getByRole("button", { name: "How much did I make this week compared to last week?" }).click();

    await expect(page.getByText("This week you made UGX 420,000, up 12% on last week.")).toBeVisible();
    await expect(page.getByText("29 of 30 questions left today")).toBeVisible();
    const sent = api.calls("/api/assistant/chat", "POST")[0].postDataJSON();
    expect(sent).toEqual({ messages: [{ role: "user", text: "How much did I make this week compared to last week?" }] });
  });

  test("a follow-up sends the whole conversation in order", async ({ page, api }) => {
    api.on("GET", "/api/assistant/status", { enabled: true, dailyLimit: 30, remainingToday: 30 });
    let n = 0;
    api.on("POST", "/api/assistant/chat", () => ({ reply: ++n === 1 ? "Two routers are offline." : "Gate went offline at 09:40.", remainingToday: 30 - n }));
    await page.goto("/dashboard/assistant");

    const box = page.getByLabel("Your question");
    await box.fill("Are any routers offline?");
    await box.press("Enter");
    await expect(page.getByText("Two routers are offline.")).toBeVisible();
    await box.fill("Since when?");
    await page.getByRole("button", { name: "Ask", exact: true }).click();
    await expect(page.getByText("Gate went offline at 09:40.")).toBeVisible();

    const second = api.calls("/api/assistant/chat", "POST")[1].postDataJSON();
    expect(second.messages.map((m: { role: string }) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(second.messages[2].text).toBe("Since when?");
  });

  test("a failed question shows why and puts it back in the box", async ({ page, api }) => {
    api.on("GET", "/api/assistant/status", { enabled: true, dailyLimit: 30, remainingToday: 1 });
    api.on("POST", "/api/assistant/chat", { status: 429, body: { message: "You have used today's 30 questions. You can ask again tomorrow." } });
    await page.goto("/dashboard/assistant");

    const box = page.getByLabel("Your question");
    await box.fill("Sales today?");
    await box.press("Enter");
    await expect(page.getByRole("alert").filter({ hasText: "You have used today's 30 questions. You can ask again tomorrow." })).toBeVisible();
    await expect(box).toHaveValue("Sales today?");
    await expect(page.locator('[data-role="user"]')).toHaveCount(0);
  });

  test("switched off: no chat box, just a note", async ({ page, api }) => {
    api.on("GET", "/api/assistant/status", { enabled: false, dailyLimit: 30, remainingToday: 30 });
    await page.goto("/dashboard/assistant");
    await expect(page.getByText("Ask AirPairy isn’t switched on yet.")).toBeVisible();
    await expect(page.getByLabel("Your question")).toHaveCount(0);
  });

  test("@phone the chat fits a phone screen", async ({ page, api }) => {
    api.on("GET", "/api/assistant/status", { enabled: true, dailyLimit: 30, remainingToday: 30 });
    await page.goto("/dashboard/assistant");
    await expect(page.getByLabel("Your question")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
