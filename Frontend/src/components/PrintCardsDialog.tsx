"use client";
import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import api from "@/lib/api";
import { Dialog } from "@/components/ui/Dialog";
import { BusyLabel } from "@/components/LoadingUI";
import { button, buttonGhost, field, label, message } from "@/components/BillingUI";
import { Printer } from "@/components/icons";
import { CARDS_PER_SHEET, isUnprintedStock, startPrint, type PrintableVoucher } from "@/lib/voucherCards";

const PAGE_CHOICES = [1, 2, 4];

/**
 * "I'm printing Daily cards": pick a plan and how many. The server takes that many
 * never-printed codes of the plan and marks them printed, so no code ends up on two cards.
 */
export function PrintCardsDialog({ vouchers, onClose }: { vouchers: PrintableVoucher[]; onClose: () => void }) {
  const nav = useRouter();
  const plans = useMemo(() => {
    const byId = new Map<number, { id: number; name: string; ready: number }>();
    for (const v of vouchers) {
      if (v.packageId == null) continue;
      const entry = byId.get(v.packageId) ?? { id: v.packageId, name: v.packageName, ready: 0 };
      if (isUnprintedStock(v)) entry.ready += 1;
      byId.set(v.packageId, entry);
    }
    return [...byId.values()].sort((a, b) => b.ready - a.ready || a.name.localeCompare(b.name));
  }, [vouchers]);
  const firstReady = plans.find((p) => p.ready > 0);
  const [planId, setPlanId] = useState<number | null>(firstReady?.id ?? null);
  const plan = plans.find((p) => p.id === planId) ?? null;
  const [count, setCount] = useState(String(Math.min(CARDS_PER_SHEET, firstReady?.ready ?? 0)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const qty = Number(count);
  const valid = !!plan && Number.isInteger(qty) && qty >= 1 && qty <= plan.ready;
  const pages = Math.ceil((valid ? qty : 0) / CARDS_PER_SHEET);

  const pickPlan = (id: number) => {
    const next = plans.find((p) => p.id === id);
    setPlanId(id); setError("");
    setCount(String(Math.min(CARDS_PER_SHEET, next?.ready ?? 0)));
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!valid || busy || !plan) return;
    setBusy(true); setError("");
    try {
      const { data } = await api.post<PrintableVoucher[]>("/api/vouchers/print", { packageId: plan.id, count: qty });
      startPrint(data.map((v) => v.code), nav.push);
    } catch (err) { setError(message(err)); setBusy(false); }
  };

  return <Dialog title="Print voucher cards" description="Choose a plan and how many cards. Each code is printed once, so two shops never get the same card." onClose={() => { if (!busy) onClose(); }}>
    <form onSubmit={submit} className="space-y-4">
      {plans.length === 0
        ? <p className="text-sm text-[var(--fg-muted)]">You have no vouchers yet. Generate a batch first.</p>
        : <>
          <div>
            <label htmlFor="pc-plan" className={label}>Plan</label>
            <select id="pc-plan" value={planId ?? ""} onChange={(e) => pickPlan(Number(e.target.value))} className={field}>
              {plans.map((p) => <option key={p.id} value={p.id} disabled={p.ready === 0}>
                {p.ready > 0 ? `${p.name} · ${p.ready.toLocaleString()} ready to print` : `${p.name} · none left to print`}
              </option>)}
            </select>
          </div>
          <div>
            <label htmlFor="pc-count" className={label}>How many cards</label>
            <input id="pc-count" type="number" inputMode="numeric" min={1} max={plan?.ready ?? 1} value={count}
              onChange={(e) => setCount(e.target.value)} className={field} />
            <div className="mt-2 flex flex-wrap gap-2">
              {PAGE_CHOICES.map((n) => {
                const cards = n * CARDS_PER_SHEET;
                return <button key={n} type="button" disabled={!plan || cards > plan.ready} onClick={() => setCount(String(cards))}
                  className="rounded-lg border border-[var(--border-strong)] px-2.5 py-1 text-xs font-semibold text-[var(--fg-body)] hover:bg-[var(--subtle)] disabled:cursor-not-allowed disabled:opacity-40">
                  {n} page{n === 1 ? "" : "s"} ({cards})
                </button>;
              })}
            </div>
            <p className="mt-2 text-xs text-[var(--fg-muted)]" aria-live="polite">
              {valid ? `${qty} card${qty === 1 ? "" : "s"} on ${pages} page${pages === 1 ? "" : "s"}` : plan ? `Enter a number from 1 to ${plan.ready.toLocaleString()}.` : ""}
            </p>
          </div>
          <p className="rounded-lg bg-[var(--subtle)] px-3 py-2 text-xs text-[var(--fg-muted)]">
            Printed cards move to the <b>Printed</b> tab. Need the same cards again, say after a paper jam? Tick them there and choose <b>Print selected</b>.
          </p>
        </>}
      {error && <p role="alert" className="text-sm font-medium text-red-600">{error}</p>}
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button type="button" disabled={busy} onClick={onClose} className={buttonGhost}>Cancel</button>
        <button disabled={!valid || busy} className={button}>
          <BusyLabel busy={busy} label="Preparing…"><Printer size={15} aria-hidden="true" /> Print {valid ? `${qty} card${qty === 1 ? "" : "s"}` : "cards"}</BusyLabel>
        </button>
      </div>
    </form>
  </Dialog>;
}
