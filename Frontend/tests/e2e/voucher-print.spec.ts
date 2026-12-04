import { test, expect, ACTIVE_SUBSCRIPTION, type MockApi } from "./fixtures";

type V = { code: string; status: string; archived: boolean; packageId: number; packageName: string; price: number; saleType: string; batchReference: string | null; customerId: number | null; createdAt: string };

const v = (code: string, overrides: Partial<V> = {}): V => ({
  code, status: "unused", archived: false, packageId: 1, packageName: "1 Day Unlimited", price: 1000,
  saleType: "INVENTORY", batchReference: "BATCH-AB12", customerId: null, createdAt: "2026-12-04T09:00:00Z", ...overrides,
});

const SETTINGS = { name: "Zone8 WiFi", supportPhone: "0755 000 000", hasLogo: false };
const ROUTERS = [{ id: 9, name: "Main", wifiSsid: "Zone8 WiFi" }];

function mock(api: MockApi, vouchers: V[], extra: { settings?: object; routers?: object[] } = {}) {
  api.on("GET", "/api/settings", extra.settings ?? SETTINGS);
  api.on("GET", "/api/routers", extra.routers ?? ROUTERS);
  api.on("GET", "/api/vouchers", vouchers);
}

const cards = (page: import("@playwright/test").Page) => page.getByTestId("voucher-card");

test.describe("Print voucher cards", () => {
  test("prints a batch as cards", async ({ page, api }) => {
    mock(api, [v("CODE1"), v("CODE2"), v("CODE3"), v("OTHER1", { batchReference: "BATCH-OTHER" })]);
    await page.goto("/dashboard/vouchers/print?batch=BATCH-AB12");
    await expect(cards(page)).toHaveCount(3);
    const first = cards(page).first();
    await expect(first).toContainText("Zone8 WiFi");
    await expect(first).toContainText("1 Day Unlimited · UGX 1,000");
    await expect(first).toContainText("CODE1");
    await expect(first).toContainText('Connect to "Zone8 WiFi"');
    await expect(first).toContainText("Enter the code on the page that opens");
    await expect(first).toContainText("Help: 0755 000 000");
    await expect(first).toContainText("BATCH-AB12 · 1/3");
  });

  test("skips used vouchers and numbers the printed set", async ({ page, api }) => {
    mock(api, [v("CODE1"), v("CODE2", { status: "active" }), v("CODE3", { archived: true }), v("CODE4")]);
    await page.goto("/dashboard/vouchers/print?batch=BATCH-AB12");
    await expect(cards(page)).toHaveCount(2);
    await expect(cards(page).nth(0)).toContainText("BATCH-AB12 · 1/2");
    await expect(cards(page).nth(1)).toContainText("CODE4");
    await expect(cards(page).nth(1)).toContainText("BATCH-AB12 · 2/2");
    await expect(page.getByText("2 vouchers skipped because they were used, sold or archived")).toBeVisible();
  });

  test("never prints codes that were already sold or given out", async ({ page, api }) => {
    mock(api, [
      v("FRESH1"), v("WALKIN1", { saleType: "WALK_IN" }), v("ONLINE1", { saleType: "ONLINE" }),
      v("STAFF1", { saleType: "SCHOOL_STAFF" }), v("ASSIGNED1", { customerId: 7 }), v("GIFT1", { saleType: "GIVEAWAY" }),
    ]);
    await page.goto("/dashboard/vouchers/print?batch=BATCH-AB12");
    await expect(cards(page)).toHaveCount(2);
    await expect(cards(page).nth(0)).toContainText("FRESH1");
    await expect(cards(page).nth(1)).toContainText("GIFT1");
    await expect(page.getByText("4 vouchers skipped because they were used, sold or archived")).toBeVisible();
  });

  test("ticked vouchers that were sold are skipped too", async ({ page, api }) => {
    mock(api, [v("FRESH1"), v("WALKIN1", { saleType: "WALK_IN" }), v("ONLINE1", { saleType: "ONLINE" })]);
    await page.addInitScript(() => sessionStorage.setItem("wb_print_codes", JSON.stringify(["FRESH1", "WALKIN1", "ONLINE1"])));
    await page.goto("/dashboard/vouchers/print?selection=1");
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page).first()).toContainText("FRESH1");
    await expect(page.getByText("2 vouchers skipped because they were used, sold or archived")).toBeVisible();
  });

  test("a long package name never hides the price", async ({ page, api }) => {
    mock(api, [v("CODE1", { packageName: "Weekly Unlimited Night Bundle For Students (7 Days)", price: 10000 })]);
    await page.goto("/dashboard/vouchers/print?batch=BATCH-AB12");
    const card = cards(page).first();
    const price = card.getByTestId("voucher-price");
    await expect(price).toHaveText("UGX 10,000");
    const [c, p] = [await card.boundingBox(), await price.boundingBox()];
    expect(p!.x + p!.width).toBeLessThanOrEqual(c!.x + c!.width);
    expect(await price.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  });

  test("prints only the sheets, one A4 page per 24 cards, even with the subscription banner", async ({ page, api }) => {
    api.on("GET", "/api/subscription", { ...ACTIVE_SUBSCRIPTION, isExpired: true, status: "EXPIRED", displayStatus: "Expired" });
    mock(api, Array.from({ length: 25 }, (_, i) => v(`CODE${String(i + 1).padStart(2, "0")}`)));
    await page.goto("/dashboard/vouchers/print?batch=BATCH-AB12");
    await expect(cards(page)).toHaveCount(25);
    await page.emulateMedia({ media: "print" });
    await expect(page.getByRole("button", { name: "Print", exact: true })).toBeHidden();
    await expect(page.getByRole("alert").filter({ hasText: "suspended" })).toBeHidden();
    const pdf = await page.pdf({ format: "A4", preferCSSPageSize: true });
    const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
    expect(pages).toBe(2);
  });

  test("omits logo and help line when not set", async ({ page, api }) => {
    mock(api, [v("CODE1")], { settings: { name: "Zone8 WiFi", supportPhone: "", hasLogo: false } });
    await page.goto("/dashboard/vouchers/print?batch=BATCH-AB12");
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page).locator("img")).toHaveCount(0);
    await expect(cards(page).first()).not.toContainText("Help:");
  });

  test("shows the logo when the tenant has one", async ({ page, api }) => {
    mock(api, [v("CODE1"), v("CODE2")], { settings: { ...SETTINGS, hasLogo: true } });
    api.on("GET", "/api/settings/assets/logo", { status: 200, raw: "<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10'/>", headers: { "content-type": "image/svg+xml" } });
    await page.goto("/dashboard/vouchers/print?batch=BATCH-AB12");
    await expect(cards(page).first().locator("img")).toHaveCount(1);
    await expect(cards(page).nth(1).locator("img")).toHaveCount(1);
  });

  test("lets the owner pick between Wi-Fi names", async ({ page, api }) => {
    mock(api, [v("CODE1")], { routers: [{ id: 9, name: "Main", wifiSsid: "Zone8 WiFi" }, { id: 10, name: "Annex", wifiSsid: "Zone8 Annex" }] });
    await page.goto("/dashboard/vouchers/print?batch=BATCH-AB12");
    await expect(cards(page).first()).toContainText('Connect to "Zone8 WiFi"');
    await page.getByLabel("Wi-Fi name on cards").selectOption("Zone8 Annex");
    await expect(cards(page).first()).toContainText('Connect to "Zone8 Annex"');
  });

  test("uses generic wording without routers", async ({ page, api }) => {
    mock(api, [v("CODE1")], { routers: [] });
    await page.goto("/dashboard/vouchers/print?batch=BATCH-AB12");
    await expect(cards(page).first()).toContainText("1. Connect to the WiFi");
    await expect(page.getByLabel("Wi-Fi name on cards")).toHaveCount(0);
  });

  test("starts a new sheet after 24 cards", async ({ page, api }) => {
    mock(api, Array.from({ length: 25 }, (_, i) => v(`CODE${String(i + 1).padStart(2, "0")}`)));
    await page.goto("/dashboard/vouchers/print?batch=BATCH-AB12");
    await expect(page.getByTestId("voucher-sheet")).toHaveCount(2);
    await expect(page.getByTestId("voucher-sheet").nth(0).getByTestId("voucher-card")).toHaveCount(24);
    await expect(cards(page).first()).toContainText("BATCH-AB12 · 01/25");
    await expect(cards(page).last()).toContainText("BATCH-AB12 · 25/25");
    await expect(page.getByText("25 cards on 2 pages")).toBeVisible();
  });

  test("marks giveaway vouchers as free", async ({ page, api }) => {
    mock(api, [v("CODE1", { saleType: "GIVEAWAY" })]);
    await page.goto("/dashboard/vouchers/print?batch=BATCH-AB12");
    await expect(cards(page).first()).toContainText("1 Day Unlimited · Free");
  });

  test("prints ticked vouchers from the selection", async ({ page, api }) => {
    mock(api, [v("CODE1"), v("CODE2"), v("LOOSE1", { batchReference: null })]);
    await page.addInitScript(() => sessionStorage.setItem("wb_print_codes", JSON.stringify(["CODE2", "LOOSE1"])));
    await page.goto("/dashboard/vouchers/print?selection=1");
    await expect(cards(page)).toHaveCount(2);
    await expect(cards(page).nth(0)).toContainText("CODE2");
    await expect(cards(page).nth(0)).toContainText("BATCH-AB12 · 1/2");
    await expect(cards(page).nth(1)).toContainText("LOOSE1");
    await expect(cards(page).nth(1)).not.toContainText("BATCH");
    await expect(cards(page).nth(1)).toContainText("2/2");
  });

  test("shows an empty state when nothing can be printed", async ({ page, api }) => {
    mock(api, [v("CODE1", { status: "expired" }), v("CODE2", { status: "revoked" })]);
    await page.goto("/dashboard/vouchers/print?batch=BATCH-AB12");
    await expect(page.getByText("Nothing to print")).toBeVisible();
    await expect(page.getByRole("button", { name: "Print", exact: true })).toBeDisabled();
    await expect(cards(page)).toHaveCount(0);
  });

  test("print button opens the print dialog", async ({ page, api }) => {
    mock(api, [v("CODE1")]);
    await page.addInitScript(() => { (window as unknown as { __printed: number }).__printed = 0; window.print = () => { (window as unknown as { __printed: number }).__printed++; }; });
    await page.goto("/dashboard/vouchers/print?batch=BATCH-AB12");
    await expect(cards(page)).toHaveCount(1);
    await page.getByRole("button", { name: "Print", exact: true }).click();
    expect(await page.evaluate(() => (window as unknown as { __printed: number }).__printed)).toBe(1);
  });
});

test.describe("Vouchers page: print entry points", () => {
  const LIST = [
    v("CODE1"), v("CODE2"),
    v("OTHER1", { batchReference: "BATCH-OTHER", createdAt: "2026-12-01T09:00:00Z" }),
    v("USED1", { batchReference: "BATCH-USED", status: "expired" }),
  ];

  test("prints a whole batch from the vouchers page", async ({ page, api }) => {
    mock(api, LIST);
    await page.goto("/dashboard/vouchers");
    await page.getByLabel("Batch to print").selectOption("BATCH-AB12");
    await page.getByRole("link", { name: "Print batch (2)" }).click();
    await expect(page).toHaveURL(/\/dashboard\/vouchers\/print\?batch=BATCH-AB12$/);
    await expect(cards(page)).toHaveCount(2);
  });

  test("prints ticked vouchers", async ({ page, api }) => {
    mock(api, LIST);
    await page.goto("/dashboard/vouchers");
    await page.getByLabel("Select CODE2").check();
    await page.getByLabel("Select OTHER1").check();
    await page.getByRole("button", { name: "Print cards" }).click();
    await expect(page).toHaveURL(/\/dashboard\/vouchers\/print\?selection=1$/);
    await expect(cards(page)).toHaveCount(2);
    await expect(cards(page).nth(0)).toContainText("CODE2");
    await expect(cards(page).nth(1)).toContainText("OTHER1");
  });

  test("batch picker only offers batches with printable vouchers", async ({ page, api }) => {
    mock(api, LIST);
    await page.goto("/dashboard/vouchers");
    const picker = page.getByLabel("Batch to print");
    await expect(picker.locator("option", { hasText: "BATCH-AB12 (2)" })).toHaveCount(1);
    await expect(picker.locator("option", { hasText: "BATCH-OTHER (1)" })).toHaveCount(1);
    await expect(picker.locator("option", { hasText: "BATCH-USED" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Print batch/ })).toHaveCount(0);
  });
});
