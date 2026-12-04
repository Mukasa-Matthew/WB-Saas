"use client";
import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import api from "@/lib/api";
import { ErrorNotice, button, buttonGhost, field, label, message } from "@/components/BillingUI";
import { Printer } from "@/components/icons";
import { VoucherCard } from "@/components/VoucherCard";
import { buildCards, readPrintSelection, sheets, type PrintableVoucher } from "@/lib/voucherCards";

interface Settings { name?: string | null; supportPhone?: string | null; hasLogo?: boolean }
interface Router { id: number; name: string; wifiSsid?: string | null }

/* A4 sheet of 3 × 8 cards with dashed cut lines; on screen it is a preview with a shadow. */
const SHEET_CSS = `
@page { size: A4; margin: 0; }
.vc-sheet { width: 210mm; height: 296mm; overflow: hidden; padding: 8mm; box-sizing: border-box; background: #fff; color: #000;
  display: grid; grid-template-columns: repeat(3, 1fr); grid-template-rows: repeat(8, 1fr); margin: 0 auto 16px;
  box-shadow: 0 1px 6px rgba(15, 23, 42, .18); }
.vc-card { border: 1px dashed #666; margin: -0.5px; padding: 2mm 3mm; display: flex; flex-direction: column;
  justify-content: space-between; overflow: hidden; break-inside: avoid; font-family: Arial, Helvetica, sans-serif; }
.vc-brand { display: flex; align-items: center; gap: 1.5mm; min-width: 0; }
.vc-logo { height: 5mm; width: auto; max-width: 14mm; object-fit: contain; }
.vc-name { font-size: 8.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: .02em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.vc-plan { font-size: 7pt; display: flex; gap: 1mm; min-width: 0; white-space: nowrap; }
.vc-plan-name { overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.vc-price { flex-shrink: 0; font-weight: 700; }
.vc-code { font-family: "Courier New", ui-monospace, monospace; font-size: 15pt; font-weight: 700; letter-spacing: .12em; text-align: center; }
.vc-steps { list-style: none; margin: 0; padding: 0; font-size: 6.5pt; line-height: 1.25; }
.vc-help { font-size: 6.5pt; font-weight: 700; }
.vc-batch { font-size: 5.5pt; color: #444; text-align: right; }
@media print {
  .vc-sheet { margin: 0; box-shadow: none; break-after: page; }
  .vc-sheet:last-child { break-after: auto; }
}`;

export default function PrintVouchersRoute() {
  // useSearchParams needs a Suspense boundary so the page can still be prerendered.
  return <Suspense><PrintVouchersPage /></Suspense>;
}

function PrintVouchersPage() {
  const params = useSearchParams();
  const batch = params.get("batch");
  const fromSelection = params.get("selection") === "1";
  const [vouchers, setVouchers] = useState<PrintableVoucher[] | null>(null);
  const [settings, setSettings] = useState<Settings>({});
  const [ssids, setSsids] = useState<string[]>([]);
  const [ssid, setSsid] = useState<string | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    (async () => {
      try {
        const [v, s, r] = await Promise.all([
          api.get<PrintableVoucher[]>("/api/vouchers"),
          api.get<Settings>("/api/settings"),
          api.get<Router[]>("/api/routers"),
        ]);
        if (cancelled) return;
        const names = [...new Set((r.data ?? []).map((x) => x.wifiSsid?.trim()).filter((x): x is string => !!x))];
        setVouchers(v.data ?? []); setSettings(s.data ?? {}); setSsids(names); setSsid(names[0] ?? null);
        if (s.data?.hasLogo) {
          try {
            const logo = await api.get<Blob>("/api/settings/assets/logo", { responseType: "blob" });
            if (!cancelled) { objectUrl = URL.createObjectURL(logo.data); setLogoUrl(objectUrl); }
          } catch { /* cards still print without the logo */ }
        }
      } catch (err) { if (!cancelled) setError(message(err)); }
    })();
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, []);

  const { cards, skipped } = useMemo(() => {
    if (!vouchers) return { cards: [], skipped: 0 };
    let picked: PrintableVoucher[] = [];
    if (batch) picked = vouchers.filter((v) => v.batchReference === batch);
    else if (fromSelection) {
      const byCode = new Map(vouchers.map((v) => [v.code, v]));
      picked = readPrintSelection().map((code) => byCode.get(code)).filter((v): v is PrintableVoucher => !!v);
    }
    return buildCards(picked);
  }, [vouchers, batch, fromSelection]);

  const pages = sheets(cards);
  const loading = vouchers === null && !error;

  return <div>
    <style>{SHEET_CSS}</style>
    <div className="mb-5 flex flex-col gap-4 print:hidden sm:flex-row sm:items-end sm:justify-between">
      <div>
        <Link href="/dashboard/vouchers" className="text-xs font-semibold text-[var(--fg-muted)] hover:underline">← Vouchers</Link>
        <h1 className="mt-1 text-xl font-semibold text-[var(--fg)]">Print voucher cards</h1>
        <p className="mt-1 text-sm text-[var(--fg-muted)]">
          {loading ? "Loading vouchers…" : cards.length ? `${cards.length} card${cards.length === 1 ? "" : "s"} on ${pages.length} page${pages.length === 1 ? "" : "s"}${batch ? ` · ${batch}` : ""}` : ""}
        </p>
        {skipped > 0 && <p className="mt-1 text-sm text-amber-700">{skipped} voucher{skipped === 1 ? "" : "s"} skipped because {skipped === 1 ? "it was" : "they were"} used, sold or archived.</p>}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        {ssids.length > 1 && <div>
          <label htmlFor="vc-ssid" className={label}>Wi-Fi name on cards</label>
          <select id="vc-ssid" value={ssid ?? ""} onChange={(e) => setSsid(e.target.value)} className={`${field} sm:w-56`}>
            {ssids.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </div>}
        <Link href="/dashboard/vouchers" className={buttonGhost}>Back</Link>
        <button type="button" disabled={!cards.length} onClick={() => window.print()} className={button}><Printer size={15} aria-hidden="true" /> Print</button>
      </div>
    </div>

    {error && <ErrorNotice text={error} />}
    {!loading && !error && !cards.length && <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center print:hidden">
      <p className="font-semibold text-[var(--fg)]">Nothing to print</p>
      <p className="mt-1 text-sm text-[var(--fg-muted)]">These vouchers have been used, sold, archived or no longer exist. Generate a new batch to print fresh cards.</p>
    </div>}

    <div className="overflow-x-auto print:overflow-visible">
      {pages.map((page, i) => <div key={i} data-testid="voucher-sheet" className="vc-sheet">
        {page.map((card) => <VoucherCard key={card.code} card={card} businessName={settings.name || "WiFi Hotspot"} logoUrl={logoUrl} ssid={ssid} supportPhone={settings.supportPhone?.trim() || null} />)}
      </div>)}
    </div>
  </div>;
}
