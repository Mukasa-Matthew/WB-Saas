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

test.describe("Owner adds people, edits details and handles visitor passes", () => {
  test.beforeEach(({ api }) => {
    api.on("GET", "/api/school", OVERVIEW).on("GET", "/api/school/status", { school: true });
  });

  test("adds a student and shows their first PIN once", async ({ page, api }) => {
    api.on("GET", "/api/school/people", { content: [], totalElements: 0 });
    api.on("POST", "/api/school/people", { status: 201, body: { pin: "5173", person: { id: "p9" } } });
    await page.goto("/dashboard/school?tab=people");

    await page.getByRole("button", { name: "Add person" }).click();
    const dialog = page.getByRole("dialog", { name: "Add a person" });
    await dialog.getByLabel("Full name").fill("Nakato Aisha");
    await dialog.getByLabel("Registration number").fill("SNAHP/2026/044");
    await expect(dialog.getByRole("button", { name: "Add person" })).toBeDisabled(); // students need a graduation date
    await dialog.getByLabel("Graduation date").fill("2029-11-30");
    await dialog.getByRole("button", { name: "Add person" }).click();

    await expect(page.getByRole("dialog", { name: "Nakato Aisha is added" })).toBeVisible();
    await expect(page.getByText("5173", { exact: true })).toBeVisible();
    expect(api.calls("/api/school/people", "POST")[0].postDataJSON()).toEqual({
      fullName: "Nakato Aisha", groupCode: "student", number: "SNAHP/2026/044", accessUntil: "2029-11-30",
    });
  });

  test("adding staff asks for a staff ID and no graduation date", async ({ page, api }) => {
    api.on("GET", "/api/school/people", { content: [], totalElements: 0 });
    api.on("POST", "/api/school/people", { status: 201, body: { pin: "8264", person: { id: "s1" } } });
    await page.goto("/dashboard/school?tab=people");
    await page.getByRole("button", { name: "Add person" }).click();
    const dialog = page.getByRole("dialog", { name: "Add a person" });
    await dialog.getByLabel("Full name").fill("Mr Okello");
    await dialog.getByRole("radio", { name: "Staff" }).click();
    expect(api.calls("/api/school/people", "POST")).toHaveLength(0); // choosing a group must not submit the form
    await expect(dialog.getByLabel("Graduation date")).toHaveCount(0);
    await dialog.getByLabel("Staff ID number").fill("SNAHP/SF/02");
    await dialog.getByRole("button", { name: "Add person" }).click();
    await expect(page.getByText("8264", { exact: true })).toBeVisible();
    expect(api.calls("/api/school/people", "POST")[0].postDataJSON()).toEqual({ fullName: "Mr Okello", groupCode: "staff", number: "SNAHP/SF/02" });
  });

  test("edits a person's name and phone", async ({ page, api }) => {
    const person = { id: "p1", fullName: "Nakato Aisha", groupCode: "student", groupName: "Students", category: "STUDENT", email: null, phone: "0772000134",
      effectiveStatus: "ACTIVE", accessUntil: "2029-11-30", identifiers: [{ type: "REG", raw: "SNAHP/2026/044" }] };
    api.on("GET", "/api/school/people", { content: [person], totalElements: 1 });
    api.on("PATCH", "/api/school/people/p1/details", { person: { ...person, fullName: "Nakato Aisha B." } });
    await page.goto("/dashboard/school?tab=people");
    await page.getByRole("button", { name: "Actions for Nakato Aisha" }).click();
    await page.getByRole("button", { name: "Edit name & phone" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel("Phone (optional)")).toHaveValue("0772000134");
    await dialog.getByLabel("Full name").fill("Nakato Aisha B.");
    await dialog.getByLabel("Phone (optional)").fill("");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Nakato Aisha B.'s details are saved.")).toBeVisible();
    expect(api.calls("/api/school/people/p1/details", "PATCH")[0].postDataJSON()).toEqual({ fullName: "Nakato Aisha B.", phone: "" });
  });

  test("issues a visitor pass, shows the code once, and cancels a pass", async ({ page, api }) => {
    const pass = { id: "v1", fullName: "Guest One", phone: "0700", reason: "Meeting", issuedBy: "Owner Name", issuedAt: "2026-12-02T09:00:00Z",
      expiresAt: "2099-12-02T18:00:00Z", status: "UNUSED", deviceMac: null };
    api.on("GET", /\/api\/school\/visitor-passes/, { content: [pass], totalElements: 1 });
    api.on("POST", "/api/school/visitor-passes", { status: 201, body: { code: "K7Q2-M9XA", pass: { ...pass, id: "v2", fullName: "Guest Speaker" } } });
    api.on("POST", "/api/school/visitor-passes/v1/revoke", { ...pass, status: "REVOKED" });
    await page.goto("/dashboard/school?tab=visitors");

    await page.getByRole("button", { name: "Issue pass" }).click();
    const form = page.getByRole("dialog", { name: "Issue a visitor pass" });
    await form.getByLabel("Visitor's name").fill("Guest Speaker");
    await form.getByLabel("Phone").fill("0700136136");
    await form.getByLabel("Reason for visit").fill("Career day");
    await form.getByLabel("Valid for").fill("49");
    await expect(form.getByRole("button", { name: "Issue pass" })).toBeDisabled(); // over 48 hours
    await form.getByRole("radio", { name: "Days" }).click(); // must not submit the half-filled form
    expect(api.calls("/api/school/visitor-passes", "POST")).toHaveLength(0);
    await form.getByRole("radio", { name: "Hours" }).click();
    await form.getByLabel("Valid for").fill("6");
    await form.getByRole("button", { name: "Issue pass" }).click();
    await expect(page.getByRole("dialog", { name: "Pass for Guest Speaker" })).toBeVisible();
    await expect(page.getByText("K7Q2-M9XA", { exact: true })).toBeVisible();
    expect(api.calls("/api/school/visitor-passes", "POST")[0].postDataJSON()).toEqual({
      fullName: "Guest Speaker", phone: "0700136136", reason: "Career day", durationUnit: "HOURS", duration: 6,
    });
    await page.getByRole("button", { name: "Done" }).click();

    await page.getByRole("button", { name: "Actions for Guest One's pass" }).click();
    await page.getByRole("button", { name: "Cancel pass" }).click();
    expect(api.calls("/api/school/visitor-passes/v1/revoke", "POST")).toHaveLength(0);
    await page.getByRole("alertdialog").getByRole("button", { name: "Cancel pass" }).click();
    await expect(page.getByText("Guest One's pass is cancelled.")).toBeVisible();
    expect(api.calls("/api/school/visitor-passes/v1/revoke", "POST")).toHaveLength(1);
  });
});
