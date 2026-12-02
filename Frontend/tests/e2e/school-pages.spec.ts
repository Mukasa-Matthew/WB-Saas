import type { Request } from "@playwright/test";
import { test, expect } from "./fixtures";

const OVERVIEW = {
  dashboardUrl: "https://schools.example.test",
  settings: { staffRateLimit: null, visitorsEnabled: true, visitorDailyCap: 20, visitorRateLimit: "2M/2M", visitorDataCapMb: 500 },
  school: { name: "Synergy Institute", active: true, students: 880, staff: 12, activePeople: 870, visitorPassesToday: 3, pendingStaffExceptions: 0, pendingRegistrations: 2, registrationPrefixes: ["SNAHP"], itAdmins: [] },
};
const REG = (id: string, name: string) => ({
  id, fullName: name, registrationNumber: `SNAHP/2026/${id}`, email: `${id}@student.test`, phone: "0772123456", courseEnds: "2028-11",
  accessUntil: "2028-11-30", source: "PORTAL", status: "PENDING", submittedAt: "2026-12-02T15:00:00Z", decidedAt: null, decidedBy: null, personId: null,
});

test.describe("School page tabs", () => {
  test.beforeEach(({ api }) => {
    api.on("GET", "/api/school", OVERVIEW).on("GET", "/api/school/status", { school: true });
    api.on("GET", "/api/school/people", { content: [], totalElements: 0 });
  });

  test("opens on Overview with what needs attention, and each tab is linkable", async ({ page }) => {
    await page.goto("/dashboard/school");
    await expect(page.getByRole("tab", { name: /Overview/ })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText("2 student registrations waiting for approval")).toBeVisible();
    await expect(page.getByRole("link", { name: "Review registrations" })).toHaveAttribute("href", "/dashboard/school/registrations");
    // The long settings form is not on the overview any more.
    await expect(page.getByRole("button", { name: "Save & apply controls" })).toHaveCount(0);

    await page.getByRole("tab", { name: "Settings" }).click();
    await expect(page).toHaveURL(/\?tab=settings$/);
    await expect(page.getByRole("navigation", { name: "Settings sections" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Save & apply controls" })).toBeVisible();

    await page.goto("/dashboard/school?tab=people");
    await expect(page.getByRole("tab", { name: "People" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText("No people registered yet")).toBeVisible();
  });

  test("an unknown tab falls back to Overview", async ({ page }) => {
    await page.goto("/dashboard/school?tab=nonsense");
    await expect(page.getByRole("tab", { name: /Overview/ })).toHaveAttribute("aria-selected", "true");
  });
});

test.describe("School registrations", () => {
  test.beforeEach(({ api }) => {
    api.on("GET", "/api/school", OVERVIEW).on("GET", "/api/school/status", { school: true });
  });

  test("approve is one click; reject asks for a reason in a dialog", async ({ page, api }) => {
    let waiting = [REG("011", "Nansubuga Mary"), REG("012", "Okot Peter")];
    api.on("GET", /\/api\/school\/registrations\?/, () => ({ content: waiting, totalElements: waiting.length, totalPages: 1, page: 0 }));
    api.on("POST", "/api/school/registrations/decision", (req: Request) => {
      const body = req.postDataJSON();
      waiting = waiting.filter((r) => !body.ids.includes(r.id));
      return body.approve ? { approved: 1, rejected: 0, failed: [], unsent: [] } : { approved: 0, rejected: 1, failed: [], unsent: [] };
    });
    await page.goto("/dashboard/school/registrations");

    await page.getByRole("button", { name: "Approve Nansubuga Mary" }).click();
    await expect(page.getByText("Nansubuga Mary approved — their PIN is on its way by email.")).toBeVisible();
    expect(api.calls("/api/school/registrations/decision", "POST")[0].postDataJSON()).toEqual({ ids: ["011"], approve: true });

    await page.getByRole("button", { name: "Reject Okot Peter" }).click();
    const dialog = page.getByRole("dialog", { name: "Reject Okot Peter?" });
    await expect(dialog.getByRole("button", { name: "Reject" })).toBeDisabled();
    await dialog.getByLabel("Reason").fill("Not a student here");
    await dialog.getByRole("button", { name: "Reject" }).click();
    await expect(page.getByText("Okot Peter rejected.")).toBeVisible();
    expect(api.calls("/api/school/registrations/decision", "POST")[1].postDataJSON()).toEqual({ ids: ["012"], approve: false, reason: "Not a student here" });
  });

  test("prefixes are edited in a dialog that stays open if saving fails", async ({ page, api }) => {
    api.on("GET", /\/api\/school\/registrations\?/, { content: [], totalElements: 0, totalPages: 0, page: 0 });
    let fail = true;
    api.on("PUT", "/api/school/settings", () => (fail ? { status: 400, body: { message: "Prefixes must be letters." } } : {}));
    await page.goto("/dashboard/school/registrations");

    await expect(page.getByText("SNAHP", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Registration number prefixes" });
    await dialog.getByLabel("Prefixes, separated by commas").fill("SNAHP, DOT");
    await dialog.getByRole("button", { name: "Save prefixes" }).click();
    await expect(page.getByText("Prefixes must be letters.")).toBeVisible();
    await expect(dialog).toBeVisible();

    fail = false;
    await dialog.getByRole("button", { name: "Save prefixes" }).click();
    await expect(page.getByText("Registration number prefixes saved.")).toBeVisible();
    await expect(dialog).toHaveCount(0);
    expect(api.calls("/api/school/settings", "PUT").at(-1)!.postDataJSON()).toEqual({ registrationPrefixes: ["SNAHP", "DOT"] });
  });
});

test.describe("@phone school pages", () => {
  test("@phone tabs scroll sideways and a registration's actions fit", async ({ page, api }) => {
    api.on("GET", "/api/school", OVERVIEW).on("GET", "/api/school/status", { school: true });
    api.on("GET", /\/api\/school\/registrations\?/, { content: [REG("011", "Nansubuga Mary")], totalElements: 1, totalPages: 1, page: 0 });
    await page.goto("/dashboard/school");
    await expect(page.getByRole("tab", { name: /Overview/ })).toBeInViewport({ ratio: 1 });
    await page.getByRole("tab", { name: "Settings" }).scrollIntoViewIfNeeded();
    await page.getByRole("tab", { name: "Settings" }).click();
    await expect(page).toHaveURL(/\?tab=settings$/);

    await page.goto("/dashboard/school/registrations");
    const row = page.getByRole("row", { name: /Nansubuga Mary/ });
    await row.scrollIntoViewIfNeeded();
    await expect(row).toContainText("SNAHP/2026/011");
    await expect(row.getByRole("button", { name: "Approve Nansubuga Mary" })).toBeInViewport({ ratio: 1 });
    await expect(row.getByRole("button", { name: "More for Nansubuga Mary" })).toBeInViewport({ ratio: 1 });
  });
});
