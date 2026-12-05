"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import api from "@/lib/api";
import { ArrowLeftRight, CalendarClock, CheckCircle, Copy, GraduationCap, IdCard, KeyRound, Lock, LockOpen, NotePencil, ShieldCheck, Ticket, Unplug, UserPlus, Users, WarningCircle, XCircle } from "@/components/icons";
import { ActionMenu, ActionMenuItem } from "@/components/ui/ActionMenu";
import { Dialog } from "@/components/ui/Dialog";
import {
  Badge, Card, ErrorNotice, PageContainer, PageHeader, Segmented, StatCard, Table,
  button, buttonGhost, bytes, field, hint, humanize, label, message, relativeTime, useApi, useNow,
} from "@/components/BillingUI";
import { DonutChart } from "@/components/charts";
import { useToast } from "@/components/ui/Toast";
import { useConfirmDialog } from "@/components/ui/ConfirmDialog";

interface Settings {
  staffEnabled?: boolean;
  staffRateLimit: string | null;
  staffDailyDataCapMb?: number | null;
  staffSiteMode?: "ALL" | "ALLOW_LIST" | "BLOCK_LIST";
  staffSiteRules?: string | null;
  studentFreeEnabled?: boolean;
  studentDailyFreeMb?: number | null;
  studentFreeRateLimit?: string | null;
  studentAllowedSites?: string | null;
  visitorsEnabled: boolean;
  visitorDailyCap: number;
  visitorRateLimit: string | null;
  visitorDataCapMb?: number | null;
  tetheringProtection?: "OFF" | "LOG" | "BLOCK";
}
interface SchoolSummary {
  pendingRegistrations?: number;
  name: string;
  active: boolean;
  students: number;
  staff: number;
  activePeople: number;
  visitorPassesToday: number;
  pendingStaffExceptions: number;
  itAdmins?: ItAccount[];
}
interface ItAccount {
  id: string; email: string; fullName: string; role: "ADMIN" | "HELPDESK"; active: boolean;
  ownerBlocked?: boolean; twoStepMethod?: "APP" | "EMAIL" | null; lastSignInAt: string | null;
}
interface Overview { settings: Settings; school: SchoolSummary; dashboardUrl: string }
interface StaffException {
  id: string; fullName: string; identifiers: string; reason: string;
  requestedBy: string; requestedAt: string; status: string; decidedAt: string | null; decidedBy: string | null;
}
interface VisitorPass {
  id: string; fullName: string; phone: string; reason: string;
  issuedBy: string; issuedAt: string; expiresAt: string; status: string; deviceMac: string | null;
}
interface ActiveSession {
  radAcctId: number; username: string; framedIpAddress: string | null; callingStationId: string | null;
  nasIpAddress: string | null; acctSessionTime: number | null; acctInputOctets?: number | null;
  acctOutputOctets?: number | null; totalOctets: number | null; category?: string | null;
  categoryLabel?: string | null; packageName?: string | null; customerName?: string | null; personName?: string | null; rateLimit?: string | null;
}
interface Person {
  id: string; fullName: string; groupCode: string; groupName: string; category: string;
  email?: string | null; phone?: string | null; effectiveStatus: string; accessUntil?: string | null;
  identifiers: { type: string; raw: string }[];
}
interface CategoryDataItem {
  category: string; label: string; free: boolean; downBytes: number; upBytes: number; totalBytes: number; users: number;
}
interface DataUsage {
  period: string; downBytes: number; upBytes: number; users: number; previousBytes: number; categories?: CategoryDataItem[];
}
interface Page<T> { content: T[]; totalElements: number }

const PASS_TONE: Record<string, "green" | "blue" | "amber" | "slate"> = {
  IN_USE: "green", UNUSED: "blue", EXPIRED: "slate", REVOKED: "amber",
};
const CAT_TONE: Record<string, "green" | "blue" | "amber" | "slate"> = {
  STUDENT: "green", STUDENT_FREE: "green", STAFF: "blue", VISITOR: "amber", PAID_CUSTOMER: "slate",
};
const CAT_COLOR: Record<string, string> = {
  STUDENT: "var(--status-good)",
  STUDENT_FREE: "#34D399",
  STAFF: "var(--chart-1)",
  VISITOR: "var(--status-warn)",
  PAID_CUSTOMER: "#8B5CF6",
};
const PERIOD_OPTIONS = [
  { key: "today", label: "Today" },
  { key: "week", label: "This week" },
  { key: "month", label: "This month" },
] as const;
type SchoolUsagePeriod = (typeof PERIOD_OPTIONS)[number]["key"];

const SPEED_PRESETS = [
  { label: "Unlimited", value: "" },
  { label: "1 Mbps", value: "1M/1M" },
  { label: "2 Mbps", value: "2M/2M" },
  { label: "5 Mbps", value: "5M/5M" },
  { label: "10 Mbps", value: "10M/10M" },
];

const STAFF_CAP_PRESETS = [
  { label: "Unlimited", value: "" },
  { label: "250 MB", value: "250" },
  { label: "500 MB", value: "500" },
  { label: "1 GB", value: "1024" },
  { label: "2 GB", value: "2048" },
  { label: "5 GB", value: "5120" },
];

const VISITOR_CAP_PRESETS = [
  { label: "Unlimited", value: "" },
  { label: "100 MB", value: "100" },
  { label: "250 MB", value: "250" },
  { label: "500 MB", value: "500" },
  { label: "1 GB", value: "1024" },
  { label: "2 GB", value: "2048" },
];

const STUDENT_FREE_MB_PRESETS = [
  { label: "20 MB", value: "20" },
  { label: "50 MB", value: "50" },
  { label: "100 MB", value: "100" },
  { label: "200 MB", value: "200" },
  { label: "500 MB", value: "500" },
  { label: "1 GB", value: "1024" },
];

const STUDY_SITE_PRESETS = [
  { token: "@wikipedia", label: "Wikipedia" },
  { token: "@scholar", label: "Google Scholar" },
  { token: "@khanacademy", label: "Khan Academy" },
  { token: "@chatgpt", label: "ChatGPT" },
];

const STAFF_APP_PRESETS = [
  { token: "@whatsapp", label: "WhatsApp" },
  { token: "@youtube", label: "YouTube" },
  { token: "@chatgpt", label: "ChatGPT" },
  { token: "@tiktok", label: "TikTok" },
  { token: "@snapchat", label: "Snapchat" },
  { token: "@facebook", label: "Facebook" },
  { token: "@instagram", label: "Instagram" },
  { token: "@twitter", label: "X / Twitter" },
  { token: "@netflix", label: "Netflix" },
  { token: "@movies", label: "Movies & streaming" },
];

function parseSiteTokens(raw: string): string[] {
  return raw
    .split(/[\s,;]+/)
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
}

function toggleSiteToken(raw: string, token: string): string {
  const list = parseSiteTokens(raw);
  const lower = token.toLowerCase();
  const next = list.includes(lower) ? list.filter((t) => t !== lower) : [...list, lower];
  return next.join(", ");
}

/** "2028-11-30" → "30 Nov 2028", read as a calendar day so no timezone can shift it. */
function schoolDate(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return day;
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function formatCapMb(mb: number | null | undefined) {
  if (!mb || mb <= 0) return "Unlimited data";
  return mb >= 1024 && mb % 1024 === 0 ? `${mb / 1024} GB` : `${mb.toLocaleString()} MB`;
}

const TABS = [
  { key: "overview", label: "Overview" },
  { key: "people", label: "People" },
  { key: "connected", label: "Connected now" },
  { key: "visitors", label: "Visitors" },
  { key: "settings", label: "Settings" },
] as const;
type Tab = (typeof TABS)[number]["key"];

export default function SchoolPageRoute() {
  // useSearchParams needs a Suspense boundary so the page can still be prerendered.
  return (
    <Suspense>
      <SchoolPage />
    </Suspense>
  );
}

/** Page-level tabs. Scrolls sideways on phones instead of wrapping; the active tab lives in ?tab= so links and refreshes keep it. */
function PageTabs({ value, onChange, counts, attention }: { value: Tab; onChange: (tab: Tab) => void; counts: Partial<Record<Tab, number>>; attention: Tab[] }) {
  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0" >
      <div role="tablist" aria-label="School sections" className="flex min-w-max gap-1 border-b border-[var(--border)]">
        {TABS.map((t) => {
          const active = value === t.key;
          const count = counts[t.key];
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              id={`school-tab-${t.key}`}
              aria-selected={active}
              aria-controls={`school-panel-${t.key}`}
              onClick={() => onChange(t.key)}
              className={`-mb-px flex items-center gap-2 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-medium transition ${
                active ? "border-[var(--accent)] text-[var(--fg)]" : "border-transparent text-[var(--fg-muted)] hover:text-[var(--fg)]"
              }`}
            >
              {t.label}
              {!!count && (
                <span className={`num rounded-full px-1.5 text-[11px] font-semibold leading-[18px] ${
                  attention.includes(t.key) ? "bg-[var(--status-warn)]/15 text-[var(--status-warn)]" : "bg-[var(--fill)] text-[var(--fg-muted)]"
                }`}>
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SchoolPage() {
  const toast = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const requested = params.get("tab");
  const tab: Tab = TABS.some((t) => t.key === requested) ? (requested as Tab) : "overview";
  const setTab = (next: Tab) => router.replace(next === "overview" ? pathname : `${pathname}?tab=${next}`, { scroll: false });
  const overview = useApi<Overview>("/api/school");
  const exceptions = useApi<StaffException[]>("/api/school/staff-exceptions?status=PENDING");
  const passes = useApi<Page<VisitorPass>>("/api/school/visitor-passes");
  const liveSessions = useApi<ActiveSession[]>("/api/sessions/active", 15000);
  const [usagePeriod, setUsagePeriod] = useState<SchoolUsagePeriod>("today");
  const usage = useApi<DataUsage>(`/api/dashboard/data-usage?period=${usagePeriod}`, 30000, { keepPrevious: true });
  const [disconnecting, setDisconnecting] = useState<string | null>(null);
  const now = useNow();

  const school = overview.data?.school;
  const settings = overview.data?.settings;
  const connected = liveSessions.data ?? [];
  const connectedStudents = connected.filter((s) => s.category === "STUDENT" || s.category === "STUDENT_FREE").length;
  const connectedStaff = connected.filter((s) => s.category === "STAFF").length;
  const connectedVisitors = connected.filter((s) => s.category === "VISITOR").length;
  const connectedCustomers = connected.filter((s) => !s.category || s.category === "PAID_CUSTOMER").length;

  const kickSession = async (username: string) => {
    setDisconnecting(username);
    try {
      await api.post("/api/sessions/disconnect", { username });
      toast("success", `Disconnected session ${username}.`);
      liveSessions.load();
    } catch (err) {
      toast("error", message(err));
    } finally {
      setDisconnecting(null);
    }
  };

  const staffEnabled = settings?.staffEnabled !== false;
  const staffSummary = !staffEnabled
    ? "Staff WiFi paused"
    : `${settings?.staffRateLimit || "Unlimited speed"} · ${formatCapMb(settings?.staffDailyDataCapMb)}/day`;
  const visitorSummary = !settings?.visitorsEnabled
    ? "Visitors switched off"
    : `${settings.visitorRateLimit || "Unlimited speed"} · ${formatCapMb(settings.visitorDataCapMb)}/pass`;

  const pendingRegistrations = school?.pendingRegistrations ?? 0;
  const waiting = (school?.pendingStaffExceptions ?? 0) + pendingRegistrations;

  return (
    <PageContainer>
      <PageHeader
        title="School"
        description="Watch school WiFi usage, fix students' and staff sign-in problems, and set the free-access rules."
        meta={school && (
          <>
            <span className="font-medium text-[var(--fg-body)]">{school.name}</span>
            <Badge tone={school.active ? "green" : "red"} dot>{school.active ? "Active" : "Paused"}</Badge>
            <span>{school.students.toLocaleString()} students · {school.staff.toLocaleString()} staff</span>
          </>
        )}
      />
      {overview.error && <ErrorNotice text={`Couldn't load the school: ${overview.error}`} />}
      {school && !school.active && (
        <ErrorNotice text="This school is paused by AirPairy. Students and staff can't sign in until it is reactivated." />
      )}

      <PageTabs value={tab} onChange={setTab} counts={{ overview: waiting, connected: connected.length || undefined }} attention={["overview"]} />

      <div role="tabpanel" id={`school-panel-${tab}`} aria-labelledby={`school-tab-${tab}`} className="space-y-6">
        {tab === "overview" && (
          <>
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
              <StatCard
                label="Connected devices now"
                value={liveSessions.loading && !liveSessions.data ? "—" : connected.length.toLocaleString()}
                icon={<CheckCircle />}
                tone="green"
                loading={liveSessions.loading && !liveSessions.data}
                hint={`${connectedStudents} student · ${connectedStaff} staff · ${connectedVisitors} visitor${connectedCustomers ? ` · ${connectedCustomers} walk-in` : ""}`}
              />
              <StatCard
                label="Students"
                value={school?.students.toLocaleString() ?? "—"}
                icon={<GraduationCap />}
                loading={overview.loading}
                hint={
                  settings?.studentFreeEnabled && (settings?.studentDailyFreeMb ?? 0) > 0
                    ? `${formatCapMb(settings.studentDailyFreeMb)}/day free study data + paid packages`
                    : "Pay for packages as usual"
                }
              />
              <StatCard
                label="Staff with free access"
                value={school?.staff.toLocaleString() ?? "—"}
                icon={<Users />}
                tone={staffEnabled ? "default" : "amber"}
                loading={overview.loading}
                hint={staffSummary}
              />
              <StatCard
                label="Visitor passes today"
                value={school ? `${school.visitorPassesToday}${settings?.visitorsEnabled ? ` / ${settings.visitorDailyCap}` : ""}` : "—"}
                icon={<Ticket />}
                loading={overview.loading}
                hint={visitorSummary}
              />
              <StatCard
                label="Waiting for you"
                value={school ? waiting.toLocaleString() : "—"}
                icon={<CheckCircle />}
                tone={waiting > 0 ? "amber" : "default"}
                loading={overview.loading}
                hint={`${school?.pendingStaffExceptions ?? 0} staff exception${school?.pendingStaffExceptions === 1 ? "" : "s"} · ${pendingRegistrations} registration${pendingRegistrations === 1 ? "" : "s"}`}
              />
            </div>
            <Card title="Needs your attention" description="Decisions waiting for you. Everything else runs on its own." bodyClassName="">
              {pendingRegistrations > 0 && (
                <div className="flex flex-col gap-3 border-b border-[var(--border)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm font-medium text-[var(--fg)]">
                      {pendingRegistrations} student registration{pendingRegistrations === 1 ? "" : "s"} waiting for approval
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--fg-muted)]">Normally the IT office approves these — you can stand in when they are busy.</p>
                  </div>
                  <Link href="/dashboard/school/registrations" className={`${button} self-start sm:self-auto`}>
                    Review registrations
                  </Link>
                </div>
              )}
              {exceptions.error ? (
                <p className="p-5 text-sm text-red-600">{exceptions.error}</p>
              ) : exceptions.data?.length ? (
                <div>
                  <p className="px-5 pt-4 text-xs font-semibold uppercase tracking-wide text-[var(--fg-muted)]">Staff exception requests</p>
                  <ul className="divide-y divide-[var(--border)]">
                    {exceptions.data.map((request) => (
                      <ExceptionRow
                        key={request.id}
                        request={request}
                        now={now}
                        onDecided={() => {
                          exceptions.load();
                          overview.load();
                        }}
                      />
                    ))}
                  </ul>
                </div>
              ) : !pendingRegistrations && (
                <p className="flex items-center gap-2 px-5 py-4 text-sm text-[var(--fg-muted)]">
                  <CheckCircle className="h-4 w-4 text-[var(--status-good)]" aria-hidden />
                  {exceptions.loading || overview.loading ? "Checking…" : "All clear — nothing is waiting for you."}
                </p>
              )}
            </Card>
            <SchoolBandwidthMonitor
              usage={usage.data}
              loading={usage.loading}
              period={usagePeriod}
              onPeriod={setUsagePeriod}
              settings={settings}
              connected={connected}
            />
          </>
        )}

        {tab === "people" && <PeopleDirectoryCard />}

        {tab === "connected" && (
          <Card
            title="Connected now"
            description="Every device on the school network right now: how much data it has used, its speed or data limit, and a one-click disconnect. Refreshes every 15 seconds."
            action={connected.length > 0 ? (
              <span className="text-xs text-[var(--fg-muted)]">
                {connectedStudents} student · {connectedStaff} staff · {connectedVisitors} visitor{connectedCustomers ? ` · ${connectedCustomers} walk-in` : ""}
              </span>
            ) : undefined}
            bodyClassName=""
          >
          <Table
            bare
            rows={connected}
            loading={liveSessions.loading && !liveSessions.data}
            rowKey={(s) => String(s.radAcctId || s.username)}
            searchPlaceholder="Search name, voucher, category, MAC or IP…"
            emptyIcon={<Users />}
            emptyTitle="No devices connected right now"
            emptyDescription="Devices appear here as students, staff, visitors or customers sign in."
            columns={[
              {
                label: "Category",
                render: (s) => (
                  <Badge tone={CAT_TONE[s.category || "PAID_CUSTOMER"] ?? "slate"} dot>
                    {s.categoryLabel || "Paid Customer"}
                  </Badge>
                ),
              },
              {
                label: "Voucher / Plan",
                render: (s) => (
                  <span className="block">
                    <span className="font-mono text-xs font-semibold text-[var(--fg)]">{s.username}</span>
                    {s.personName && <span className="block text-xs font-medium text-[var(--fg)]">{s.personName}</span>}
                    <span className="block text-xs text-[var(--fg-muted)]">{s.packageName || "WiFi access"}</span>
                  </span>
                ),
              },
              {
                label: "Data used",
                render: (s) => {
                  const used = Number(s.totalOctets || 0);
                  const capMb =
                    s.category === "STAFF"
                      ? settings?.staffDailyDataCapMb
                      : s.category === "VISITOR"
                      ? settings?.visitorDataCapMb
                      : null;
                  const capBytes = capMb && capMb > 0 ? capMb * 1024 * 1024 : null;
                  const pct = capBytes ? Math.min(100, Math.round((used / capBytes) * 100)) : null;
                  return (
                    <span className="block min-w-[8rem]">
                      <span className="num block text-xs font-semibold text-[var(--fg)]">
                        {bytes(used)}
                        {capBytes ? <span className="font-normal text-[var(--fg-muted)]"> / {formatCapMb(capMb)}</span> : null}
                      </span>
                      <span className="num block text-[11px] text-[var(--fg-muted)]">
                        ↓ {bytes(s.acctOutputOctets || 0)} · ↑ {bytes(s.acctInputOctets || 0)}
                      </span>
                      {pct != null && (
                        <span className="mt-1 block h-1.5 w-28 overflow-hidden rounded-full bg-[var(--fill)]">
                          <span
                            className="block h-full rounded-full"
                            style={{
                              width: `${pct}%`,
                              background: pct >= 90 ? "var(--status-bad)" : pct >= 70 ? "var(--status-warn)" : "var(--chart-1)",
                            }}
                          />
                        </span>
                      )}
                    </span>
                  );
                },
              },
              {
                label: "Speed limit",
                hideBelow: "sm",
                render: (s) => (
                  <span className="font-mono text-xs text-[var(--fg-body)]">
                    {s.rateLimit || "Unlimited"}
                  </span>
                ),
              },
              {
                label: "Device MAC & IP",
                hideBelow: "md",
                render: (s) => (
                  <span className="block font-mono text-xs">
                    <span className="block text-[var(--fg)]">{s.callingStationId || "—"}</span>
                    <span className="block text-[var(--fg-muted)]">{s.framedIpAddress || "—"}</span>
                  </span>
                ),
              },
              {
                label: "Action",
                align: "right",
                render: (s) => (
                  <button
                    type="button"
                    disabled={disconnecting === s.username}
                    onClick={() => kickSession(s.username)}
                    className={`${buttonGhost} !px-2.5 !py-1 text-xs`}
                  >
                    {disconnecting === s.username ? "Disconnecting…" : "Disconnect"}
                  </button>
                ),
              },
            ]}
          />
          </Card>
        )}

        {tab === "visitors" && (
          <VisitorPassesCard
            passes={passes.data?.content ?? []}
            loading={passes.loading}
            enabled={!!settings?.visitorsEnabled}
            summary={visitorSummary}
            now={now}
            onChanged={() => { passes.load(); overview.load(); }}
          />
        )}

        {tab === "settings" && (
          <>
            {overview.data && (
              <SettingsCard
                key={JSON.stringify(overview.data.settings)}
                settings={overview.data.settings}
                onSaved={() => {
                  overview.load();
                  passes.load();
                  liveSessions.load();
                  usage.load();
                }}
              />
            )}
            <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
              <ItAccountsCard accounts={school?.itAdmins} loading={overview.loading} now={now} onChanged={overview.load} />
              <NetworkSizeCard />
            </div>
          </>
        )}
      </div>

      {overview.data?.dashboardUrl && (
        <p className="text-xs text-[var(--fg-muted)]">
          The school&apos;s IT person manages students at{" "}
          <a
            className="font-medium text-[var(--accent-text)] hover:underline"
            href={overview.data.dashboardUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            {overview.data.dashboardUrl}
          </a>
          .
        </p>
      )}
    </PageContainer>
  );
}

function SchoolBandwidthMonitor({
  usage,
  loading,
  period,
  onPeriod,
  settings,
  connected,
}: {
  usage: DataUsage | null | undefined;
  loading: boolean;
  period: SchoolUsagePeriod;
  onPeriod: (p: SchoolUsagePeriod) => void;
  settings: Settings | undefined;
  connected: ActiveSession[];
}) {
  const categories = usage?.categories ?? [
    { category: "STUDENT", label: "Paid Students", free: false, downBytes: 0, upBytes: 0, totalBytes: 0, users: 0 },
    { category: "STUDENT_FREE", label: "Free Students", free: true, downBytes: 0, upBytes: 0, totalBytes: 0, users: 0 },
    { category: "STAFF", label: "School Staff", free: true, downBytes: 0, upBytes: 0, totalBytes: 0, users: 0 },
    { category: "VISITOR", label: "Visitors", free: true, downBytes: 0, upBytes: 0, totalBytes: 0, users: 0 },
    { category: "PAID_CUSTOMER", label: "Paid Customers", free: false, downBytes: 0, upBytes: 0, totalBytes: 0, users: 0 },
  ];

  const totalBytes = categories.reduce((s, c) => s + Number(c.totalBytes || 0), 0);
  const freeBytes = categories.filter((c) => c.free).reduce((s, c) => s + Number(c.totalBytes || 0), 0);
  const paidBytes = totalBytes - freeBytes;
  const studentFree = categories.find((c) => c.category === "STUDENT_FREE");
  const studentFreeBytes = Number(studentFree?.totalBytes || 0);
  const studentFreeUsers = Number(studentFree?.users || 0);
  const freeShare = totalBytes > 0 ? Math.round((freeBytes / totalBytes) * 100) : 0;
  const periodLabel = PERIOD_OPTIONS.find((o) => o.key === period)?.label ?? "Today";

  const activeCount = (cat: string) =>
    connected.filter((s) => (s.category || "PAID_CUSTOMER") === cat).length;

  const policyFor = (cat: string) => {
    if (cat === "STAFF") {
      if (settings?.staffEnabled === false) return "Paused";
      return `${settings?.staffRateLimit || "No speed limit"} · ${formatCapMb(settings?.staffDailyDataCapMb)}/day`;
    }
    if (cat === "VISITOR") {
      if (!settings?.visitorsEnabled) return "Switched off";
      return `${settings?.visitorRateLimit || "No speed limit"} · ${formatCapMb(settings?.visitorDataCapMb)}/pass`;
    }
    return "Paid package rules";
  };

  return (
    <Card
      title="Bandwidth & data usage by school group"
      description={`Compare how much internet Paid Students, Free Students, Free Staff, Free Visitors, and Walk-in Customers consume (${periodLabel.toLowerCase()}).`}
      action={<Segmented label="School bandwidth period" value={period} onChange={onPeriod} options={[...PERIOD_OPTIONS]} />}
    >
      <div className={`space-y-5 transition-opacity ${loading && usage ? "opacity-60" : ""}`}>
        {freeBytes > 0 && freeShare >= 35 && (
          <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            <WarningCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">
                Free groups (Staff &amp; Visitors) consumed {bytes(freeBytes)} ({freeShare}% of total school bandwidth) {periodLabel.toLowerCase()}.
              </p>
              <p className="mt-0.5 opacity-90">
                If free usage is slowing down paid students or eating up your ISP link, lower the Staff/Visitor speed limit or set a daily data cap below.
              </p>
            </div>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-5">
            <DonutChart
              label={`School bandwidth by group, ${periodLabel}`}
              centerLabel={periodLabel}
              centerValue={bytes(totalBytes)}
              format={(v) => bytes(v)}
              segments={categories.map((c) => ({
                key: c.category,
                label: c.label,
                value: Number(c.totalBytes || 0),
                color: CAT_COLOR[c.category],
                badge: c.free ? "Free" : "Paid",
                sublabel: `${c.users} user${c.users === 1 ? "" : "s"} · ${activeCount(c.category)} online now`,
              }))}
            />
          </div>

          <div className="space-y-3 lg:col-span-7">
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-[var(--border)] bg-[var(--subtle)] p-3 text-center sm:grid-cols-4 sm:text-left">
              <div>
                <p className="text-[11px] text-[var(--fg-muted)]">Total school data ({periodLabel.toLowerCase()})</p>
                <p className="num mt-0.5 text-sm font-semibold text-[var(--fg)]">{bytes(totalBytes)}</p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--fg-muted)]">Paid usage (Students &amp; Buyers)</p>
                <p className="num mt-0.5 text-sm font-semibold text-emerald-700">{bytes(paidBytes)}</p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--fg-muted)]">Free usage (Staff &amp; Visitors)</p>
                <p className="num mt-0.5 text-sm font-semibold text-[var(--accent-text)]">
                  {bytes(freeBytes)} <span className="text-xs font-normal text-[var(--fg-muted)]">({freeShare}%)</span>
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--fg-muted)]">Free student study data</p>
                <p className="num mt-0.5 text-sm font-semibold text-emerald-700">{bytes(studentFreeBytes)}</p>
                <p className="text-[10px] text-[var(--fg-muted)]">
                  {studentFreeUsers} student{studentFreeUsers === 1 ? "" : "s"} · {activeCount("STUDENT_FREE")} online
                </p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border)] bg-[var(--subtle)] text-[var(--fg-muted)]">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-medium">Group</th>
                    <th scope="col" className="px-2 py-2 text-right font-medium">Online</th>
                    <th scope="col" className="px-2 py-2 text-right font-medium">Download / Upload</th>
                    <th scope="col" className="hidden px-2 py-2 text-right font-medium sm:table-cell">Avg / user</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">Total &amp; Policy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-soft)]">
                  {categories.map((c) => {
                    const avg = c.users > 0 ? Math.round(c.totalBytes / c.users) : 0;
                    const pct = totalBytes > 0 ? Math.round((c.totalBytes / totalBytes) * 100) : 0;
                    return (
                      <tr key={c.category} className="hover:bg-[var(--subtle)]">
                        <td className="px-3 py-2.5">
                          <span className="flex items-center gap-2 font-medium text-[var(--fg)]">
                            <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: CAT_COLOR[c.category] }} />
                            {c.label}
                          </span>
                          <span className="mt-0.5 block pl-4 text-[11px] text-[var(--fg-muted)]">
                            {c.free ? "Free school access" : "Paid access"} · {c.users} active in period
                          </span>
                        </td>
                        <td className="num px-2 py-2.5 text-right font-medium text-[var(--fg)]">
                          {activeCount(c.category)}
                        </td>
                        <td className="num px-2 py-2.5 text-right text-[var(--fg-muted)]">
                          ↓ {bytes(c.downBytes)}
                          <span className="block">↑ {bytes(c.upBytes)}</span>
                        </td>
                        <td className="num hidden px-2 py-2.5 text-right text-[var(--fg-body)] sm:table-cell">
                          {c.users > 0 ? bytes(avg) : "—"}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <span className="num block font-semibold text-[var(--fg)]">
                            {bytes(c.totalBytes)} <span className="font-normal text-[var(--fg-muted)]">({pct}%)</span>
                          </span>
                          <span className="block text-[11px] text-[var(--fg-muted)]">{policyFor(c.category)}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}

function SettingsCard({ settings, onSaved }: { settings: Settings; onSaved: () => void }) {
  const toast = useToast();
  const [studentFreeEnabled, setStudentFreeEnabled] = useState(Boolean(settings.studentFreeEnabled));
  const [studentFreeMb, setStudentFreeMb] = useState(
    settings.studentDailyFreeMb && settings.studentDailyFreeMb > 0 ? String(settings.studentDailyFreeMb) : "100"
  );
  const [studentFreeRate, setStudentFreeRate] = useState(settings.studentFreeRateLimit ?? "2M/2M");
  const [studentAllowedSites, setStudentAllowedSites] = useState(settings.studentAllowedSites ?? "");

  const [staffEnabled, setStaffEnabled] = useState(settings.staffEnabled !== false);
  const [staffRate, setStaffRate] = useState(settings.staffRateLimit ?? "");
  const [staffCapMb, setStaffCapMb] = useState(
    settings.staffDailyDataCapMb && settings.staffDailyDataCapMb > 0 ? String(settings.staffDailyDataCapMb) : ""
  );
  const [staffSiteMode, setStaffSiteMode] = useState<"ALL" | "ALLOW_LIST" | "BLOCK_LIST">(
    settings.staffSiteMode === "ALLOW_LIST" || settings.staffSiteMode === "BLOCK_LIST"
      ? settings.staffSiteMode
      : "ALL"
  );
  const [staffSiteRules, setStaffSiteRules] = useState(settings.staffSiteRules ?? "");

  const [visitors, setVisitors] = useState(settings.visitorsEnabled);
  const [visitorDailyPasses, setVisitorDailyPasses] = useState(String(settings.visitorDailyCap || 20));
  const [visitorRate, setVisitorRate] = useState(settings.visitorRateLimit ?? "");
  const [visitorCapMb, setVisitorCapMb] = useState(
    settings.visitorDataCapMb && settings.visitorDataCapMb > 0 ? String(settings.visitorDataCapMb) : ""
  );
  const [tethering, setTethering] = useState<"OFF" | "LOG" | "BLOCK">(
    settings.tetheringProtection === "OFF" || settings.tetheringProtection === "LOG"
      ? settings.tetheringProtection
      : "BLOCK"
  );
  const [applyNow, setApplyNow] = useState(true);
  const [busy, setBusy] = useState(false);

  const studentSiteTokens = parseSiteTokens(studentAllowedSites);
  const staffSiteTokens = parseSiteTokens(staffSiteRules);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.put("/api/school/settings", {
        studentFreeEnabled,
        studentDailyFreeMb: studentFreeEnabled && studentFreeMb.trim() ? Number(studentFreeMb) : 0,
        studentFreeRateLimit: studentFreeRate.trim(),
        studentAllowedSites: studentAllowedSites.trim(),
        staffEnabled,
        staffRateLimit: staffRate.trim(),
        staffDailyDataCapMb: staffCapMb.trim() ? Number(staffCapMb) : 0,
        staffSiteMode,
        staffSiteRules: staffSiteRules.trim(),
        visitorsEnabled: visitors,
        visitorDailyCap: Number(visitorDailyPasses) || 0,
        visitorRateLimit: visitorRate.trim(),
        visitorDataCapMb: visitorCapMb.trim() ? Number(visitorCapMb) : 0,
        tetheringProtection: tethering,
        applyImmediately: applyNow,
      });
      toast(
        "success",
        applyNow
          ? "Saved and applied to active school sessions and router filters."
          : "Saved. New rules will apply as students, staff and visitors sign in."
      );
      onSaved();
    } catch (err) {
      toast("error", message(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title="Free access, website filtering & bandwidth controls"
      description="Control daily free study MBs & allowed websites for students, staff free WiFi & allowed/blocked apps, visitor passes, and hotspot sharing."
    >
      <form onSubmit={save} className="space-y-6">
        <nav aria-label="Settings sections" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {[
            ["settings-study", "Student study data"],
            ["settings-staff", "Staff WiFi"],
            ["settings-visitors", "Visitor passes"],
            ["settings-hotspot", "Hotspot sharing"],
          ].map(([id, name]) => (
            <button
              key={id}
              type="button"
              onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" })}
              className="whitespace-nowrap rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--fg-body)] transition hover:border-[var(--accent)] hover:text-[var(--fg)]"
            >
              {name}
            </button>
          ))}
        </nav>
        {/* 1. Student Daily Free Study Data + Allowed Study Websites */}
        <div id="settings-study" className="space-y-4 scroll-mt-4 rounded-xl border border-[var(--border)] bg-[var(--subtle)] p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[var(--fg)]">
                1. Student Daily Free Study Data (Restricted Websites)
              </h3>
              <p className="text-xs text-[var(--fg-muted)]">
                When a student signs in without a paid package, let them choose between buying a full-internet package or using daily free MBs restricted to approved study websites.
              </p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--fg)]">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={studentFreeEnabled}
                onChange={(e) => setStudentFreeEnabled(e.target.checked)}
              />
              {studentFreeEnabled ? "Daily free study MBs enabled" : "Paid packages only"}
            </label>
          </div>

          {studentFreeEnabled ? (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="student-free-mb" className={label}>
                    Free daily study data per student (MB / day)
                  </label>
                  <input
                    id="student-free-mb"
                    type="number"
                    min={1}
                    max={100000}
                    required
                    value={studentFreeMb}
                    onChange={(e) => setStudentFreeMb(e.target.value)}
                    placeholder="e.g. 100"
                    className={field}
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {STUDENT_FREE_MB_PRESETS.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => setStudentFreeMb(p.value)}
                        className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                          studentFreeMb.trim() === p.value
                            ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--accent-text)]"
                            : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <p className={hint}>Resets every midnight. Buying any paid package upgrades the student to full internet immediately.</p>
                </div>

                <div>
                  <label htmlFor="student-free-rate" className={label}>
                    Free study data speed limit
                  </label>
                  <input
                    id="student-free-rate"
                    maxLength={30}
                    value={studentFreeRate}
                    onChange={(e) => setStudentFreeRate(e.target.value)}
                    placeholder="e.g. 2M/2M"
                    className={field}
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {SPEED_PRESETS.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => setStudentFreeRate(p.value)}
                        className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                          studentFreeRate.trim().toUpperCase() === p.value
                            ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--accent-text)]"
                            : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <p className={hint}>Speed limit while a student is using their free daily study data.</p>
                </div>
              </div>

              <div>
                <label htmlFor="student-allowed-sites" className={label}>
                  Allowed websites on Student Free Data (Strict Whitelist)
                </label>
                <input
                  id="student-allowed-sites"
                  maxLength={2000}
                  value={studentAllowedSites}
                  onChange={(e) => setStudentAllowedSites(e.target.value)}
                  placeholder="e.g. elearning.school.ac.ug, portal.school.ac.ug, @wikipedia, @scholar"
                  className={field}
                />
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-[var(--fg-muted)]">Quick toggle study platforms:</span>
                  {STUDY_SITE_PRESETS.map((p) => {
                    const active = studentSiteTokens.includes(p.token);
                    return (
                      <button
                        key={p.token}
                        type="button"
                        onClick={() => setStudentAllowedSites(toggleSiteToken(studentAllowedSites, p.token))}
                        className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                          active
                            ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--accent-text)]"
                            : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                        }`}
                      >
                        {active ? "✓ " : "+ "}
                        {p.label}
                      </button>
                    );
                  })}
                </div>
                <p className={hint}>
                  When listed, students on free daily data can ONLY open these domains (plus the payment portal to buy a full package). All other sites and apps are blocked on the router.
                </p>
              </div>
            </div>
          ) : (
            <p className="text-xs text-[var(--fg-muted)]">
              Students go straight to buying a paid package after verifying their Registration Number &amp; PIN.
            </p>
          )}
        </div>

        {/* 2. Staff Controls Section + Website & App Access Policy */}
        <div id="settings-staff" className="space-y-4 scroll-mt-4 rounded-xl border border-[var(--border)] bg-[var(--subtle)] p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[var(--fg)]">2. School Staff Free WiFi &amp; App Filtering</h3>
              <p className="text-xs text-[var(--fg-muted)]">
                Staff sign in once with their Staff ID and PIN and reconnect automatically for their active period. Control their speed, daily MB cap, and which apps/websites they can access.
              </p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--fg)]">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={staffEnabled}
                onChange={(e) => setStaffEnabled(e.target.checked)}
              />
              {staffEnabled ? "Staff WiFi enabled" : "Paused"}
            </label>
          </div>

          {staffEnabled ? (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="staff-rate" className={label}>
                    Staff speed limit (Download / Upload)
                  </label>
                  <input
                    id="staff-rate"
                    maxLength={30}
                    value={staffRate}
                    onChange={(e) => setStaffRate(e.target.value)}
                    placeholder="Unlimited (or e.g. 5M/5M)"
                    className={field}
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {SPEED_PRESETS.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => setStaffRate(p.value)}
                        className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                          staffRate.trim().toUpperCase() === p.value
                            ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--accent-text)]"
                            : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <p className={hint}>Prevents one staff laptop from hogging the whole school link.</p>
                </div>

                <div>
                  <label htmlFor="staff-data-cap" className={label}>
                    Staff daily data cap (MB per staff member / day)
                  </label>
                  <input
                    id="staff-data-cap"
                    type="number"
                    min={0}
                    max={1000000}
                    value={staffCapMb}
                    onChange={(e) => setStaffCapMb(e.target.value)}
                    placeholder="Unlimited (leave empty)"
                    className={field}
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {STAFF_CAP_PRESETS.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => setStaffCapMb(p.value)}
                        className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                          staffCapMb.trim() === p.value
                            ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--accent-text)]"
                            : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <p className={hint}>Once a staff member reaches this MB limit today, their free session pauses until tomorrow.</p>
                </div>
              </div>

              <div className="space-y-3 border-t border-[var(--border)] pt-3">
                <div>
                  <span className={label}>Staff website &amp; app access policy</span>
                  <div className="mt-1.5 grid gap-2 sm:grid-cols-3">
                    {[
                      {
                        key: "ALL" as const,
                        title: "Allow All Websites",
                        desc: "Staff can browse any website or app within their speed & daily MB cap.",
                      },
                      {
                        key: "ALLOW_LIST" as const,
                        title: "Allow ONLY Selected Apps & Sites",
                        desc: "Staff can ONLY access the apps and domains you select below; everything else is blocked.",
                      },
                      {
                        key: "BLOCK_LIST" as const,
                        title: "Block Selected Apps & Sites",
                        desc: "Staff can use the full internet EXCEPT the high-bandwidth apps or sites you select below.",
                      },
                    ].map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setStaffSiteMode(opt.key)}
                        className={`rounded-lg border p-2.5 text-left transition-colors ${
                          staffSiteMode === opt.key
                            ? "border-[var(--primary)] bg-[var(--primary-soft)]"
                            : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--fg-muted)]"
                        }`}
                      >
                        <span className="block text-xs font-semibold text-[var(--fg)]">{opt.title}</span>
                        <span className="mt-0.5 block text-[11px] text-[var(--fg-muted)]">{opt.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {staffSiteMode !== "ALL" && (
                  <div>
                    <label htmlFor="staff-site-rules" className={label}>
                      {staffSiteMode === "ALLOW_LIST"
                        ? "Apps & domains staff are ALLOWED to use"
                        : "Apps & domains BLOCKED on staff WiFi"}
                    </label>
                    <div className="mb-2 flex flex-wrap gap-1.5">
                      {STAFF_APP_PRESETS.map((app) => {
                        const active = staffSiteTokens.includes(app.token);
                        return (
                          <button
                            key={app.token}
                            type="button"
                            onClick={() => setStaffSiteRules(toggleSiteToken(staffSiteRules, app.token))}
                            className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                              active
                                ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--accent-text)]"
                                : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                            }`}
                          >
                            {active ? "✓ " : "+ "}
                            {app.label}
                          </button>
                        );
                      })}
                    </div>
                    <input
                      id="staff-site-rules"
                      maxLength={2000}
                      value={staffSiteRules}
                      onChange={(e) => setStaffSiteRules(e.target.value)}
                      placeholder="Click apps above or add custom domains e.g. @whatsapp, @youtube, @chatgpt, elearning.school.ac.ug"
                      className={field}
                    />
                    <p className={hint}>
                      {staffSiteMode === "ALLOW_LIST"
                        ? "Only these apps and domains will work on Staff WiFi. Everything else, including Google search, news and banking, is blocked. To stop just a few apps (like TikTok), choose \"Block Selected Apps & Sites\" instead."
                        : "Selected apps and custom domains listed above will be blocked on Staff WiFi by the MikroTik router."}
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Free staff WiFi is paused. Saving will disconnect any active free staff sessions until you re-enable it.
            </p>
          )}
        </div>

        {/* 3. Visitor Pass Controls Section */}
        <div id="settings-visitors" className="space-y-4 scroll-mt-4 rounded-xl border border-[var(--border)] bg-[var(--subtle)] p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[var(--fg)]">3. School Visitor Passes</h3>
              <p className="text-xs text-[var(--fg-muted)]">
                Short-term passes issued by the school&apos;s IT officer for guests.
              </p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--fg)]">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={visitors}
                onChange={(e) => setVisitors(e.target.checked)}
              />
              {visitors ? "Visitor passes enabled" : "Switched off"}
            </label>
          </div>

          {visitors ? (
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="visitor-cap" className={label}>
                  Max passes per day
                </label>
                <input
                  id="visitor-cap"
                  type="number"
                  min={1}
                  max={1000}
                  required
                  value={visitorDailyPasses}
                  onChange={(e) => setVisitorDailyPasses(e.target.value)}
                  className={field}
                />
                <p className={hint}>How many visitor passes IT can issue each day.</p>
              </div>

              <div>
                <label htmlFor="visitor-rate" className={label}>
                  Visitor speed limit
                </label>
                <input
                  id="visitor-rate"
                  maxLength={30}
                  value={visitorRate}
                  onChange={(e) => setVisitorRate(e.target.value)}
                  placeholder="Unlimited (or e.g. 2M/2M)"
                  className={field}
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {SPEED_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setVisitorRate(p.value)}
                      className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                        visitorRate.trim().toUpperCase() === p.value
                          ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--accent-text)]"
                          : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <p className={hint}>Speed cap for each connected visitor.</p>
              </div>

              <div>
                <label htmlFor="visitor-data-cap" className={label}>
                  Visitor data cap (MB per pass)
                </label>
                <input
                  id="visitor-data-cap"
                  type="number"
                  min={0}
                  max={1000000}
                  value={visitorCapMb}
                  onChange={(e) => setVisitorCapMb(e.target.value)}
                  placeholder="Unlimited (leave empty)"
                  className={field}
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {VISITOR_CAP_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setVisitorCapMb(p.value)}
                      className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                        visitorCapMb.trim() === p.value
                          ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--accent-text)]"
                          : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <p className={hint}>Total MB a visitor pass may use before expiring.</p>
              </div>
            </div>
          ) : (
            <p className="text-xs text-[var(--fg-muted)]">
              When switched off, the school&apos;s IT staff cannot create visitor passes and the &ldquo;I&apos;m a visitor&rdquo; button is hidden on the captive portal.
            </p>
          )}
        </div>

        {/* 4. Anti-Hotspot / Anti-Tethering Protection Section */}
        <div id="settings-hotspot" className="space-y-3 scroll-mt-4 rounded-xl border border-[var(--border)] bg-[var(--subtle)] p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[var(--fg)]">
                4. Block Hotspot &amp; Tethering Sharing
              </h3>
              <p className="text-xs text-[var(--fg-muted)]">
                Prevent a connected phone or laptop from turning on Mobile Hotspot or USB/WiFi sharing to give free internet to other devices.
              </p>
            </div>
            <Badge tone={tethering === "BLOCK" ? "green" : tethering === "LOG" ? "amber" : "slate"} dot>
              {tethering === "BLOCK" ? "Hotspot sharing blocked" : tethering === "LOG" ? "Detect & log only" : "Sharing allowed"}
            </Badge>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-3">
            {[
              {
                key: "BLOCK" as const,
                title: "Block Hotspot Sharing (Recommended)",
                desc: "Locks packet TTL=1 to devices and drops tethered Android/iOS/Windows hotspot traffic.",
              },
              {
                key: "LOG" as const,
                title: "Detect & Log Only",
                desc: "Logs hotspot sharing attempts on the router without dropping packets.",
              },
              {
                key: "OFF" as const,
                title: "Allow Hotspot Sharing",
                desc: "No tethering filter or TTL lock on the school router.",
              },
            ].map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setTethering(opt.key)}
                className={`rounded-lg border p-3 text-left transition-colors ${
                  tethering === opt.key
                    ? "border-[var(--primary)] bg-[var(--primary-soft)]"
                    : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--fg-muted)]"
                }`}
              >
                <span className="block text-xs font-semibold text-[var(--fg)]">{opt.title}</span>
                <span className="mt-1 block text-[11px] text-[var(--fg-muted)]">{opt.desc}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Stays in view while scrolling the long form, so saving never means scrolling to the end. */}
        <div data-sticky-actions="" className="sticky bottom-0 z-10 -mx-5 -mb-5 flex flex-col gap-3 rounded-b-xl border-t border-[var(--border)] bg-[var(--surface)]/95 px-5 py-3.5 backdrop-blur sm:flex-row sm:items-center sm:justify-between">
          <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[var(--fg-body)]">
            <input
              type="checkbox"
              className="h-4 w-4"
              checked={applyNow}
              onChange={(e) => setApplyNow(e.target.checked)}
            />
            <span>Apply new limits &amp; website filters immediately to connected devices and routers</span>
          </label>
          <button type="submit" disabled={busy} className={button}>
            {busy ? "Saving…" : "Save & apply controls"}
          </button>
        </div>
      </form>
    </Card>
  );
}

/**
 * The people who run the school's identity dashboard. The owner can pause one at any time: they are signed out
 * at once and can't sign in again until restored. They never see money either way.
 */
function ItAccountsCard({ accounts, loading, now, onChanged }: { accounts?: ItAccount[]; loading: boolean; now: number; onChanged: () => void }) {
  const toast = useToast();
  const { confirm, dialog } = useConfirmDialog();
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"ADMIN" | "HELPDESK">("ADMIN");
  const [created, setCreated] = useState<{ fullName: string; temporaryPassword: string } | null>(null);
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { data } = await api.post<{ admin?: { fullName?: string }; temporaryPassword?: string }>(
        "/api/school/it-accounts",
        { email: email.trim(), fullName: fullName.trim(), role },
      );
      setCreated({ fullName: data.admin?.fullName || fullName.trim(), temporaryPassword: data.temporaryPassword || "" });
      setAdding(false);
      setFullName(""); setEmail(""); setRole("ADMIN");
      onChanged();
    } catch (err) {
      toast("error", message(err));
    } finally {
      setSaving(false);
    }
  };
  const setBlocked = async (account: ItAccount, blocked: boolean) => {
    setBusy(account.id);
    try {
      await api.post(`/api/school/it-accounts/${account.id}/access`, { blocked });
      toast("success", blocked ? `${account.fullName} is signed out and can't sign in.` : `${account.fullName} can sign in again.`);
      onChanged();
    } catch (err) {
      toast("error", message(err));
    } finally {
      setBusy(null);
    }
  };
  const pause = (account: ItAccount) => confirm({
    title: `Block ${account.fullName}?`,
    body: "They are signed out of the school identity dashboard straight away and can't sign in until you allow them again. Students, staff and visitors stay connected.",
    confirmLabel: "Block access",
    onConfirm: () => setBlocked(account, true),
  });
  const list = accounts ?? [];
  return (
    <Card title="School IT accounts" description="Who can sign in to the school identity dashboard." bodyClassName="">
      {loading && !accounts ? (
        <p className="px-5 py-4 text-sm text-[var(--fg-muted)]">Loading…</p>
      ) : list.length === 0 ? (
        <p className="px-5 py-4 text-sm text-[var(--fg-muted)]">No IT accounts yet.</p>
      ) : (
        <ul className="divide-y divide-[var(--border-soft)]">
          {list.map((account) => {
            const blocked = !!account.ownerBlocked;
            return (
              <li key={account.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-medium text-[var(--fg)]">{account.fullName}</span>
                    {blocked ? <Badge tone="red" dot>Blocked</Badge> : !account.active ? <Badge tone="slate" dot>Disabled</Badge> : <Badge tone="green" dot>Allowed</Badge>}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-[var(--fg-muted)]">
                    {account.email} · {account.twoStepMethod ? <><ShieldCheck className="inline h-3 w-3" /> two-step on</> : "two-step off"}
                    {account.lastSignInAt ? ` · signed in ${relativeTime(account.lastSignInAt, now)}` : " · never signed in"}
                  </p>
                </div>
                {blocked ? (
                  <button type="button" disabled={busy === account.id} onClick={() => setBlocked(account, false)} className={buttonGhost}>
                    <CheckCircle className="h-4 w-4" />
                    Allow
                  </button>
                ) : (
                  <button type="button" disabled={busy === account.id || !account.active} onClick={() => pause(account)} className={buttonGhost}>
                    <Lock className="h-4 w-4" />
                    Block
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {created && (
        <div className="mx-5 mb-4 rounded-lg border border-[var(--status-good)]/40 bg-[var(--status-good)]/10 p-4">
          <p className="text-sm font-medium text-[var(--fg)]">{created.fullName} is added.</p>
          <p className="mt-1 text-xs text-[var(--fg-muted)]">
            Give them this one-time password now — it is only shown once. They will set their own password at first sign-in.
          </p>
          <div className="mt-2 flex items-center gap-2">
            <code className="rounded bg-[var(--surface-2)] px-2 py-1 font-mono text-sm text-[var(--fg)]">{created.temporaryPassword}</code>
            <button
              type="button"
              className={buttonGhost}
              onClick={() => { navigator.clipboard?.writeText(created.temporaryPassword); toast("success", "Copied."); }}
            >
              <Copy className="h-4 w-4" />
              Copy
            </button>
            <button type="button" className={buttonGhost} onClick={() => setCreated(null)}>Done</button>
          </div>
        </div>
      )}
      {!adding ? (
        <div className="border-t border-[var(--border-soft)] px-5 py-3.5">
          <button type="button" className={buttonGhost} onClick={() => setAdding(true)}>
            <UserPlus className="h-4 w-4" />
            Add IT account
          </button>
        </div>
      ) : (
        <form onSubmit={add} className="space-y-3 border-t border-[var(--border-soft)] px-5 py-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={label}>Full name</label>
              <input className={field} value={fullName} onChange={(e) => setFullName(e.target.value)} required maxLength={200} placeholder="e.g. Sarah Namono" />
            </div>
            <div>
              <label className={label}>Email</label>
              <input className={field} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} placeholder="they@school.ac.ug" />
            </div>
          </div>
          <div>
            <label className={label}>Role</label>
            <select className={field} value={role} onChange={(e) => setRole(e.target.value as "ADMIN" | "HELPDESK")}>
              <option value="ADMIN">Administrator — full control, can approve registrations</option>
              <option value="HELPDESK">Helpdesk — view people and registrations, cannot approve</option>
            </select>
          </div>
          <div className="flex items-center gap-2">
            <button type="submit" disabled={saving} className={button}>{saving ? "Adding…" : "Add IT account"}</button>
            <button type="button" className={buttonGhost} onClick={() => setAdding(false)}>Cancel</button>
          </div>
        </form>
      )}
      {dialog}
    </Card>
  );
}

/** Lets the owner give routers set up before schools got a larger network room for ~2,000 devices. */
function NetworkSizeCard() {
  const toast = useToast();
  const { confirm, dialog } = useConfirmDialog();
  const enlarge = () => confirm({
    title: "Enlarge the school network?",
    body: "Your routers will make room for about 2,000 devices instead of about 245. Connected devices may drop for up to a minute and then reconnect by themselves, so a quiet time such as the evening is best. Routers already enlarged are not affected.",
    confirmLabel: "Enlarge network",
    onConfirm: async () => {
      try {
        const { data } = await api.post<{ routers: number }>("/api/school/network/enlarge");
        toast("success", data.routers ? `Sent to ${data.routers} router${data.routers === 1 ? "" : "s"}. It applies within a minute while they are online.` : "No routers to update yet.");
      } catch (err) {
        toast("error", message(err));
      }
    },
  });
  return (
    <Card title="Network size" description="How many devices your school WiFi can hand out addresses to at once.">
      <p className="text-sm text-[var(--fg-body)]">
        School routers set up from now on hold about <strong>2,000 devices</strong>. Routers set up earlier hold about 245 until you enlarge them.
      </p>
      <p className={hint}>Large numbers of users also need a capable MikroTik (hEX S or better; RB5009 or CCR for big schools).</p>
      <button type="button" onClick={enlarge} className={`${buttonGhost} mt-4`}>
        <Users className="h-4 w-4" />
        Enlarge network to ~2,000 devices
      </button>
      {dialog}
    </Card>
  );
}

function ExceptionRow({ request, now, onDecided }: { request: StaffException; now: number; onDecided: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const decide = async (approve: boolean) => {
    setBusy(true);
    try {
      await api.post(`/api/school/staff-exceptions/${request.id}/decision`, { approve });
      toast(
        "success",
        approve ? `${request.fullName} can now be given free staff access.` : `Request for ${request.fullName} rejected.`
      );
      onDecided();
    } catch (err) {
      toast("error", message(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="space-y-2 px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-medium text-[var(--fg)]">{request.fullName}</span>
        <span className="text-xs text-[var(--fg-muted)]">
          {request.requestedBy} · {relativeTime(request.requestedAt, now)}
        </span>
      </div>
      <p className="text-xs text-[var(--fg-muted)]">ID numbers: {request.identifiers}</p>
      <p className="rounded-lg bg-[var(--subtle)] p-2.5 text-xs text-[var(--fg)]">&ldquo;{request.reason}&rdquo;</p>
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={() => decide(true)} className={button}>
          <CheckCircle className="h-4 w-4" />
          Approve
        </button>
        <button type="button" disabled={busy} onClick={() => decide(false)} className={buttonGhost}>
          <XCircle className="h-4 w-4" />
          Reject
        </button>
      </div>
    </li>
  );
}

/** Visitor passes: the owner can issue one (the code is shown once) and cancel unused or in-use passes. */
function VisitorPassesCard({ passes, loading, enabled, summary, now, onChanged }: {
  passes: VisitorPass[]; loading: boolean; enabled: boolean; summary: string; now: number; onChanged: () => void;
}) {
  const toast = useToast();
  const { confirm, dialog } = useConfirmDialog();
  const blank = { fullName: "", phone: "", reason: "", durationUnit: "HOURS", duration: "4" };
  const [form, setForm] = useState<typeof blank | null>(null);
  const [issued, setIssued] = useState<{ name: string; code: string; expiresAt: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const max = form?.durationUnit === "DAYS" ? 2 : 48;
  const duration = Number(form?.duration);
  const valid = !!form && !!form.fullName.trim() && !!form.phone.trim() && !!form.reason.trim() && Number.isInteger(duration) && duration >= 1 && duration <= max;

  const issue = async () => {
    if (!form) return;
    setBusy(true);
    try {
      const res = await api.post<{ code: string; pass: VisitorPass }>("/api/school/visitor-passes", {
        fullName: form.fullName.trim(), phone: form.phone.trim(), reason: form.reason.trim(), durationUnit: form.durationUnit, duration,
      });
      setForm(null);
      setIssued({ name: res.data.pass.fullName, code: res.data.code, expiresAt: res.data.pass.expiresAt });
      onChanged();
    } catch (err) {
      toast("error", message(err));
    } finally {
      setBusy(false);
    }
  };
  const cancel = (pass: VisitorPass) => confirm({
    title: `Cancel ${pass.fullName}'s pass?`,
    body: pass.status === "IN_USE" ? "The device using it is signed off the WiFi now, and the code stops working." : "The code stops working.",
    confirmLabel: "Cancel pass",
    onConfirm: async () => {
      try {
        await api.post(`/api/school/visitor-passes/${pass.id}/revoke`, {});
        toast("success", `${pass.fullName}'s pass is cancelled.`);
        onChanged();
      } catch (err) {
        toast("error", message(err));
      }
    },
  });

  return (
    <Card
      title="Visitor passes"
      description={enabled
        ? `Short-term WiFi for guests. Codes are shown only once, when a pass is issued. ${summary}.`
        : "Visitor passes are switched off. Turn them on under Settings → Visitor passes."}
      action={enabled ? (
        <button type="button" className={button} onClick={() => setForm(blank)}>
          <Ticket className="h-4 w-4" aria-hidden />
          Issue pass
        </button>
      ) : undefined}
      bodyClassName=""
    >
      {dialog}
      <Table
        bare
        rows={passes}
        loading={loading}
        rowKey={(p) => p.id}
        searchPlaceholder="Search visitor, phone or reason…"
        emptyIcon={<Ticket />}
        emptyTitle="No visitor passes yet"
        emptyDescription={enabled ? "Issue one above, or passes appear here as the school's IT office issues them." : "Switch visitors on to issue passes."}
        columns={[
          {
            label: "Visitor",
            render: (p) => (
              <span className="block min-w-0">
                <span className="block break-words font-medium text-[var(--fg)]">{p.fullName}</span>
                <span className="block break-words text-xs text-[var(--fg-muted)]">{p.phone} · {p.reason}</span>
                <span className="mt-0.5 block text-[11px] text-[var(--fg-muted)] md:hidden">by {p.issuedBy}</span>
              </span>
            ),
          },
          {
            label: "Issued by",
            hideBelow: "md",
            render: (p) => (
              <span className="text-xs">
                {p.issuedBy}
                <span className="block text-[var(--fg-muted)]">{relativeTime(p.issuedAt, now)}</span>
              </span>
            ),
          },
          {
            label: "Valid until",
            hideBelow: "sm",
            render: (p) => <span className="whitespace-nowrap text-xs">{new Date(p.expiresAt).toLocaleString()}</span>,
          },
          {
            label: "Status",
            render: (p) => (
              <Badge tone={PASS_TONE[p.status] ?? "slate"} dot>
                {humanize(p.status === "REVOKED" ? "CANCELLED" : p.status)}
              </Badge>
            ),
          },
          {
            label: "",
            className: "w-px text-right",
            render: (p) => (p.status === "UNUSED" || p.status === "IN_USE") && enabled ? (
              <ActionMenu ariaLabel={`Actions for ${p.fullName}'s pass`}>
                <ActionMenuItem icon={<XCircle size={14} />} label="Cancel pass" danger onClick={() => cancel(p)} />
              </ActionMenu>
            ) : null,
          },
        ]}
      />

      {form && (
        <Dialog title="Issue a visitor pass" description="The pass works on one device. It counts towards today's limit." onClose={() => !busy && setForm(null)}>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (valid) issue(); }}>
            <div>
              <label htmlFor="pass-name" className={label}>Visitor&apos;s name</label>
              <input id="pass-name" className={field} value={form.fullName} maxLength={200} autoFocus onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
            </div>
            <div>
              <label htmlFor="pass-phone" className={label}>Phone</label>
              <input id="pass-phone" className={field} type="tel" value={form.phone} maxLength={32} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
            <div>
              <label htmlFor="pass-reason" className={label}>Reason for visit</label>
              <input id="pass-reason" className={field} value={form.reason} maxLength={500} placeholder="e.g. Parents' meeting" onChange={(e) => setForm({ ...form, reason: e.target.value })} />
            </div>
            <div>
              <label htmlFor="pass-duration" className={label}>Valid for</label>
              <div className="flex items-center gap-2">
                <div className="w-24 shrink-0">
                  <input id="pass-duration" className={field} type="number" min={1} max={max} value={form.duration}
                    onChange={(e) => setForm({ ...form, duration: e.target.value })} />
                </div>
                <Segmented
                  label="Duration unit"
                  value={form.durationUnit}
                  onChange={(v) => setForm({ ...form, durationUnit: v, duration: v === "DAYS" && Number(form.duration) > 2 ? "1" : form.duration })}
                  options={[{ key: "HOURS", label: "Hours" }, { key: "DAYS", label: "Days" }]}
                />
              </div>
              <p className={hint}>Up to 48 hours or 2 days.</p>
            </div>
            <DialogActions busy={busy} disabled={!valid} submit="Issue pass" onCancel={() => setForm(null)} />
          </form>
        </Dialog>
      )}

      {issued && (
        <Dialog title={`Pass for ${issued.name}`} description="Give them this code now — it is only shown once." onClose={() => setIssued(null)}>
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-4 py-3">
              <code className="font-mono text-2xl tracking-[0.2em] text-[var(--fg)]">{issued.code}</code>
              <button type="button" className={buttonGhost} onClick={() => { navigator.clipboard?.writeText(issued.code); toast("success", "Copied."); }}>
                <Copy className="h-4 w-4" aria-hidden />
                Copy
              </button>
            </div>
            <p className="text-xs text-[var(--fg-muted)]">They enter it on the WiFi sign-in page. Valid until {new Date(issued.expiresAt).toLocaleString()}.</p>
            <div className="flex justify-end">
              <button type="button" className={button} onClick={() => setIssued(null)}>Done</button>
            </div>
          </div>
        </Dialog>
      )}
    </Card>
  );
}

type PersonAction = "date" | "group" | "number" | "details";

const STATUS_TONE: Record<string, "green" | "red" | "amber"> = { ACTIVE: "green", LOCKED: "red", EXPIRED: "red" };

function PeopleDirectoryCard() {
  const toast = useToast();
  const { confirm, dialog } = useConfirmDialog();
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<{ person: Person; action: PersonAction } | null>(null);
  const [staffId, setStaffId] = useState("");
  const [until, setUntil] = useState("");
  const [number, setNumber] = useState("");
  const [newPin, setNewPin] = useState<{ name: string; identifier: string; pin: string; added?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [adding, setAdding] = useState(false);
  const [newPerson, setNewPerson] = useState({ fullName: "", groupCode: "student", number: "", accessUntil: "", phone: "" });
  useEffect(() => {
    const t = setTimeout(() => { setQ(search.trim()); setPage(0); }, 300);
    return () => clearTimeout(t);
  }, [search]);
  const people = useApi<Page<Person>>(`/api/school/people?q=${encodeURIComponent(q)}&page=${page}`);
  const path = (person: Person, suffix: string) => `/api/school/people/${encodeURIComponent(person.id)}/${suffix}`;
  const regNumber = (person: Person) => person.identifiers.find((i) => i.type === "REG")?.raw;
  const isStaff = (person: Person) => person.category === "STAFF" || person.groupCode === "staff";

  const open = (person: Person, action: PersonAction) => {
    setEditing({ person, action });
    setStaffId("");
    setUntil(person.accessUntil ?? "");
    setNumber(regNumber(person) ?? "");
    setName(person.fullName);
    setPhone(person.phone ?? "");
  };
  const startAdding = () => { setNewPerson({ fullName: "", groupCode: "student", number: "", accessUntil: "", phone: "" }); setAdding(true); };
  const close = () => { if (!busy) setEditing(null); };

  /** Runs one owner action, then reloads the list. On failure the form stays open with the school system's reason. */
  const run = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await work();
      toast("success", done);
      setEditing(null);
      people.load();
    } catch (err) {
      toast("error", message(err));
    } finally {
      setBusy(false);
    }
  };

  const move = (person: Person, groupCode: string) => run(
    () => api.post(path(person, "group"), { groupCode, ...(staffId.trim() ? { staffId: staffId.trim() } : {}) }),
    `${person.fullName} moved to ${groupCode === "staff" ? "Staff" : "Students"}. Staff get free internet — they are never asked to pay.`,
  );
  const saveUntil = (person: Person) => run(
    () => api.patch(path(person, "access-until"), { accessUntil: until }),
    `${person.fullName}'s access now ends on ${schoolDate(until)}.`,
  );
  const saveNumber = (person: Person) => run(
    () => api.patch(path(person, "registration-number"), { registrationNumber: number.trim() }),
    `${person.fullName} now signs in with ${number.trim()}. Their PIN is unchanged; the old number no longer works.`,
  );
  const saveDetails = (person: Person) => run(
    () => api.patch(path(person, "details"), { fullName: name.trim(), phone: phone.trim() }),
    `${name.trim()}'s details are saved.`,
  );
  const addPerson = async () => {
    setBusy(true);
    try {
      const staffMember = newPerson.groupCode === "staff";
      const res = await api.post<{ pin: string; person: Person }>("/api/school/people", {
        fullName: newPerson.fullName.trim(),
        groupCode: newPerson.groupCode,
        number: newPerson.number.trim(),
        ...(newPerson.phone.trim() ? { phone: newPerson.phone.trim() } : {}),
        ...(!staffMember && newPerson.accessUntil ? { accessUntil: newPerson.accessUntil } : {}),
      });
      setAdding(false);
      setNewPin({ name: newPerson.fullName.trim(), identifier: newPerson.number.trim(), pin: res.data.pin, added: true });
      people.load();
    } catch (err) {
      toast("error", message(err));
    } finally {
      setBusy(false);
    }
  };
  const unlock = (person: Person) => run(
    () => api.post(path(person, "unlock"), {}),
    `${person.fullName} is unlocked and can sign in again.`,
  );
  const moveToStudents = (person: Person) => confirm({
    title: `Move ${person.fullName} to Students?`,
    body: "They lose free staff WiFi and are treated as a student from their next sign-in.",
    confirmLabel: "Move to students",
    onConfirm: () => move(person, "student"),
  });
  const resetPin = (person: Person) => confirm({
    title: `Give ${person.fullName} a new PIN?`,
    body: "Their current PIN stops working. You'll see a one-time PIN to hand to them; they choose their own PIN the next time they sign in.",
    confirmLabel: "Reset PIN",
    onConfirm: async () => {
      try {
        const res = await api.post<{ pin: string }>(path(person, "reset-pin"), {});
        setNewPin({ name: person.fullName, identifier: person.identifiers[0]?.raw ?? "", pin: res.data.pin });
        people.load();
      } catch (err) {
        toast("error", message(err));
      }
    },
  });
  const disconnect = (person: Person) => confirm({
    title: `Disconnect ${person.fullName}?`,
    body: "Their devices are signed off the WiFi now. They can sign in again straight away with their ID and PIN.",
    confirmLabel: "Disconnect",
    onConfirm: async () => {
      try {
        await api.post(path(person, "disconnect"), {});
        toast("success", `${person.fullName} is being disconnected.`);
      } catch (err) {
        toast("error", message(err));
      }
    },
  });

  const rows = people.data?.content ?? [];
  const total = people.data?.totalElements ?? 0;
  const editingPerson = editing?.person;
  return (
    <Card
      title="People"
      description="Every student and staff member at this school. When IT isn't around, fix sign-in problems here: a wrong registration number or graduation date, a forgotten PIN, a locked account, or a stuck device. Every change shows in the school's activity log under your name."
      action={
        <button type="button" onClick={startAdding} className={button}>
          <UserPlus className="h-4 w-4" aria-hidden />
          Add person
        </button>
      }
      bodyClassName=""
    >
      {dialog}
      <div className="border-b border-[var(--border)] p-4">
        <input
          className={field}
          placeholder="Search by name, registration number, staff ID or email…"
          aria-label="Search people"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <Table
        rows={rows}
        searchable={false}
        paginated={false}
        bare
        loading={people.loading && !people.data}
        rowKey={(p) => p.id}
        emptyIcon={<Users />}
        emptyTitle={q ? "Nobody matches that search" : "No people registered yet"}
        emptyDescription="Students and staff appear here once IT registers or approves them."
        columns={[
          {
            label: "Person",
            render: (p) => (
              <div className="min-w-0">
                <div className="break-words font-medium text-[var(--fg)]">{p.fullName}</div>
                {p.email && <div className="hidden break-all text-xs text-[var(--fg-muted)] sm:block">{p.email}</div>}
                {/* Phones and narrow tablets: the hidden columns' essentials, under the name. They wrap rather than widen the row. */}
                <div className="mt-0.5 break-all text-xs text-[var(--fg-muted)] md:hidden">{p.identifiers[0]?.raw}</div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--fg-muted)] sm:hidden">
                  <Badge tone={STATUS_TONE[p.effectiveStatus] ?? "amber"}>{humanize(p.effectiveStatus)}</Badge>
                  {p.accessUntil && <span>ends {schoolDate(p.accessUntil)}</span>}
                </div>
              </div>
            ),
          },
          {
            label: "ID number",
            hideBelow: "md",
            render: (p) => (
              <div className="text-xs">
                {p.identifiers.map((i) => (
                  <div key={i.type + i.raw} className="whitespace-nowrap">
                    <span className="text-[var(--fg-muted)]">{i.type === "STAFF" ? "Staff" : "Reg"}:</span> {i.raw}
                  </div>
                ))}
              </div>
            ),
          },
          {
            label: "Group",
            hideBelow: "lg",
            render: (p) => (
              <Badge tone={p.category === "STAFF" ? "green" : "blue"}>
                {p.category === "STAFF" ? "Staff · free WiFi" : p.groupName || p.groupCode}
              </Badge>
            ),
          },
          {
            label: "Status",
            hideBelow: "sm",
            render: (p) => <Badge tone={STATUS_TONE[p.effectiveStatus] ?? "amber"}>{humanize(p.effectiveStatus)}</Badge>,
          },
          {
            label: "Access ends",
            hideBelow: "sm",
            render: (p) => <span className="whitespace-nowrap text-xs">{p.accessUntil ? schoolDate(p.accessUntil) : "—"}</span>,
          },
          {
            label: "",
            className: "w-px text-right",
            render: (p) => {
              const staff = isStaff(p);
              const dateLabel = staff ? "Change end date" : "Change graduation date";
              return (
                <div className="flex items-center justify-end gap-1.5">
                  {/* Only the fix that's needed right now gets a button; everything else lives in the menu. */}
                  {p.effectiveStatus === "LOCKED" ? (
                    <button type="button" disabled={busy} onClick={() => unlock(p)} className={`${button} whitespace-nowrap`}>
                      <LockOpen className="h-4 w-4" aria-hidden />
                      Unlock
                    </button>
                  ) : p.effectiveStatus === "EXPIRED" ? (
                    <button type="button" disabled={busy} onClick={() => open(p, "date")} className={`${button} whitespace-nowrap`}
                      aria-label={staff ? `Renew ${p.fullName}` : `Fix graduation date for ${p.fullName}`}>
                      <CalendarClock className="h-4 w-4" aria-hidden />
                      {staff ? "Renew" : "Fix date"}
                    </button>
                  ) : null}
                  <ActionMenu ariaLabel={`Actions for ${p.fullName}`}>
                    <ActionMenuItem icon={<CalendarClock size={14} />} label={dateLabel} onClick={() => open(p, "date")} />
                    {!staff && regNumber(p) && <ActionMenuItem icon={<IdCard size={14} />} label="Change number" onClick={() => open(p, "number")} />}
                    <ActionMenuItem icon={<NotePencil size={14} />} label="Edit name & phone" onClick={() => open(p, "details")} />
                    <ActionMenuItem icon={<KeyRound size={14} />} label="Reset PIN" onClick={() => resetPin(p)} />
                    {p.effectiveStatus === "LOCKED" && <ActionMenuItem icon={<LockOpen size={14} />} label="Unlock" onClick={() => unlock(p)} />}
                    <ActionMenuItem icon={<ArrowLeftRight size={14} />} label={staff ? "Move to students" : "Move to staff"}
                      onClick={() => (staff ? moveToStudents(p) : open(p, "group"))} />
                    <ActionMenuItem icon={<Unplug size={14} />} label="Disconnect" danger onClick={() => disconnect(p)} />
                  </ActionMenu>
                </div>
              );
            },
          },
        ]}
      />

      {editing?.action === "date" && editingPerson && (
        <Dialog
          title={isStaff(editingPerson) ? `Change end date — ${editingPerson.fullName}` : `Change graduation date — ${editingPerson.fullName}`}
          description={isStaff(editingPerson)
            ? "Staff access lasts at most one year."
            : "Picked the wrong year when registering? Set the real date their course ends — they can sign in again straight away."}
          onClose={close}
        >
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (until) saveUntil(editingPerson); }}>
            <div>
              <label htmlFor="person-until" className={label}>{isStaff(editingPerson) ? "New end date" : "Graduation date"}</label>
              <input id="person-until" type="date" className={field} value={until} onChange={(e) => setUntil(e.target.value)} />
              {editingPerson.accessUntil && <p className={hint}>Currently {schoolDate(editingPerson.accessUntil)}.</p>}
            </div>
            <DialogActions busy={busy} disabled={!until || until === editingPerson.accessUntil} submit="Save date" onCancel={close} />
          </form>
        </Dialog>
      )}

      {editing?.action === "number" && editingPerson && (
        <Dialog title={`Change number — ${editingPerson.fullName}`} description="They keep the same PIN. The old number stops working." onClose={close}>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (number.trim() && number.trim() !== regNumber(editingPerson)) saveNumber(editingPerson); }}>
            <div>
              <label htmlFor="person-number" className={label}>Correct registration number</label>
              <input id="person-number" className={field} value={number} maxLength={128} autoComplete="off" onChange={(e) => setNumber(e.target.value)} />
              <p className={hint}>Currently {regNumber(editingPerson)}.</p>
            </div>
            <DialogActions busy={busy} disabled={!number.trim() || number.trim() === regNumber(editingPerson)} submit="Save number" onCancel={close} />
          </form>
        </Dialog>
      )}

      {editing?.action === "group" && editingPerson && (
        <Dialog title={`Move ${editingPerson.fullName} to Staff`} description="Staff get free internet and are never asked to pay." onClose={close}>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); move(editingPerson, "staff"); }}>
            {editingPerson.identifiers.some((i) => i.type === "STAFF") ? (
              <p className="text-sm text-[var(--fg-body)]">They already have a staff ID, so they can be moved straight away.</p>
            ) : (
              <div>
                <label htmlFor="person-staff-id" className={label}>Staff ID number</label>
                <input id="person-staff-id" className={field} placeholder="e.g. SNAHP/SF/02" value={staffId} onChange={(e) => setStaffId(e.target.value)} />
                <p className={hint}>Their registration number is removed; they sign in with this staff ID.</p>
              </div>
            )}
            <DialogActions busy={busy} submit="Make staff" onCancel={close}
              disabled={!editingPerson.identifiers.some((i) => i.type === "STAFF") && !staffId.trim()} />
          </form>
        </Dialog>
      )}

      {editing?.action === "details" && editingPerson && (
        <Dialog title={`Edit name & phone — ${editingPerson.fullName}`} onClose={close}>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (name.trim()) saveDetails(editingPerson); }}>
            <div>
              <label htmlFor="person-name" className={label}>Full name</label>
              <input id="person-name" className={field} value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <label htmlFor="person-phone" className={label}>Phone (optional)</label>
              <input id="person-phone" className={field} type="tel" value={phone} maxLength={32} onChange={(e) => setPhone(e.target.value)} placeholder="e.g. 0772 123456" />
              <p className={hint}>Leave empty to remove it.</p>
            </div>
            <DialogActions busy={busy} submit="Save" onCancel={close}
              disabled={!name.trim() || (name.trim() === editingPerson.fullName && phone.trim() === (editingPerson.phone ?? ""))} />
          </form>
        </Dialog>
      )}

      {adding && (
        <Dialog title="Add a person" description="For students or staff the IT office hasn't added yet. You'll get their first PIN to hand over." onClose={() => !busy && setAdding(false)}>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); addPerson(); }}>
            <div>
              <label htmlFor="add-name" className={label}>Full name</label>
              <input id="add-name" className={field} value={newPerson.fullName} maxLength={200} autoFocus
                onChange={(e) => setNewPerson({ ...newPerson, fullName: e.target.value })} />
            </div>
            <fieldset>
              <legend className={label}>Group</legend>
              <Segmented
                label="Group"
                value={newPerson.groupCode}
                onChange={(v) => setNewPerson({ ...newPerson, groupCode: v })}
                options={[{ key: "student", label: "Student" }, { key: "staff", label: "Staff" }]}
              />
            </fieldset>
            <div>
              <label htmlFor="add-number" className={label}>{newPerson.groupCode === "staff" ? "Staff ID number" : "Registration number"}</label>
              <input id="add-number" className={`${field} font-mono`} value={newPerson.number} maxLength={128} autoComplete="off"
                placeholder={newPerson.groupCode === "staff" ? "e.g. SNAHP/SF/02" : "e.g. SNAHP/2026/044"}
                onChange={(e) => setNewPerson({ ...newPerson, number: e.target.value })} />
              <p className={hint}>They sign in with this and their PIN.</p>
            </div>
            {newPerson.groupCode === "student" ? (
              <div>
                <label htmlFor="add-until" className={label}>Graduation date</label>
                <input id="add-until" type="date" className={field} value={newPerson.accessUntil}
                  onChange={(e) => setNewPerson({ ...newPerson, accessUntil: e.target.value })} />
                <p className={hint}>When their course ends; their WiFi access ends then.</p>
              </div>
            ) : (
              <p className={hint}>Staff get free WiFi for one year; renew it each year.</p>
            )}
            <div>
              <label htmlFor="add-phone" className={label}>Phone (optional)</label>
              <input id="add-phone" className={field} type="tel" value={newPerson.phone} maxLength={32}
                onChange={(e) => setNewPerson({ ...newPerson, phone: e.target.value })} />
            </div>
            <DialogActions busy={busy} submit="Add person" onCancel={() => setAdding(false)}
              disabled={!newPerson.fullName.trim() || !newPerson.number.trim() || (newPerson.groupCode === "student" && !newPerson.accessUntil)} />
          </form>
        </Dialog>
      )}

      {newPin && (
        <Dialog title={newPin.added ? `${newPin.name} is added` : `New PIN for ${newPin.name}`}
          description={newPin.added ? "Give them their first PIN now — it is only shown once." : "Give them this PIN now — it is only shown once."}
          onClose={() => setNewPin(null)}>
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-4 py-3">
              <code className="font-mono text-2xl tracking-[0.3em] text-[var(--fg)]">{newPin.pin}</code>
              <button type="button" className={buttonGhost} onClick={() => { navigator.clipboard?.writeText(newPin.pin); toast("success", "Copied."); }}>
                <Copy className="h-4 w-4" aria-hidden />
                Copy
              </button>
            </div>
            <p className="text-xs text-[var(--fg-muted)]">
              They sign in with {newPin.identifier || "their ID"} and this PIN, then choose their own.
            </p>
            <div className="flex justify-end">
              <button type="button" className={button} onClick={() => setNewPin(null)}>Done</button>
            </div>
          </div>
        </Dialog>
      )}

      {total > 20 && (
        <div className="flex items-center justify-between gap-3 border-t border-[var(--border)] p-4 text-sm text-[var(--fg-muted)]">
          <span>{total.toLocaleString()} people</span>
          <div className="flex gap-2">
            <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)} className={buttonGhost}>
              Previous
            </button>
            <button type="button" disabled={(page + 1) * 20 >= total} onClick={() => setPage(page + 1)} className={buttonGhost}>
              Next
            </button>
          </div>
        </div>
      )}
    </Card>
  );
}

function DialogActions({ busy, disabled, submit, onCancel }: { busy: boolean; disabled?: boolean; submit: string; onCancel: () => void }) {
  return (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <button type="button" disabled={busy} onClick={onCancel} className={buttonGhost}>Cancel</button>
      <button type="submit" disabled={busy || disabled} className={button}>{busy ? "Saving…" : submit}</button>
    </div>
  );
}
