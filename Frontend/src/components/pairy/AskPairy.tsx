"use client";

import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import api from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { message, useApi } from "@/components/BillingUI";
import { PaperPlaneRight } from "@/components/icons";
import { PairyFace, PairyFull, pairyStyles } from "./PairyArt";

/** One chat bubble. The browser keeps the conversation; the server keeps nothing. */
export interface Turn { role: "user" | "assistant"; text: string }
interface Status { enabled: boolean; dailyLimit: number; remainingToday: number }
interface Answer { reply: string; remainingToday: number }

// Kept in step with AssistantService on the backend.
const MAX_TURNS = 20;
const MAX_QUESTION = 2000;
const GREETING_MS = 8000;

const STARTERS = [
  "How much did I make this week compared to last week?",
  "Which package sells the most this month?",
  "How much can I withdraw right now?",
  "Are any of my routers offline?",
];

/** Same key the old Ask AirPairy page used, so chats in progress carry over. Keyed by business. */
const chatKey = (tenantId: number) => `ask-airpairy:${tenantId}`;
const greetKey = (tenantId: number) => `pairy-greeted:${tenantId}`;
const subscribeNothing = () => () => {};
const PHONE = "(max-width: 479px)";
const subscribePhone = (cb: () => void) => {
  const mq = window.matchMedia(PHONE);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};
const kampalaToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kampala" }).format(new Date());

function loadTurns(key: string): Turn[] {
  try {
    const raw = sessionStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((t) => (t?.role === "user" || t?.role === "assistant") && typeof t.text === "string") : [];
  } catch {
    return [];
  }
}

/**
 * Pairy: a waving robot in the corner of every dashboard page. Tapping it opens a compact chat about the
 * owner's business (read-only figures, same assistant API and daily limit as before). Greets once a day.
 */
export function AskPairy() {
  const { user } = useAuth();
  const pathname = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const { data: status } = useApi<Status>("/api/assistant/status");
  const [open, setOpen] = useState(false);
  const [greeting, setGreeting] = useState(false);
  const [greetingPaused, setGreetingPaused] = useState(false);
  const isPhone = useSyncExternalStore(subscribePhone, () => window.matchMedia(PHONE).matches, () => false);
  // False on the server and during hydration, true in the browser: the portal needs document.body.
  const mounted = useSyncExternalStore(subscribeNothing, () => true, () => false);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const tenantId = user?.tenantId;
  const onPrintPage = pathname.startsWith("/dashboard/vouchers/print");
  const hidden = !status?.enabled || !tenantId || onPrintPage;
  // Leaving for a page without Pairy closes it, so it never pops back open on return.
  if (open && (onPrintPage || status?.enabled === false)) setOpen(false);
  const panelRef = useRef<HTMLElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  // The old /dashboard/assistant link lands here with ?pairy=open: open once, then tidy the URL.
  const wantsOpen = params.get("pairy") === "open";
  const [openedFromLink, setOpenedFromLink] = useState(false);
  if (wantsOpen && !openedFromLink) { setOpenedFromLink(true); setOpen(true); }
  if (!wantsOpen && openedFromLink) setOpenedFromLink(false);
  useEffect(() => {
    if (!wantsOpen) return;
    const next = new URLSearchParams(params.toString());
    next.delete("pairy");
    router.replace(next.size ? `${pathname}?${next}` : pathname);
  }, [wantsOpen, params, pathname, router]);

  // Once a day per business on this device, never over an open panel; fades on its own.
  useEffect(() => {
    if (hidden || open || !tenantId) return;
    let stored: string | null = null;
    try { stored = localStorage.getItem(greetKey(tenantId)); } catch { /* storage blocked: greet anyway */ }
    if (stored === kampalaToday()) return;
    const show = setTimeout(() => {
      setGreeting(true);
      try { localStorage.setItem(greetKey(tenantId), kampalaToday()); } catch { /* ignore */ }
    }, 1200);
    return () => clearTimeout(show);
  }, [hidden, open, tenantId]);
  useEffect(() => {
    if (!greeting || greetingPaused) return;
    const hide = setTimeout(() => setGreeting(false), GREETING_MS);
    return () => clearTimeout(hide);
  }, [greeting, greetingPaused]);

  // While Pairy is on the page, the page keeps room at the bottom so Pairy never covers its buttons.
  const visible = !hidden && !!status && mounted;
  useEffect(() => {
    if (!visible) return;
    const main = document.querySelector<HTMLElement>("main.main-scroll");
    if (!main) return;
    const before = main.style.paddingBottom;
    main.style.paddingBottom = isPhone ? "104px" : "128px";
    return () => { main.style.paddingBottom = before; };
  }, [visible, isPhone, pathname]);

  // Pages with a sticky save bar mark it data-sticky-actions: Pairy and its greeting step up above it.
  const [raised, setRaised] = useState(false);
  useEffect(() => {
    if (!visible) return;
    const check = () => setRaised(!!document.querySelector("[data-sticky-actions]"));
    check();
    const watcher = new MutationObserver(check);
    watcher.observe(document.body, { childList: true, subtree: true });
    return () => watcher.disconnect();
  }, [visible]);

  // On phones the chat is a full-screen sheet: lock the page behind it and keep focus inside.
  useEffect(() => {
    if (!open || !isPhone) return;
    const others = [...document.body.children].filter((el) => el !== rootRef.current && el.tagName !== "SCRIPT") as HTMLElement[];
    const wasInert = others.map((el) => el.inert);
    others.forEach((el) => { el.inert = true; });
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      others.forEach((el, i) => { el.inert = wasInert[i]; });
      document.body.style.overflow = overflow;
    };
  }, [open, isPhone]);

  const close = useCallback(() => {
    setOpen(false);
    requestAnimationFrame(() => launcherRef.current?.focus());
  }, []);
  useEffect(() => {
    if (!open) return;
    // Only Pairy's own Esc: a page dialog or search field keeps its Esc.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const t = e.target as Node | null;
      const inPairy = !t || t === document.body || panelRef.current?.contains(t) || launcherRef.current?.contains(t);
      if (inPairy) close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, close]);

  if (!visible || !tenantId || !status) return null;

  // Rendered on <body>: the dashboard's animated content area would otherwise pin "fixed" to itself.
  return createPortal(
    <div ref={rootRef} data-pairy-root="" className="print:hidden">
      {greeting && !open && (
        <div role="status" onMouseEnter={() => setGreetingPaused(true)} onMouseLeave={() => setGreetingPaused(false)}
          onFocus={() => setGreetingPaused(true)} onBlur={() => setGreetingPaused(false)}
          style={raised ? { bottom: 118 } : undefined}
          className={`${pairyStyles.pop} fixed bottom-9 right-[104px] z-40 w-52 rounded-2xl rounded-br-md bg-[var(--surface)] px-3.5 py-2.5 text-[12.5px] text-[var(--fg)] shadow-[0_12px_30px_rgba(2,6,23,.35)] ring-1 ring-[var(--border)] max-sm:right-[78px] max-sm:bottom-7`}>
          <button type="button" onClick={() => setGreeting(false)} aria-label="Dismiss greeting"
            className="absolute right-0.5 top-0.5 flex h-7 w-7 items-center justify-center rounded-lg text-sm text-[var(--fg-muted)] hover:bg-[var(--fill)] hover:text-[var(--fg)]">×</button>
          <button type="button" onClick={() => { setGreeting(false); setOpen(true); }} className="block pr-5 text-left">
            <span className="block text-[13px] font-semibold">Hi, I&apos;m Pairy 👋</span>
            <span className="block text-[var(--fg-muted)]">Ask me about your business.</span>
          </button>
        </div>
      )}

      <button ref={launcherRef} type="button" aria-label="Ask Pairy" aria-expanded={open}
        onClick={() => { setGreeting(false); setOpen((v) => !v); }}
        style={raised ? { bottom: 88 } : undefined}
        className={`fixed bottom-2 right-3 z-40 h-[104px] w-[84px] rounded-2xl transition-transform duration-150 hover:-translate-y-1 hover:scale-[1.04] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 max-sm:h-[80px] max-sm:w-[64px]`}>
        <PairyFull className="h-full w-full drop-shadow-[0_10px_18px_rgba(2,6,23,.45)]" />
        <span className="absolute right-2 top-5 h-3 w-3 rounded-full border-2 border-white bg-emerald-400 max-sm:right-auto max-sm:left-1 max-sm:top-4" aria-hidden />
      </button>

      {/* Stays mounted while closed, so an answer arriving after closing (and the questions left) is kept. */}
      <PairyPanel key={chatKey(tenantId)} ref={panelRef} open={open} modal={isPhone} storageKey={chatKey(tenantId)} status={status} ownerName={user?.name} onClose={close} />
    </div>,
    document.body,
  );
}

function PairyPanel({ ref, open, modal, storageKey: key, status, ownerName, onClose }: {
  ref: React.Ref<HTMLElement>; open: boolean; modal: boolean; storageKey: string; status: Status; ownerName?: string; onClose: () => void;
}) {
  const [turns, setTurns] = useState<Turn[]>(() => loadTurns(key));
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [remaining, setRemaining] = useState<number | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const dialogRef = useRef<HTMLElement | null>(null);
  // On open, focus the question box, or the panel itself when asking isn't possible right now.
  useEffect(() => {
    if (!open) return;
    const input = inputRef.current;
    if (input && !input.disabled) input.focus();
    else dialogRef.current?.focus();
  }, [open]);
  useEffect(() => {
    try { sessionStorage.setItem(key, JSON.stringify(turns)); } catch { /* storage blocked: chat still works */ }
  }, [key, turns]);
  useEffect(() => { endRef.current?.scrollIntoView?.({ block: "end" }); }, [turns, busy]);

  const left = remaining ?? status.remainingToday;
  const full = turns.length >= MAX_TURNS - 1;
  const canAsk = !busy && left !== 0 && !full;

  async function ask(question: string) {
    const q = question.trim();
    if (!q || !canAsk) return;
    const next: Turn[] = [...turns, { role: "user", text: q.slice(0, MAX_QUESTION) }];
    setTurns(next);
    setDraft("");
    setError("");
    setBusy(true);
    try {
      // Answers can take a while when several figures are needed.
      const res = await api.post<Answer>("/api/assistant/chat", { messages: next }, { timeout: 70_000 });
      const answered: Turn[] = [...next, { role: "assistant", text: res.data.reply }];
      // Saved straight away too, so the answer survives even if this panel has gone (e.g. a print page).
      try { sessionStorage.setItem(key, JSON.stringify(answered)); } catch { /* storage blocked */ }
      setTurns(answered);
      setRemaining(res.data.remainingToday);
    } catch (e) {
      setTurns(turns); // take the question back out so the conversation stays in order
      setDraft(q);
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }


  return (
    <section role="dialog" aria-modal={modal ? "true" : "false"} aria-labelledby="pairy-title" hidden={!open} tabIndex={-1}
      ref={(el) => {
        dialogRef.current = el;
        if (typeof ref === "function") ref(el); else if (ref) (ref as React.MutableRefObject<HTMLElement | null>).current = el;
      }}
      className={`${pairyStyles.pop} fixed inset-0 z-50 flex flex-col overflow-hidden bg-[var(--surface)] text-[var(--fg)] shadow-[0_24px_60px_rgba(2,6,23,.45)] ring-1 ring-[var(--border)] min-[480px]:inset-auto min-[480px]:bottom-[124px] min-[480px]:right-5 min-[480px]:h-[min(620px,calc(100dvh-150px))] min-[480px]:w-[380px] min-[480px]:rounded-[18px]`}>
      <header className="flex items-center gap-3 bg-gradient-to-br from-[#0B1F3A] to-[#16396b] px-4 py-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white p-0.5"><PairyFace className="h-full w-full" /></span>
        <div className="min-w-0">
          <h2 id="pairy-title" className="text-[15px] font-bold leading-tight text-white">Pairy</h2>
          <p className="mt-0.5 flex items-center gap-1.5 whitespace-nowrap text-[11.5px] text-cyan-200">
            <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_0_3px_rgba(52,211,153,.2)]" aria-hidden />AI assistant · reads your figures
          </p>
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          {turns.length > 0 && <button type="button" onClick={() => { setTurns([]); setError(""); }} disabled={busy}
            className="whitespace-nowrap rounded-lg bg-white/10 px-2 py-1.5 text-[11px] font-semibold text-white hover:bg-white/20 disabled:opacity-50">New chat</button>}
          <button type="button" onClick={onClose} aria-label="Close Pairy"
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-lg leading-none text-slate-200 hover:bg-white/20">–</button>
        </div>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto bg-[var(--canvas)] p-3.5" aria-live="polite">
        <BotBubble>Hi{ownerName ? ` ${ownerName}` : ""} 👋 I&apos;m Pairy. Ask me anything about your business: sales, payments, vouchers, routers or your wallet.</BotBubble>
        {turns.length === 0 && (
          <div className="flex flex-col items-start gap-2 pl-9">
            {STARTERS.map((s) => (
              <button key={s} type="button" onClick={() => ask(s)} disabled={!canAsk}
                className="rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1.5 text-left text-[12px] text-[var(--primary)] transition-colors hover:bg-[var(--primary-soft)] disabled:opacity-50">
                {s}
              </button>
            ))}
          </div>
        )}
        {turns.map((t, i) => t.role === "user"
          ? <div key={i} className="flex justify-end"><div data-role="user" className="max-w-[80%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-[var(--primary)] px-3.5 py-2.5 text-[13px] text-white">{t.text}</div></div>
          : <BotBubble key={i} role="assistant">{t.text}</BotBubble>)}
        {busy && (
          <div role="status" className="flex items-center gap-2 pl-9 text-[12px] text-[var(--fg-muted)]">
            <span className="flex gap-1" aria-hidden><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" /><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:.15s]" /><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:.3s]" /></span>
            Pairy is looking at your figures…
          </div>
        )}
        <div ref={endRef} />
      </div>

      <div className="border-t border-[var(--border)] bg-[var(--surface)] px-3.5 pb-2.5 pt-3">
        {error && <p role="alert" className="mb-2 rounded-lg bg-red-500/10 px-3 py-2 text-[12px] text-red-500">{error}</p>}
        {full && <p className="mb-2 text-[11.5px] text-[var(--fg-muted)]">This chat is full. Start a new chat to keep asking.</p>}
        {left === 0 && <p className="mb-2 text-[11.5px] text-[var(--fg-muted)]">You’ve used today’s questions. You can ask again tomorrow.</p>}
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); ask(draft); }}>
          <label htmlFor="pairy-input" className="sr-only">Your question</label>
          <textarea ref={inputRef} id="pairy-input" rows={1} value={draft} maxLength={MAX_QUESTION}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(draft); } }}
            placeholder="Ask Pairy about your business…" disabled={!canAsk}
            className="max-h-28 min-h-10 flex-1 resize-none rounded-xl border border-[var(--border)] bg-[var(--fill)] px-3 py-2.5 text-[13px] text-[var(--fg)] outline-none placeholder:text-[var(--fg-muted)] focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/25 disabled:opacity-60" />
          <button type="submit" disabled={!canAsk || !draft.trim()} aria-label="Ask"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--primary)] text-white transition-colors hover:bg-[var(--primary-hover)] disabled:opacity-50">
            <PaperPlaneRight className="h-4 w-4" aria-hidden />
          </button>
        </form>
        <div className="mt-2 flex items-center justify-between gap-2 text-[10.5px] text-[var(--fg-muted)]">
          <span className="whitespace-nowrap font-medium text-[var(--fg-muted)]">{left} of {status.dailyLimit} questions left today</span>
          <span title="Answers are worked out by AI and can be wrong. Check important numbers on the page it mentions." className="truncate">AI answers can be wrong</span>
        </div>
        <p className="mt-1 text-center text-[10px] text-[var(--fg-muted)] opacity-80">Pairy only reads your AirPairy figures · it can&apos;t change anything</p>
      </div>
    </section>
  );
}

function BotBubble({ children, role }: { children: React.ReactNode; role?: "assistant" }) {
  return (
    <div className="flex items-end gap-2">
      <span className="h-7 w-7 shrink-0 rounded-lg border border-[var(--border)] bg-white p-px"><PairyFace className="h-full w-full" /></span>
      <div data-role={role} className="max-w-[80%] whitespace-pre-wrap break-words rounded-2xl rounded-bl-md border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-[13px] leading-relaxed text-[var(--fg)] shadow-sm">{children}</div>
    </div>
  );
}
