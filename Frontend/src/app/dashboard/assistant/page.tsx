"use client";

import React, { useEffect, useRef, useState } from "react";
import api from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { ErrorNotice, PageHeader, buttonGhost, message, panel, useApi } from "@/components/BillingUI";
import { PaperPlaneRight, Sparkles } from "@/components/icons";

/** One chat bubble. The browser keeps the conversation; the server keeps nothing. */
export interface Turn { role: "user" | "assistant"; text: string }
interface Status { enabled: boolean; dailyLimit: number; remainingToday: number }
interface Answer { reply: string; remainingToday: number }

// Kept in step with AssistantService on the backend.
const MAX_TURNS = 20;
const MAX_QUESTION = 2000;

const STARTERS = [
  "How much did I make this week compared to last week?",
  "Which package sells the most this month?",
  "Which router brings in the most money?",
  "How much can I withdraw right now?",
  "Are any of my routers offline?",
  "How many unused vouchers do I have left?",
];

function storageKey(tenantId?: number) {
  return `ask-airpairy:${tenantId ?? "anon"}`;
}

function loadTurns(key: string): Turn[] {
  try {
    const raw = sessionStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((t) => (t?.role === "user" || t?.role === "assistant") && typeof t.text === "string") : [];
  } catch {
    return [];
  }
}

export default function AskAirPairyPage() {
  const { user } = useAuth();
  const key = storageKey(user?.tenantId);
  // Keyed by business, so a different sign-in on this device starts from its own chat.
  return <Chat key={key} storageKey={key} />;
}

function Chat({ storageKey: key }: { storageKey: string }) {
  const { data: status, error: statusError } = useApi<Status>("/api/assistant/status");
  // The chat survives a page reload in this tab, never across businesses on one device.
  const [turns, setTurns] = useState<Turn[]>(() => loadTurns(key));
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [remaining, setRemaining] = useState<number | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try { sessionStorage.setItem(key, JSON.stringify(turns)); } catch { /* storage blocked: chat still works */ }
  }, [key, turns]);
  useEffect(() => { endRef.current?.scrollIntoView?.({ block: "end" }); }, [turns, busy]);

  const left = remaining ?? status?.remainingToday ?? null;
  const full = turns.length >= MAX_TURNS - 1;
  const canAsk = !!status?.enabled && !busy && left !== 0 && !full;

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
      setTurns([...next, { role: "assistant", text: res.data.reply }]);
      setRemaining(res.data.remainingToday);
    } catch (e) {
      setTurns(turns); // take the question back out so the conversation stays in order
      setDraft(q);
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  function newChat() {
    setTurns([]);
    setError("");
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col">
      <PageHeader
        title="Ask AirPairy"
        description="Ask questions about your business: sales, payments, wallet, plans, vouchers, routers and data use. It answers from your AirPairy figures and can't change anything."
        action={turns.length > 0 ? <button type="button" className={buttonGhost} onClick={newChat} disabled={busy}>New chat</button> : undefined}
        meta={status?.enabled && left !== null ? <span>{left} of {status.dailyLimit} questions left today</span> : undefined}
      />

      {statusError && <ErrorNotice text={message(statusError)} />}
      {status && !status.enabled && (
        <p className="rounded-lg border border-[var(--border)] bg-[var(--subtle)] p-4 text-sm text-[var(--fg-muted)]">
          Ask AirPairy isn’t switched on yet. Check back soon.
        </p>
      )}

      {status?.enabled && (
        <section className={`${panel} flex min-h-[26rem] flex-col`} aria-label="Conversation">
          <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5" aria-live="polite">
            {turns.length === 0 && (
              <div>
                <div className="mb-3 flex items-center gap-2 text-sm font-medium text-[var(--fg)]">
                  <Sparkles className="h-4 w-4 text-blue-600" aria-hidden /> Try asking
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {STARTERS.map((s) => (
                    <button key={s} type="button" onClick={() => ask(s)} disabled={!canAsk}
                      className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-left text-sm text-[var(--fg-body)] transition-colors hover:bg-[var(--subtle)] disabled:opacity-50">
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {turns.map((t, i) => (
              <div key={i} className={t.role === "user" ? "flex justify-end" : "flex justify-start"}>
                <div
                  data-role={t.role}
                  className={t.role === "user"
                    ? "max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-blue-700 px-3.5 py-2.5 text-sm text-white"
                    : "max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-bl-md bg-[var(--subtle)] px-3.5 py-2.5 text-sm leading-relaxed text-[var(--fg)]"}>
                  {t.text}
                </div>
              </div>
            ))}

            {busy && (
              <div className="flex justify-start" role="status">
                <div className="rounded-2xl rounded-bl-md bg-[var(--subtle)] px-3.5 py-2.5 text-sm text-[var(--fg-muted)]">
                  Looking at your figures…
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          <div className="border-t border-[var(--border)] p-3 sm:p-4">
            {error && <div className="mb-3"><ErrorNotice text={error} /></div>}
            {full && <p className="mb-3 text-xs text-[var(--fg-muted)]">This chat is full. Start a new chat to keep asking.</p>}
            {left === 0 && <p className="mb-3 text-xs text-[var(--fg-muted)]">You’ve used today’s questions. You can ask again tomorrow.</p>}
            <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); ask(draft); }}>
              <label htmlFor="ask-input" className="sr-only">Your question</label>
              <textarea
                id="ask-input"
                rows={1}
                value={draft}
                maxLength={MAX_QUESTION}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(draft); }
                }}
                placeholder="Ask about your business…"
                disabled={!canAsk}
                className="min-h-11 flex-1 resize-none rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2.5 text-sm text-[var(--fg)] outline-none placeholder:text-[var(--fg-muted)] focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 disabled:opacity-60"
              />
              <button type="submit" disabled={!canAsk || !draft.trim()} aria-label="Ask"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-blue-700 text-white transition-colors hover:bg-blue-600 disabled:opacity-50">
                <PaperPlaneRight className="h-4 w-4" aria-hidden />
              </button>
            </form>
            <p className="mt-2 text-[11px] text-[var(--fg-muted)]">
              Answers are worked out by AI from your figures and can be wrong. Check important numbers on the page it mentions.
            </p>
          </div>
        </section>
      )}
    </div>
  );
}
