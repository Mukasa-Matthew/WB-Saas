import type { Request } from "@playwright/test";
import { test, expect } from "./fixtures";

const STUDENT = {
  id: "synergyinstitutewifi-29b4941b", fullName: "Namiro Flavia", groupCode: "student", groupName: "Students", category: "STUDENT",
  email: null, effectiveStatus: "EXPIRED", accessUntil: "2026-11-30", identifiers: [{ type: "REG", raw: "SNAHP/2026/017" }],
};

const OVERVIEW = {
  dashboardUrl: "https://schools.example.test",
  settings: { staffRateLimit: null, visitorsEnabled: false, visitorDailyCap: 20, visitorRateLimit: null },
  school: { name: "Synergy Institute", active: true, students: 1, staff: 0, activePeople: 1, visitorPassesToday: 0, pendingStaffExceptions: 0, itAdmins: [] },
};

test.describe("School people: owner changes an end date", () => {
  test.beforeEach(({ api }) => {
    api.on("GET", "/api/school", OVERVIEW);
    api.on("GET", "/api/school/status", { school: true });
  });

  test("corrects a student's end date typed as the wrong year", async ({ page, api }) => {
    let saved: string | null = null;
    api.on("GET", "/api/school/people", () => ({
      content: [saved ? { ...STUDENT, accessUntil: saved, effectiveStatus: "ACTIVE" } : STUDENT], totalElements: 1,
    }));
    api.on("PATCH", /\/api\/school\/people\/.+\/access-until$/, (req: Request) => {
      saved = req.postDataJSON().accessUntil;
      return { person: { ...STUDENT, accessUntil: saved, effectiveStatus: "ACTIVE" } };
    });
    await page.goto("/dashboard/school?tab=people");

    const row = page.getByRole("row", { name: /Namiro Flavia/ });
    await expect(row.getByText("30 Nov 2026", { exact: true })).toBeVisible();
    // Expired: the fix is the one button shown on the row.
    await row.getByRole("button", { name: "Fix graduation date for Namiro Flavia" }).click();

    const date = page.getByRole("dialog").getByLabel("Graduation date");
    await expect(date).toHaveValue("2026-11-30"); // starts from the current date
    await date.fill("2028-11-30");
    await page.getByRole("button", { name: "Save date" }).click();

    await expect(page.getByText("Namiro Flavia's access now ends on 30 Nov 2028.")).toBeVisible();
    await expect(row.getByText("30 Nov 2028", { exact: true })).toBeVisible();
    const call = api.calls(/\/api\/school\/people\/.+\/access-until$/, "PATCH")[0];
    expect(new URL(call.url()).pathname).toBe("/api/school/people/synergyinstitutewifi-29b4941b/access-until");
    expect(call.postDataJSON()).toEqual({ accessUntil: "2028-11-30" });
  });

  test("the school system's reason is shown when a date is refused", async ({ page, api }) => {
    api.on("GET", "/api/school/people", { content: [{ ...STUDENT, category: "STAFF", groupCode: "staff", groupName: "Staff", effectiveStatus: "ACTIVE", accessUntil: "2027-06-01", identifiers: [{ type: "STAFF", raw: "SNAHP/ST/05" }] }], totalElements: 1 });
    api.on("PATCH", /\/api\/school\/people\/.+\/access-until$/, { status: 400, body: { message: "Staff access lasts at most one year. Renew it each year." } });
    await page.goto("/dashboard/school?tab=people");

    await page.getByRole("button", { name: "Actions for Namiro Flavia" }).click();
    await page.getByRole("button", { name: "Change end date" }).click();
    await expect(page.getByText("Staff access lasts at most one year.", { exact: true })).toBeVisible();
    await page.getByRole("dialog").getByLabel("New end date").fill("2030-01-01");
    await page.getByRole("button", { name: "Save date" }).click();
    await expect(page.getByText("Staff access lasts at most one year. Renew it each year.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Save date" })).toBeVisible(); // stays open to try another date
  });
});

test.describe("School people: owner fixes sign-in when IT is away", () => {
  test.beforeEach(({ api }) => {
    api.on("GET", "/api/school", OVERVIEW);
    api.on("GET", "/api/school/status", { school: true });
  });

  test("corrects a student's registration number", async ({ page, api }) => {
    let saved: string | null = null;
    api.on("GET", "/api/school/people", () => ({
      content: [{ ...STUDENT, effectiveStatus: "ACTIVE", identifiers: [{ type: "REG", raw: saved ?? "SNAHP/2026/017" }] }], totalElements: 1,
    }));
    api.on("PATCH", /\/api\/school\/people\/.+\/registration-number$/, (req: Request) => {
      saved = req.postDataJSON().registrationNumber;
      return { person: { ...STUDENT, identifiers: [{ type: "REG", raw: saved }] } };
    });
    await page.goto("/dashboard/school?tab=people");

    const row = page.getByRole("row", { name: /Namiro Flavia/ });
    await page.getByRole("button", { name: "Actions for Namiro Flavia" }).click();
    await page.getByRole("button", { name: "Change number" }).click();
    await expect(page.getByRole("button", { name: "Reset PIN" })).toHaveCount(0); // the menu closed behind the dialog
    const input = page.getByRole("dialog").getByLabel("Correct registration number");
    await expect(input).toHaveValue("SNAHP/2026/017");
    await expect(page.getByRole("button", { name: "Save number" })).toBeDisabled(); // unchanged
    await input.fill(" SNAHP/2026/071 ");
    await page.getByRole("button", { name: "Save number" }).click();

    await expect(page.getByText("Namiro Flavia now signs in with SNAHP/2026/071.", { exact: false })).toBeVisible();
    await expect(row).toContainText("SNAHP/2026/071");
    const call = api.calls(/\/api\/school\/people\/.+\/registration-number$/, "PATCH")[0];
    expect(new URL(call.url()).pathname).toBe("/api/school/people/synergyinstitutewifi-29b4941b/registration-number");
    expect(call.postDataJSON()).toEqual({ registrationNumber: "SNAHP/2026/071" });
  });

  test("a refused number shows the school system's reason and stays open", async ({ page, api }) => {
    api.on("GET", "/api/school/people", { content: [{ ...STUDENT, effectiveStatus: "ACTIVE" }], totalElements: 1 });
    api.on("PATCH", /\/api\/school\/people\/.+\/registration-number$/, { status: 409, body: { message: "This identifier belongs to Amina Nakato." } });
    await page.goto("/dashboard/school?tab=people");

    await page.getByRole("button", { name: "Actions for Namiro Flavia" }).click();
    await page.getByRole("button", { name: "Change number" }).click();
    await page.getByRole("dialog").getByLabel("Correct registration number").fill("SNAHP/2026/001");
    await page.getByRole("button", { name: "Save number" }).click();
    await expect(page.getByText("This identifier belongs to Amina Nakato.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Save number" })).toBeVisible();
  });

  test("resets a PIN only after confirming, and shows the one-time PIN", async ({ page, api }) => {
    api.on("GET", "/api/school/people", { content: [{ ...STUDENT, effectiveStatus: "ACTIVE" }], totalElements: 1 });
    api.on("POST", /\/api\/school\/people\/.+\/reset-pin$/, { person: STUDENT, pin: "4826" });
    await page.goto("/dashboard/school?tab=people");

    await page.getByRole("button", { name: "Actions for Namiro Flavia" }).click();
    await page.getByRole("button", { name: "Reset PIN" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("Give Namiro Flavia a new PIN?");
    expect(api.calls(/\/reset-pin$/, "POST")).toHaveLength(0);
    await dialog.getByRole("button", { name: "Reset PIN" }).click();

    await expect(page.getByRole("dialog", { name: "New PIN for Namiro Flavia" })).toBeVisible();
    await expect(page.getByText("4826", { exact: true })).toBeVisible();
    expect(new URL(api.calls(/\/reset-pin$/, "POST")[0].url()).pathname).toBe("/api/school/people/synergyinstitutewifi-29b4941b/reset-pin");
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByText("4826", { exact: true })).toHaveCount(0);
  });

  test("unlocks a locked person and disconnects after confirming", async ({ page, api }) => {
    let locked = true;
    api.on("GET", "/api/school/people", () => ({ content: [{ ...STUDENT, effectiveStatus: locked ? "LOCKED" : "ACTIVE" }], totalElements: 1 }));
    api.on("POST", /\/api\/school\/people\/.+\/unlock$/, () => { locked = false; return { status: 204, raw: "" }; });
    api.on("POST", /\/api\/school\/people\/.+\/disconnect$/, { disconnectJobId: "5f0c1d4e-1a2b-4c3d-8e9f-001122334455" });
    await page.goto("/dashboard/school?tab=people");

    const row = page.getByRole("row", { name: /Namiro Flavia/ });
    await row.getByRole("button", { name: "Unlock" }).click();
    await expect(page.getByText("Namiro Flavia is unlocked and can sign in again.")).toBeVisible();
    await expect(row.getByRole("button", { name: "Unlock" })).toHaveCount(0);

    await page.getByRole("button", { name: "Actions for Namiro Flavia" }).click();
    await page.getByRole("button", { name: "Disconnect" }).click();
    expect(api.calls(/\/disconnect$/, "POST")).toHaveLength(0);
    await page.getByRole("alertdialog").getByRole("button", { name: "Disconnect" }).click();
    await expect(page.getByText("Namiro Flavia is being disconnected.")).toBeVisible();
    expect(new URL(api.calls(/\/disconnect$/, "POST")[0].url()).pathname).toBe("/api/school/people/synergyinstitutewifi-29b4941b/disconnect");
  });
});

test.describe("@phone school people", () => {
  test("@phone a person's row fits, and their actions are one tap away", async ({ page, api }) => {
    api.on("GET", "/api/school", OVERVIEW);
    api.on("GET", "/api/school/status", { school: true });
    api.on("GET", "/api/school/people", { content: [STUDENT], totalElements: 1 });
    await page.goto("/dashboard/school?tab=people");
    const row = page.getByRole("row", { name: /Namiro Flavia/ });
    await row.scrollIntoViewIfNeeded();
    await expect(row).toContainText("SNAHP/2026/017"); // ID shown under the name on phones
    await expect(row.getByRole("button", { name: "Fix graduation date for Namiro Flavia" })).toBeInViewport({ ratio: 1 });
    const menu = row.getByRole("button", { name: "Actions for Namiro Flavia" });
    await expect(menu).toBeInViewport({ ratio: 1 });
    await menu.click();
    await expect(page.getByRole("button", { name: "Reset PIN" })).toBeInViewport({ ratio: 1 });
  });
});
