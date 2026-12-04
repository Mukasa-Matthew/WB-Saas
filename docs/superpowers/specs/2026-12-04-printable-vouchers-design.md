# Printable voucher cards — design

Date: 2026-12-04 · Status: approved by Matthew

## Why

Hotspot owners want to sell vouchers by hand to customers who have no mobile
money, mostly through shops. They need professional cards they can print, cut
and hand over. Today AirPairy can generate voucher batches (up to 1,000, with a
batch reference) and export a CSV, but cannot produce a printable sheet.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A** | **Print only (chosen)**: printable cards from any batch; shops tracked on paper | Small; no accountability per shop inside AirPairy |
| B | Print + per-shop tracking (batch assigned to a shop; used vs. unused report) | Medium; answers "how much does this shop owe?" |
| C | Shop accounts with logins, commission and balances | Large; a full agent system |

Matthew chose A to keep it small. B can be built on top later.

## Goals

- Owner picks a batch (or ticks vouchers) on **Vouchers** and taps **Print cards**.
- A print page lays out cards on A4; owner prints or saves as PDF (browser print dialog).
- Only vouchers still **in stock** are printed: status `unused`, not archived, sale type `INVENTORY` or
  `GIVEAWAY`, and not assigned to a customer. (A sold voucher stays `unused` until first login, so
  status alone would let paid codes print again — found in final review.)

## Card (approved layout)

```
┌──────────────────────────────┐
│ [logo]  ZONE8 WIFI           │
│ 1 Day Unlimited · UGX 1,000  │
│                              │
│        K7QM4XPA              │
│                              │
│ 1. Connect to "Zone8 WiFi"   │
│ 2. Enter the code on the     │
│    page that opens           │
│ Help: 0755 000 000           │
│ BATCH-AB12 · 07/50           │
└──────────────────────────────┘
```

- Business name, logo, support phone: tenant settings (logo only if the tenant has one).
- Package name and price: the voucher's package (the package name carries the duration, e.g.
  "1 Day Unlimited"; no separate duration line). Giveaway batches show "Free" instead of a price.
- Wi-Fi name: the tenant's router `wifiSsid`. One router → used automatically; several with
  different names → the owner chooses on the print page.
- Last line: batch reference and position in the printed set ("07/50") so the owner can record
  on paper which cards went to which shop.
- 24 cards per A4 page (3 × 8), dashed cut lines, readable in black and white.
  Code in a large monospaced font.

## Non-goals

- Shop tracking or accounts (options B/C).
- QR codes, thermal/receipt printers.
- Any change to platform fees. Cash sales from printed cards earn no transaction fee;
  that is a separate business decision.

## Constraints

- Frontend-only where possible (Vouchers page + new print page), reusing existing
  vouchers, packages, routers and settings APIs. If the vouchers list is paged so a whole batch
  can't be fetched, add one small read-only, tenant-scoped endpoint.
- No database changes. No change to how vouchers are generated or validated.

## Left to the builder

- Exact route and component structure, print CSS approach, font choice.
- How the owner chooses between a batch and ticked vouchers on the Vouchers page.
