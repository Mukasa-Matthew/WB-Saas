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
    await page.goto("/dashboard/school");

    const row = page.getByRole("row", { name: /Namiro Flavia/ });
    await expect(row.getByText("30 Nov 2026")).toBeVisible();
    await row.getByRole("button", { name: "Change end date" }).click();

    const date = page.getByLabel("New end date for Namiro Flavia");
    await expect(date).toHaveValue("2026-11-30"); // starts from the current date
    await date.fill("2028-11-30");
    await page.getByRole("button", { name: "Save date" }).click();

    await expect(page.getByText("Namiro Flavia's access now ends on 30 Nov 2028.")).toBeVisible();
    await expect(row.getByText("30 Nov 2028")).toBeVisible();
    const call = api.calls(/\/api\/school\/people\/.+\/access-until$/, "PATCH")[0];
    expect(new URL(call.url()).pathname).toBe("/api/school/people/synergyinstitutewifi-29b4941b/access-until");
    expect(call.postDataJSON()).toEqual({ accessUntil: "2028-11-30" });
  });

  test("the school system's reason is shown when a date is refused", async ({ page, api }) => {
    api.on("GET", "/api/school/people", { content: [{ ...STUDENT, category: "STAFF", groupCode: "staff", groupName: "Staff", effectiveStatus: "ACTIVE", accessUntil: "2027-06-01", identifiers: [{ type: "STAFF", raw: "SNAHP/ST/05" }] }], totalElements: 1 });
    api.on("PATCH", /\/api\/school\/people\/.+\/access-until$/, { status: 400, body: { message: "Staff access lasts at most one year. Renew it each year." } });
    await page.goto("/dashboard/school");

    await page.getByRole("row", { name: /Namiro Flavia/ }).getByRole("button", { name: "Change end date" }).click();
    await expect(page.getByText("Staff access lasts at most one year.", { exact: true })).toBeVisible();
    await page.getByLabel("New end date for Namiro Flavia").fill("2030-01-01");
    await page.getByRole("button", { name: "Save date" }).click();
    await expect(page.getByText("Staff access lasts at most one year. Renew it each year.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Save date" })).toBeVisible(); // stays open to try another date
  });
});
