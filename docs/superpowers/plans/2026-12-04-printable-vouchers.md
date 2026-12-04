# Printable Voucher Cards Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a hotspot owner print professional, cut-out voucher cards (24 per A4) from a batch or a selection on the Vouchers page.

**Architecture:** Frontend only. A pure helper (`lib/voucherCards.ts`) turns vouchers into numbered card data; a new page `/dashboard/vouchers/print` renders A4 sheets with print CSS and calls `window.print()`. The Vouchers page gets two entry points: "Print batch" (URL `?batch=REF`) and "Print cards" for ticked vouchers (codes passed via `sessionStorage`). No backend or database changes.

**Tech Stack:** Next.js 16 (app router, client components), React 19, Tailwind 4, Playwright e2e with the `MockApi` fixture (`Frontend/tests/e2e/fixtures.ts`).

**Spec:** `docs/superpowers/specs/2026-12-04-printable-vouchers-design.md`

## Global Constraints

- Only vouchers with `status === "unused"` and `archived === false` are ever printed.
- 24 cards per A4 page, 3 columns × 8 rows, dashed cut lines, readable in black and white.
- Card lines, in order: logo (only if `hasLogo`) + business name (`settings.name`); `<package name> · <price>`; code (large, monospaced); `1. Connect to "<SSID>"`; `2. Enter the code on the page that opens`; `Help: <supportPhone>` (omitted when empty); `<batchReference> · NN/TT` (batch part omitted when null).
- Price: `ugx(price)` from `components/BillingUI`; vouchers with `saleType === "GIVEAWAY"` show `Free`.
- SSID: from `/api/routers` `wifiSsid`. One distinct name → used as is. Several → a picker on the print page (first one preselected). None → step 1 reads `1. Connect to the WiFi`.
- No database changes, no new endpoints, no change to voucher generation or validation.

## Review Focus

- A batch mixing used and unused codes: only unused print, numbering runs over the printed set (01/30…30/30), and the page says how many were skipped. → Task 1 test `skips used vouchers and numbers the printed set`.
- Tenant with no logo and no support phone: no broken image, no empty "Help:" line. → Task 1 test `omits logo and help line when not set`.
- Routers with different Wi-Fi names, or no routers: picker appears / generic wording. → Task 1 tests `lets the owner pick between Wi-Fi names` and `uses generic wording without routers`.
- 25 cards: a second A4 sheet starts. → Task 1 test `starts a new sheet after 24 cards`.
- Print page opened with nothing printable (stale selection, fully used batch): clear empty message, Print button disabled. → Task 1 test `shows an empty state when nothing can be printed`.

---

### Task 1: Card helper and print page

**Files:**
- Create: `Frontend/src/lib/voucherCards.ts`
- Create: `Frontend/src/components/VoucherCard.tsx`
- Create: `Frontend/src/app/dashboard/vouchers/print/page.tsx`
- Test: `Frontend/tests/e2e/voucher-print.spec.ts`

**Interfaces:**
- Produces (`lib/voucherCards.ts`):
  - `export const PRINT_SELECTION_KEY = "wb_print_codes";` — `sessionStorage` key holding a JSON `string[]` of codes.
  - `export const CARDS_PER_SHEET = 24;`
  - `export interface PrintableVoucher { code: string; status: string; archived: boolean; packageId?: number; packageName: string; price: number; saleType: string; batchReference: string | null }`
  - `export interface VoucherCardData { code: string; packageName: string; priceLabel: string; batchReference: string | null; position: string }`
  - `export function buildCards(vouchers: PrintableVoucher[]): { cards: VoucherCardData[]; skipped: number }` — filters printable, keeps input order, `position` = 1-based index and total zero-padded to the total's width (`"07/50"`, `"1/3"`), `skipped` = input count minus printed.
  - `export function sheets<T>(items: T[], size = CARDS_PER_SHEET): T[][]`
- Produces (route): `/dashboard/vouchers/print?batch=<REF>` prints that batch's vouchers; `/dashboard/vouchers/print?selection=1` prints the codes stored under `PRINT_SELECTION_KEY`.

The card follows the approved layout exactly: the package name carries the duration (e.g. "1 Day Unlimited"); no separate duration line.

- [ ] **Step 1: Write the failing tests** in `Frontend/tests/e2e/voucher-print.spec.ts` using `import { test, expect } from "./fixtures";`. Shared mocks in `beforeEach`:
  - `GET /api/settings` → `{ name: "Zone8 WiFi", supportPhone: "0755 000 000", hasLogo: false }`
  - `GET /api/routers` → `[{ id: 9, name: "Main", wifiSsid: "Zone8 WiFi" }]`
  - `GET /api/vouchers` → helper `v(code, overrides)` producing `PrintableVoucher` with `status: "unused"`, `archived: false`, `packageId: 1`, `packageName: "1 Day Unlimited"`, `price: 1000`, `saleType: "INVENTORY"`, `batchReference: "BATCH-AB12"`.

  Tests (each `await page.goto(...)` then asserts on `page.getByTestId("voucher-card")`):
  - `prints a batch as cards` — 3 vouchers in `BATCH-AB12`, 1 in `BATCH-OTHER`; goto `?batch=BATCH-AB12`; expect 3 cards; first card contains `Zone8 WiFi`, `1 Day Unlimited · UGX 1,000`, its code, `Connect to "Zone8 WiFi"`, `Help: 0755 000 000`, `BATCH-AB12 · 1/3`.
  - `skips used vouchers and numbers the printed set` — batch of 4 where 1 is `status: "active"` and 1 is `archived: true`; expect 2 cards with positions `1/2`, `2/2`, and text `2 vouchers skipped because they were used or archived` visible.
  - `omits logo and help line when not set` — settings `{ name: "Zone8 WiFi", supportPhone: "", hasLogo: false }`; expect no `img` inside cards and no text `Help:`.
  - `shows the logo when the tenant has one` — `hasLogo: true`, `GET /api/settings/assets/logo` → `{ status: 200, raw: "<svg xmlns='http://www.w3.org/2000/svg'/>", headers: { "content-type": "image/svg+xml" } }`; expect each card to contain one `img`.
  - `lets the owner pick between Wi-Fi names` — routers `Zone8 WiFi` and `Zone8 Annex`; expect a select labelled `Wi-Fi name on cards`; choose `Zone8 Annex`; first card contains `Connect to "Zone8 Annex"`.
  - `uses generic wording without routers` — routers `[]`; card contains `1. Connect to the WiFi`.
  - `starts a new sheet after 24 cards` — 25 vouchers; expect `page.getByTestId("voucher-sheet")` count 2, positions `01/25` and `25/25` present.
  - `marks giveaway vouchers as free` — one voucher `saleType: "GIVEAWAY"`; card contains `1 Day Unlimited · Free`.
  - `prints ticked vouchers from the selection` — before goto, `page.addInitScript` sets `sessionStorage["wb_print_codes"] = JSON.stringify(["CODE2"])`; goto `?selection=1`; expect exactly 1 card with `CODE2`, batch line `BATCH-AB12 · 1/1`; a voucher with `batchReference: null` shows only `1/1`.
  - `shows an empty state when nothing can be printed` — batch where all are `status: "expired"`; expect text `Nothing to print` and the `Print` button disabled.
  - `print button opens the print dialog` — `page.addInitScript(() => { (window as any).__printed = 0; window.print = () => { (window as any).__printed++; }; })`; click `Print`; expect `__printed` to be 1.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd Frontend && npm run build && npx playwright test tests/e2e/voucher-print.spec.ts --project=desktop`
Expected: FAIL (route `/dashboard/vouchers/print` renders not-found; no `voucher-card`).

- [ ] **Step 3: Implement `lib/voucherCards.ts`** with the interfaces above.

- [ ] **Step 4: Implement `components/VoucherCard.tsx`**: `export function VoucherCard({ card, businessName, logoUrl, ssid, supportPhone }: { card: VoucherCardData; businessName: string; logoUrl: string | null; ssid: string | null; supportPhone: string | null })`, root element `data-testid="voucher-card"`, dashed border, black text on white, code in `font-mono` ~20pt with letter spacing, `break-inside: avoid`. Exact copy from Global Constraints.

- [ ] **Step 5: Implement `app/dashboard/vouchers/print/page.tsx`** (`"use client"`, inner component wrapped in `<Suspense>` because it uses `useSearchParams`):
  - Load `/api/vouchers`, `/api/routers`, `/api/settings` with the existing `api` client; fetch `/api/settings/assets/logo` as blob only when `hasLogo`, turn it into an object URL, revoke on unmount.
  - Pick vouchers: `batch` param → `batchReference === batch`; `selection=1` → codes from `PRINT_SELECTION_KEY` (missing/invalid JSON = empty list), kept in the order stored.
  - Toolbar (`print:hidden`): back link to `/dashboard/vouchers`, title `Print voucher cards`, summary `N cards on M pages`, skipped notice (`<k> vouchers skipped because they were used or archived`, singular `voucher` when 1), SSID select (label `Wi-Fi name on cards`) only when >1 distinct non-empty `wifiSsid`, `Print` button calling `window.print()`, disabled when no cards. Empty state `Nothing to print` with a sentence that these vouchers have been used, archived or no longer exist.
  - Sheets: one `data-testid="voucher-sheet"` per `sheets(cards)` chunk, CSS grid `grid-cols-3`, sized for A4 (`210mm × 297mm` with ~8mm padding; rows `repeat(8, 1fr)`), `break-after: page` except the last. Add a global `@page { size: A4; margin: 0; }` via a `<style>` tag in the page. On screen, show sheets with a light shadow so the owner sees the preview.

- [ ] **Step 6: Run the tests to verify they pass**

Run: `cd Frontend && npm run build && npx playwright test tests/e2e/voucher-print.spec.ts --project=desktop`
Expected: all tests PASS.

- [ ] **Step 7: Check the printed output by eye**: with the app running against the mocks (or a test), save `page.pdf({ format: "A4" })` for the 25-voucher case into the scratchpad and look at it: 2 pages, 24 + 1 cards, cut lines visible, nothing clipped, no dashboard chrome.

- [ ] **Step 8: Commit**

```bash
git add Frontend/src/lib/voucherCards.ts Frontend/src/components/VoucherCard.tsx Frontend/src/app/dashboard/vouchers/print/page.tsx Frontend/tests/e2e/voucher-print.spec.ts docs/superpowers
git commit -m "Vouchers: printable cards page, 24 per A4"
```

### Task 2: Entry points on the Vouchers page

**Files:**
- Modify: `Frontend/src/app/dashboard/vouchers/page.tsx` (package filter row ~line 130-165; selection bar ~line 166-172)
- Test: `Frontend/tests/e2e/voucher-print.spec.ts` (new `describe("Vouchers page")`)

**Interfaces:**
- Consumes: `PRINT_SELECTION_KEY` from `lib/voucherCards.ts`; routes from Task 1.

- [ ] **Step 1: Write the failing tests**:
  - `prints a whole batch from the vouchers page` — vouchers in `BATCH-AB12` (2 unused) and `BATCH-OTHER`; goto `/dashboard/vouchers`; select `BATCH-AB12` in the select labelled `Batch to print`; click link `Print batch (2)`; expect URL `/dashboard/vouchers/print?batch=BATCH-AB12` and 2 cards.
  - `prints ticked vouchers` — tick 2 voucher checkboxes (`Select <code>`); click `Print cards` in the selection bar; expect URL `/dashboard/vouchers/print?selection=1` and those 2 cards.
  - `batch picker only counts printable vouchers` — a batch whose vouchers are all used is not offered in `Batch to print`.

- [ ] **Step 2: Run to verify they fail**

Run: `cd Frontend && npm run build && npx playwright test tests/e2e/voucher-print.spec.ts --project=desktop -g "vouchers page|ticked|batch picker"`
Expected: FAIL (no `Batch to print` select / `Print cards` button).

- [ ] **Step 3: Implement**:
  - Batch picker: a compact select labelled `Batch to print`, options = distinct `batchReference` values that have at least one printable voucher (unused, not archived), each shown as `<REF> (<count>)`, sorted newest batch first by latest `createdAt`. Next to it a `Link` `Print batch (<count>)` with the `Printer` icon (add to `@/components/icons` if missing), href `/dashboard/vouchers/print?batch=${encodeURIComponent(ref)}`; hidden when nothing is picked. Place it in the page header actions next to the existing "Generate" button; hide the whole control when no batch is printable.
  - Selection bar: a `Print cards` ghost button that writes `JSON.stringify(selected)` to `sessionStorage[PRINT_SELECTION_KEY]` and `router.push("/dashboard/vouchers/print?selection=1")`.

- [ ] **Step 4: Run to verify they pass**, then the whole e2e suite to catch regressions

Run: `cd Frontend && npm run build && npx playwright test tests/e2e/voucher-print.spec.ts && npx playwright test && npm run lint`
Expected: all PASS, lint clean.

- [ ] **Step 5: Commit**

```bash
git add Frontend/src/app/dashboard/vouchers/page.tsx Frontend/src/components/icons* Frontend/tests/e2e/voucher-print.spec.ts
git commit -m "Vouchers: print a batch or ticked vouchers as cards"
```

### Task 3: Finish

- [ ] **Step 1:** Run `/verify` (secret scan + tests) and review the full diff against `origin/main`.
- [ ] **Step 2:** Push the branch and open a PR to `main` describing what owners can do, with the PDF screenshot from Task 1 Step 7. Deploying is a separate, approved step (production).
