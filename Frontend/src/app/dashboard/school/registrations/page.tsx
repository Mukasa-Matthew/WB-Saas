"use client";

import React, { useEffect, useState } from "react";
import api from "@/lib/api";
import { CheckCircle, Copy, NotePencil, XCircle } from "@/components/icons";
import {
  Card, ErrorNotice, PageContainer, PageHeader, Segmented, Table,
  button, buttonGhost, field, label, message, relativeTime, useApi, useNow,
} from "@/components/BillingUI";
import { useToast } from "@/components/ui/Toast";
import { ActionMenu, ActionMenuItem } from "@/components/ui/ActionMenu";
import { Dialog } from "@/components/ui/Dialog";

interface Registration {
  id: string; fullName: string; registrationNumber: string; email: string; phone: string | null; courseEnds: string | null;
  accessUntil: string | null; source: string | null; status: string; submittedAt: string;
  decidedAt: string | null; decidedBy: string | null; personId: string | null;
}
interface RegistrationDecision {
  approved: number; rejected: number;
  failed: { id: string; fullName: string | null; code: string; message: string }[];
  unsent: { id: string; name: string; identifier: string; pin: string }[];
}
interface Page<T> { content: T[]; totalElements: number; totalPages: number; page: number }

type Status = "PENDING" | "APPROVED" | "REJECTED";

/**
 * Student self-registrations the school's IT person normally approves. The owner sees the same
 * queue here and can approve or reject when IT is unavailable; decisions are recorded under
 * the owner's name, exactly as the IT dashboard records them under the IT person's.
 */
export default function SchoolRegistrationsPage() {
  const toast = useToast();
  const [status, setStatus] = useState<Status>("PENDING");
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => { setQ(search.trim()); setPage(0); }, 300);
    return () => clearTimeout(t);
  }, [search]);
  const registrations = useApi<Page<Registration>>(`/api/school/registrations?status=${status}&page=${page}&q=${encodeURIComponent(q)}`);
  const overview = useApi<{ school?: { registrationPrefixes?: string[] } }>("/api/school");
  const storedPrefixes = overview.data?.school?.registrationPrefixes ?? [];
  const [prefixInput, setPrefixInput] = useState<string | null>(null);
  const [prefixBusy, setPrefixBusy] = useState(false);
  const prefixValue = prefixInput ?? storedPrefixes.join(", ");
  /** Returns whether the prefixes were saved, so the dialog stays open on failure. */
  const savePrefixes = async () => {
    setPrefixBusy(true);
    try {
      await api.put("/api/school/settings", { registrationPrefixes: prefixValue.split(",").map((p) => p.trim()).filter(Boolean) });
      toast("success", "Registration number prefixes saved.");
      setPrefixInput(null);
      overview.load();
      return true;
    } catch (err) {
      toast("error", message(err));
      return false;
    } finally {
      setPrefixBusy(false);
    }
  };
  const [busy, setBusy] = useState<string | null>(null);
  const [unsent, setUnsent] = useState<{ id: string; name: string; identifier: string; pin: string }[]>([]);
  const [editing, setEditing] = useState<Registration | null>(null);
  const [editName, setEditName] = useState("");
  const [editRegNumber, setEditRegNumber] = useState("");
  const [editCourseEnds, setEditCourseEnds] = useState("");
  const [editBusy, setEditBusy] = useState(false);
  const now = useNow();

  const startEdit = (reg: Registration) => {
    setEditing(reg);
    setEditName(reg.fullName);
    setEditRegNumber(reg.registrationNumber);
    setEditCourseEnds(reg.courseEnds || "");
  };
  const saveEdit = async () => {
    if (!editing) return;
    const changes: { fullName?: string; registrationNumber?: string; accessUntil?: string } = {};
    if (editName.trim() && editName.trim() !== editing.fullName) changes.fullName = editName.trim();
    if (editRegNumber.trim() && editRegNumber.trim() !== editing.registrationNumber) changes.registrationNumber = editRegNumber.trim();
    if (editCourseEnds && editCourseEnds !== editing.courseEnds) {
      const [y, m] = editCourseEnds.split("-").map(Number);
      changes.accessUntil = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); // last day of that month
    }
    if (!changes.fullName && !changes.registrationNumber && !changes.accessUntil) { setEditing(null); return; }
    setEditBusy(true);
    try {
      await api.patch(`/api/school/registrations/${editing.id}`, changes);
      toast("success", "Registration updated.");
      setEditing(null);
      registrations.load();
    } catch (err) {
      toast("error", message(err));
    } finally {
      setEditBusy(false);
    }
  };

  const decide = async (reg: Registration, approve: boolean, reason?: string) => {
    setBusy(reg.id);
    try {
      const { data } = await api.post<RegistrationDecision>("/api/school/registrations/decision", { ids: [reg.id], approve, ...(reason ? { reason } : {}) });
      const decided = approve ? data.approved : data.rejected;
      if (decided > 0) toast("success", approve ? `${reg.fullName} approved — their PIN is on its way by email.` : `${reg.fullName} rejected.`);
      for (const f of data.failed ?? []) toast("error", `${f.fullName || "That registration"}: ${f.message}`);
      if (data.unsent?.length) setUnsent((prev) => [...prev, ...data.unsent]);
      setRejecting(null);
      registrations.load();
    } catch (err) {
      toast("error", message(err));
    } finally {
      setBusy(null);
    }
  };
  const [rejecting, setRejecting] = useState<Registration | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const startReject = (reg: Registration) => { setRejecting(reg); setRejectReason(""); };

  const [resending, setResending] = useState<Registration | null>(null);
  const [resendEmail, setResendEmail] = useState("");
  const resend = async (reg: Registration) => {
    setBusy(reg.id);
    try {
      const corrected = resendEmail.trim() !== reg.email ? resendEmail.trim() : "";
      const { data } = await api.post<{ email: string; delivered: boolean; slip: { id: string; name: string; identifier: string; pin: string } | null }>(
        `/api/school/registrations/${reg.id}/resend`, corrected ? { email: corrected } : {});
      if (data.delivered) {
        toast("success", `A fresh PIN was emailed to ${data.email}.`);
      } else {
        if (data.slip) setUnsent((prev) => [...prev, data.slip!]);
        toast("error", `Couldn't deliver to ${data.email} — the new PIN is listed at the top to hand out.`);
      }
      setResending(null);
      registrations.load();
    } catch (err) {
      toast("error", message(err));
    } finally {
      setBusy(null);
    }
  };

  const [fixingNumber, setFixingNumber] = useState<Registration | null>(null);
  const [fixedNumber, setFixedNumber] = useState("");
  const saveNumber = async (reg: Registration) => {
    const next = fixedNumber.trim();
    if (!next || next === reg.registrationNumber) { setFixingNumber(null); return; }
    setBusy(reg.id);
    try {
      await api.patch(`/api/school/registrations/${reg.id}/number`, { registrationNumber: next });
      toast("success", `${reg.fullName} now signs in with ${next} — same PIN. The old number no longer works.`);
      setFixingNumber(null);
      registrations.load();
    } catch (err) {
      toast("error", message(err));
    } finally {
      setBusy(null);
    }
  };

  const data = registrations.data;
  const switchStatus = (v: Status) => { setStatus(v); setPage(0); };
  const [editingPrefixes, setEditingPrefixes] = useState(false);
  const rows = data?.content ?? [];
  /** Waiting-row actions. On phones they sit under the student's details, so `wide` stretches Approve. */
  const pendingActions = (r: Registration, wide = false) => (
    <div className={`flex items-center gap-1.5 ${wide ? "" : "justify-end"}`}>
      <button type="button" disabled={busy === r.id} onClick={() => decide(r, true)} className={`${button} whitespace-nowrap ${wide ? "flex-1 justify-center" : ""}`} aria-label={`Approve ${r.fullName}`}>
        <CheckCircle className="h-4 w-4" aria-hidden />
        {busy === r.id ? "Approving…" : "Approve"}
      </button>
      <button type="button" disabled={busy === r.id} onClick={() => startReject(r)} className={`${buttonGhost} whitespace-nowrap`} aria-label={`Reject ${r.fullName}`}>
        <XCircle className="h-4 w-4" aria-hidden />
        Reject
      </button>
      <ActionMenu ariaLabel={`More for ${r.fullName}`}>
        <ActionMenuItem icon={<NotePencil size={14} />} label="Edit details" onClick={() => startEdit(r)} />
      </ActionMenu>
    </div>
  );
  const approvedActions = (r: Registration) => (
    <ActionMenu ariaLabel={`Actions for ${r.fullName}`}>
      <ActionMenuItem icon={<NotePencil size={14} />} label="Fix registration number" onClick={() => { setResending(null); setFixingNumber(r); setFixedNumber(r.registrationNumber); }} />
      <ActionMenuItem icon={<NotePencil size={14} />} label="Fix email & resend PIN" onClick={() => { setFixingNumber(null); setResending(r); setResendEmail(r.email); }} />
    </ActionMenu>
  );

  return (
    <PageContainer>
      <PageHeader
        title="School registrations"
        description="Students who signed themselves up on the school WiFi. Normally the IT office approves these — you can stand in when they are busy."
        meta={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>Allowed number prefixes:</span>
            {storedPrefixes.length ? (
              storedPrefixes.map((p) => (
                <code key={p} className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--fg-body)]">{p}</code>
              ))
            ) : (
              <span className="text-[var(--fg-body)]">any number accepted</span>
            )}
            <button type="button" onClick={() => { setPrefixInput(null); setEditingPrefixes(true); }} className="font-medium text-[var(--accent-text)] hover:underline">
              Edit
            </button>
          </span>
        }
      />
      {registrations.error && <ErrorNotice text={`Couldn't load registrations: ${registrations.error}`} />}

      {unsent.length > 0 && (
        <Card title="PINs to hand out" description="These students were approved but their PIN email could not be delivered — give them the PIN yourself." bodyClassName="">
          <ul className="divide-y divide-[var(--border-soft)]">
            {unsent.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <span className="min-w-0 text-sm text-[var(--fg)]">{u.name} <span className="text-xs text-[var(--fg-muted)]">({u.identifier})</span></span>
                <span className="flex shrink-0 items-center gap-2">
                  <code className="rounded bg-[var(--surface-2)] px-2 py-1 font-mono text-sm text-[var(--fg)]">{u.pin}</code>
                  <button type="button" className={buttonGhost} onClick={() => { navigator.clipboard?.writeText(u.pin); toast("success", "Copied."); }}>
                    <Copy className="h-4 w-4" />
                    Copy
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card
        title={status === "PENDING" ? "Waiting for a decision" : status === "APPROVED" ? "Approved" : "Rejected"}
        description={
          status === "PENDING"
            ? "Approving creates the student's account and emails them their one-time PIN. Rejecting asks for a reason, which is emailed to them."
            : status === "APPROVED"
              ? "Students let in, with who approved them."
              : "Registrations that were turned down, with who decided."
        }
        bodyClassName=""
      >
        <div className="flex flex-col gap-3 border-b border-[var(--border-soft)] px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="-mx-1 overflow-x-auto px-1">
            <Segmented
              label="Registration status"
              value={status}
              onChange={(v) => switchStatus(v as Status)}
              options={[
                { key: "PENDING", label: "Waiting", count: status === "PENDING" ? data?.totalElements : undefined },
                { key: "APPROVED", label: "Approved" },
                { key: "REJECTED", label: "Rejected" },
              ]}
            />
          </div>
          <input
            aria-label="Search registrations"
            placeholder="Search name, registration number or email…"
            className={`${field} sm:max-w-xs`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Table
          bare
          rows={rows}
          loading={registrations.loading && !data}
          rowKey={(r) => r.id}
          paginated={false}
          searchable={false}
          emptyIcon={<CheckCircle />}
          emptyTitle={status === "PENDING" ? "Nothing waiting for a decision" : `No ${status.toLowerCase()} registrations`}
          emptyDescription={status === "PENDING" ? "New student sign-ups appear here as they come in." : undefined}
          columns={[
            {
              label: "Student",
              render: (r) => (
                <div className="min-w-0">
                  <div className="break-words font-medium text-[var(--fg)]">{r.fullName}</div>
                  <div className="break-all text-xs text-[var(--fg-muted)]">{r.email}</div>
                  {r.phone && <a href={`tel:${r.phone}`} className="text-xs text-[var(--accent-text)] hover:underline">{r.phone}</a>}
                  {/* Phones and tablets: the hidden columns, under the name. */}
                  <div className="mt-1 break-all font-mono text-[11px] text-[var(--fg-body)] md:hidden">{r.registrationNumber}</div>
                  <div className="text-[11px] text-[var(--fg-muted)] sm:hidden">
                    {r.courseEnds ? `Course ends ${r.courseEnds} · ` : ""}{status === "PENDING" ? relativeTime(r.submittedAt, now) : r.decidedBy ? `by ${r.decidedBy}` : ""}
                  </div>
                  {status === "PENDING" && <div className="mt-3 sm:hidden">{pendingActions(r, true)}</div>}
                  {status === "APPROVED" && <div className="mt-2 sm:hidden">{approvedActions(r)}</div>}
                </div>
              ),
            },
            { label: "Registration no.", hideBelow: "md", render: (r) => <span className="whitespace-nowrap font-mono text-xs">{r.registrationNumber}</span> },
            { label: "Course ends", hideBelow: "lg", render: (r) => <span className="whitespace-nowrap text-xs">{r.courseEnds || "—"}</span> },
            { label: "Submitted", hideBelow: "sm", render: (r) => <span className="whitespace-nowrap text-xs text-[var(--fg-muted)]">{relativeTime(r.submittedAt, now)}</span> },
            ...(status === "PENDING" ? [] : [{
              label: "Decided",
              hideBelow: "sm" as const,
              render: (r: Registration) => (
                <div className="text-xs">
                  <div className="whitespace-nowrap">{r.decidedAt ? relativeTime(r.decidedAt, now) : "—"}</div>
                  {r.decidedBy && <div className="text-[var(--fg-muted)]">by {r.decidedBy}</div>}
                </div>
              ),
            }]),
            ...(status === "PENDING" ? [{ label: "", className: "w-px", hideBelow: "sm" as const, render: (r: Registration) => pendingActions(r) }] : []),
            ...(status === "APPROVED" ? [{ label: "", className: "w-px", hideBelow: "sm" as const, render: (r: Registration) => <div className="flex justify-end">{approvedActions(r)}</div> }] : []),
          ]}
        />
        {data && data.totalPages > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-soft)] px-5 py-3 text-xs text-[var(--fg-muted)]">
            <span>Page {data.page + 1} of {data.totalPages} · {data.totalElements.toLocaleString()} registrations</span>
            <div className="flex gap-2">
              <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)} className={buttonGhost}>Previous</button>
              <button type="button" disabled={page + 1 >= data.totalPages} onClick={() => setPage(page + 1)} className={buttonGhost}>Next</button>
            </div>
          </div>
        )}
      </Card>

      {editingPrefixes && (
        <Dialog
          title="Registration number prefixes"
          description="Students' registration numbers must start with one of these (from their admission letters). Numbers with a different prefix are turned away at the form with a clear message. Leave empty to accept every number."
          onClose={() => !prefixBusy && setEditingPrefixes(false)}
        >
          <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (await savePrefixes()) setEditingPrefixes(false); }}>
            <div>
              <label htmlFor="reg-prefixes" className={label}>Prefixes, separated by commas</label>
              <input id="reg-prefixes" placeholder="SNAHP, CPH, MER, OPM, DOT" className={`${field} font-mono`} value={prefixValue} disabled={prefixBusy}
                onChange={(e) => setPrefixInput(e.target.value)} />
            </div>
            <Actions busy={prefixBusy} disabled={prefixValue === storedPrefixes.join(", ")} submit={prefixBusy ? "Saving…" : "Save prefixes"} onCancel={() => setEditingPrefixes(false)} />
          </form>
        </Dialog>
      )}

      {editing && (
        <Dialog title={`Edit registration — ${editing.fullName}`} description="Fix typos before approving." onClose={() => !editBusy && setEditing(null)}>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); saveEdit(); }}>
            <div>
              <label htmlFor="reg-name" className={label}>Full name</label>
              <input id="reg-name" className={field} value={editName} onChange={(e) => setEditName(e.target.value)} maxLength={200} />
            </div>
            <div>
              <label htmlFor="reg-number" className={label}>Registration number</label>
              <input id="reg-number" className={`${field} font-mono`} value={editRegNumber} onChange={(e) => setEditRegNumber(e.target.value)} maxLength={128} />
            </div>
            <div>
              <label htmlFor="reg-course" className={label}>Course ends</label>
              <input id="reg-course" className={field} type="month" value={editCourseEnds} onChange={(e) => setEditCourseEnds(e.target.value)} />
            </div>
            <Actions busy={editBusy} submit={editBusy ? "Saving…" : "Save"} onCancel={() => setEditing(null)} />
          </form>
        </Dialog>
      )}

      {rejecting && (
        <Dialog title={`Reject ${rejecting.fullName}?`} description="Tell them why — the reason is emailed to them." onClose={() => busy !== rejecting.id && setRejecting(null)}>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (rejectReason.trim()) decide(rejecting, false, rejectReason.trim()); }}>
            <div>
              <label htmlFor="reg-reason" className={label}>Reason</label>
              <input id="reg-reason" className={field} value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} maxLength={500} placeholder="e.g. not a student here" autoFocus />
            </div>
            <Actions busy={busy === rejecting.id} disabled={!rejectReason.trim()} submit={busy === rejecting.id ? "Rejecting…" : "Reject"} onCancel={() => setRejecting(null)} />
          </form>
        </Dialog>
      )}

      {fixingNumber && (
        <Dialog title={`Fix registration number — ${fixingNumber.fullName}`} description="They keep the same PIN. The old number stops working." onClose={() => busy !== fixingNumber.id && setFixingNumber(null)}>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); saveNumber(fixingNumber); }}>
            <div>
              <label htmlFor="reg-fixed-number" className={label}>Correct registration number</label>
              <input id="reg-fixed-number" className={`${field} font-mono`} value={fixedNumber} onChange={(e) => setFixedNumber(e.target.value)} maxLength={128} autoFocus />
            </div>
            <Actions busy={busy === fixingNumber.id} disabled={!fixedNumber.trim() || fixedNumber.trim() === fixingNumber.registrationNumber}
              submit={busy === fixingNumber.id ? "Saving…" : "Save"} onCancel={() => setFixingNumber(null)} />
          </form>
        </Dialog>
      )}

      {resending && (
        <Dialog title={`Resend PIN — ${resending.fullName}`} description="Sends a fresh one-time PIN. Correct the email first if they typed it wrong." onClose={() => busy !== resending.id && setResending(null)}>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (resendEmail.trim()) resend(resending); }}>
            <div>
              <label htmlFor="reg-email" className={label}>Email address</label>
              <input id="reg-email" className={field} type="email" value={resendEmail} onChange={(e) => setResendEmail(e.target.value)} maxLength={254} autoFocus />
            </div>
            <Actions busy={busy === resending.id} disabled={!resendEmail.trim()} submit={busy === resending.id ? "Sending…" : "Send"} onCancel={() => setResending(null)} />
          </form>
        </Dialog>
      )}
    </PageContainer>
  );
}

function Actions({ busy, disabled, submit, onCancel }: { busy: boolean; disabled?: boolean; submit: string; onCancel: () => void }) {
  return (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <button type="button" disabled={busy} onClick={onCancel} className={buttonGhost}>Cancel</button>
      <button type="submit" disabled={busy || disabled} className={button}>{submit}</button>
    </div>
  );
}
