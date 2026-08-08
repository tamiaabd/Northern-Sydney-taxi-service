"use client";

import * as Tabs from "@radix-ui/react-tabs";
import { httpsCallable } from "firebase/functions";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  Info,
  RefreshCw,
  X,
} from "lucide-react";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { getClientFunctions } from "@/lib/firebase";
import { cn } from "@/lib/utils";

type ScopeName = "allWebsite" | "taxiBookings";
type TrafficMode = "sources" | "campaigns" | "landingPages";
type SortDirection = "ascending" | "descending";

interface TrafficRow {
  key: string;
  name?: string;
  source?: string;
  campaign?: string;
  visits: number;
  starts: number;
  callClicks: number;
  requests: number;
  completedPayments: number;
  convertedSessions: number;
  conversion: number;
}

interface FunnelStage {
  key: string;
  label: string;
  count: number;
  dropOff: number;
  incompleteTracking: boolean;
}

interface ScopeReport {
  unique: {
    visits?: number;
    engagedSessions?: number;
    starts: number;
    callClickSessions: number;
    uniqueConvertedSessions: number;
  };
  operational: {
    totalRequests: number;
    totalOnlinePaymentStarts: number;
    totalPayToDriverSelections: number;
    totalCabchargeSelections: number;
    totalCompletedOnlinePayments: number;
    totalOnlinePaymentFailures: number;
    totalRefundedOnlinePayments: number;
    totalRefundEvents: number;
    totalRefundAmountCents: number;
  };
  attributed: {
    requests: number;
    completedPayments: number;
    requestCoverage: number;
  };
  rates: {
    visitToOnlineBookingRequest?: number;
    interestToStart?: number;
    startToOnlineBookingRequest?: number;
  };
  funnel: FunnelStage[];
  traffic: Record<TrafficMode, TrafficRow[]>;
  comparisons: {
    available: boolean;
    visits: number | null;
    starts: number | null;
    callClicks: number | null;
    conversion: number | null;
    totalRequests: number | null;
    completedPayments: number | null;
  };
}

interface DataQuality {
  status: "Healthy" | "Warning" | "Problem";
  limitedTraffic: boolean;
  rejectionRate: number;
  latestHeartbeat: string | null;
  lastIngestionSuccessAt: string | null;
  lastRollupSuccessAt: string | null;
  lastReportSuccessAt: string | null;
  lastRealEventAt: string | null;
  pendingAttributionCount: number;
  oldestPendingAttributionMinutes: number | null;
  advanced?: Record<string, boolean | number | string | null>;
}

interface AnalyticsReport {
  version: 2;
  timezone: "Australia/Sydney";
  range: { startDate: string; endDate: string; days: 7 | 30 | 90 };
  trackingDeployedAt: string;
  firstAcceptedEventAt: string | null;
  generatedAt: string;
  dataThrough: string | null;
  coverageWarnings: Array<{ code: string; message: string }>;
  allWebsite: ScopeReport;
  taxiBookings: ScopeReport;
  dataQuality: DataQuality;
  permissions: { technical: boolean };
}

interface RecentActivityResponse {
  events: Array<{ label: string; description: string; occurredAt: string }>;
  refreshedAt: string;
}

const explanations = {
  visits:
    "Unique consented website sessions whose first accepted website activity falls inside this date range.",
  engaged:
    "Unique consented sessions that performed a clear taxi-booking action. A homepage view alone does not count.",
  starts:
    "Sessions that made a meaningful committed booking-form change. Opening, focusing, or scrolling the form does not count.",
  calls:
    "Unique sessions that clicked a call button. A click does not prove the phone rang, connected, or was answered.",
  requests:
    "All server-confirmed online booking requests created during the selected operational date range, including requests that cannot be linked to analytics.",
  linked:
    "Server-confirmed results connected to valid consented analytics sessions. This may be lower than the operational total.",
  conversion:
    "Calculated only from consented attributable sessions and unique converted sessions. Raw operational booking totals are not used as the numerator.",
  payments:
    "All server-confirmed online payments captured during the selected operational date range. Attribution may belong to an earlier session cohort.",
  traffic:
    "These reports include consented attributable activity only, so totals may be smaller than operational business results.",
  quality:
    "Health is based on enabled state, heartbeat freshness, recent event volume, reporting progress, and the rolling 24-hour rejection rate.",
  funnel:
    "Each stage counts consented sessions independently. Missing browser events are not invented, and request creation remains authoritative.",
};

const dateFormatter = new Intl.DateTimeFormat("en-AU", {
  timeZone: "Australia/Sydney",
  dateStyle: "medium",
  timeStyle: "short",
});

function formatDateTime(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : dateFormatter.format(date);
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("en-AU").format(value);
}

function comparisonText(value: number | null, available = true) {
  if (!available || value === null) return null;
  if (value === 0) return "No change from the previous period";
  return `${Math.abs(value).toLocaleString("en-AU", { maximumFractionDigits: 1 })}% ${
    value > 0 ? "higher" : "lower"
  } than the previous period`;
}

function InfoButton({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
      if (event.key === "Tab") {
        event.preventDefault();
        closeRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={`About ${label}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-100 hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
      >
        <Info className="h-4 w-4" aria-hidden="true" />
      </button>
      {open &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] flex items-center justify-center bg-navy/30 p-4"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) {
                setOpen(false);
                triggerRef.current?.focus();
              }
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-auto rounded-md border border-slate-200 bg-white p-5 shadow-xl"
            >
              <div className="flex items-start justify-between gap-4">
                <h2 id={titleId} className="text-base font-bold text-navy">
                  {label}
                </h2>
                <button
                  ref={closeRef}
                  type="button"
                  aria-label="Close explanation"
                  onClick={() => {
                    setOpen(false);
                    triggerRef.current?.focus();
                  }}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <div className="mt-2 text-sm leading-6 text-slate-600">{children}</div>
            </section>
          </div>,
          document.body,
        )}
    </>
  );
}

interface MetricCardProps {
  title: string;
  value: string;
  explanation: string;
  comparison?: string | null;
  linked?: number;
  coverage?: number;
}

function MetricCard({
  title,
  value,
  explanation,
  comparison,
  linked,
  coverage,
}: MetricCardProps) {
  return (
    <article className="rounded-md border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex min-h-10 items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-600">{title}</h3>
        <InfoButton label={title}>{explanation}</InfoButton>
      </div>
      <p className="mt-2 text-3xl font-bold tracking-tight text-navy">{value}</p>
      {linked !== undefined && (
        <div className="mt-2 flex min-h-10 items-center gap-1 text-sm font-semibold text-slate-600">
          <span>Linked to analytics: {formatNumber(linked)}</span>
          <InfoButton label={`${title} linked to analytics`}>{explanations.linked}</InfoButton>
        </div>
      )}
      {coverage !== undefined && (
        <p className="text-xs text-slate-500">Attribution coverage: {coverage.toFixed(1)}%</p>
      )}
      {comparison && <p className="mt-2 text-xs font-semibold text-slate-500">{comparison}</p>}
    </article>
  );
}

function ScopeMetrics({ scope, report }: { scope: ScopeName; report: ScopeReport }) {
  const allWebsite = scope === "allWebsite";
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <MetricCard
        title={allWebsite ? "Website visits" : "Booking-engaged sessions"}
        value={formatNumber(
          allWebsite ? report.unique.visits ?? 0 : report.unique.engagedSessions ?? 0,
        )}
        explanation={allWebsite ? explanations.visits : explanations.engaged}
        comparison={comparisonText(report.comparisons.visits, report.comparisons.available)}
      />
      <MetricCard
        title="Unique form starts"
        value={formatNumber(report.unique.starts)}
        explanation={explanations.starts}
        comparison={comparisonText(report.comparisons.starts, report.comparisons.available)}
      />
      <MetricCard
        title={allWebsite ? "Unique call-click sessions" : "Taxi call-click sessions"}
        value={formatNumber(report.unique.callClickSessions)}
        explanation={explanations.calls}
        comparison={comparisonText(report.comparisons.callClicks, report.comparisons.available)}
      />
      <MetricCard
        title="Total booking requests"
        value={formatNumber(report.operational.totalRequests)}
        explanation={explanations.requests}
        linked={report.attributed.requests}
        coverage={report.attributed.requestCoverage}
        comparison={comparisonText(report.comparisons.totalRequests)}
      />
      <MetricCard
        title={
          allWebsite
            ? "Visit-to-online-booking-request conversion"
            : "Interest-to-start conversion"
        }
        value={`${(
          allWebsite
            ? report.rates.visitToOnlineBookingRequest ?? 0
            : report.rates.interestToStart ?? 0
        ).toFixed(1)}%`}
        explanation={explanations.conversion}
        comparison={comparisonText(report.comparisons.conversion, report.comparisons.available)}
      />
      {allWebsite ? (
        <MetricCard
          title="Completed online payments"
          value={formatNumber(report.operational.totalCompletedOnlinePayments)}
          explanation={explanations.payments}
          linked={report.attributed.completedPayments}
          comparison={comparisonText(report.comparisons.completedPayments)}
        />
      ) : (
        <MetricCard
          title="Start-to-online-booking-request conversion"
          value={`${(report.rates.startToOnlineBookingRequest ?? 0).toFixed(1)}%`}
          explanation={explanations.conversion}
        />
      )}
    </div>
  );
}

function TaxiSummary({ report }: { report: ScopeReport }) {
  return (
    <section className="rounded-md border border-slate-200 bg-white p-5">
      <div className="flex items-center gap-1">
        <h2 className="text-lg font-bold text-navy">Taxi Bookings summary</h2>
        <InfoButton label="Taxi Bookings summary">
          A compact view of consented taxi-booking engagement and authoritative requests.
        </InfoButton>
      </div>
      <dl className="mt-4 grid gap-3 sm:grid-cols-3">
        <SummaryValue label="Engaged sessions" value={report.unique.engagedSessions ?? 0} />
        <SummaryValue label="Form starts" value={report.unique.starts} />
        <SummaryValue label="Booking requests" value={report.operational.totalRequests} />
      </dl>
    </section>
  );
}

function SummaryValue({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md bg-slate-50 p-3">
      <dt className="text-xs font-bold uppercase text-slate-500">{label}</dt>
      <dd className="mt-1 text-xl font-bold text-navy">{formatNumber(value)}</dd>
    </div>
  );
}

function Funnel({ stages }: { stages: FunnelStage[] }) {
  const incomplete = stages.some((stage) => stage.incompleteTracking);
  return (
    <section className="rounded-md border border-slate-200 bg-white p-5">
      <div className="flex items-center gap-1">
        <h2 className="text-lg font-bold text-navy">Taxi booking funnel</h2>
        <InfoButton label="Taxi booking funnel">{explanations.funnel}</InfoButton>
      </div>
      {incomplete && (
        <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
          <strong>Incomplete tracking.</strong> Earlier browser activity may have been unavailable,
          even though later activity or an authoritative request was recorded.
        </div>
      )}
      <ol className="mt-4 space-y-2">
        {stages.map((stage, index) => (
          <li
            key={stage.key}
            className="grid gap-2 rounded-md border border-slate-200 p-3 sm:grid-cols-[2rem_1fr_auto] sm:items-center"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-navy text-sm font-bold text-white">
              {index + 1}
            </span>
            <div className="flex min-w-0 items-center gap-1">
              <span className="font-semibold text-navy">{stage.label}</span>
              <InfoButton label={stage.label}>
                This count is independently deduplicated by consented analytics session. Later
                stages do not fill in missing earlier stages. Drop-off is the previous stage minus
                this stage, with negative values shown as zero.
              </InfoButton>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-xl font-bold text-navy">{formatNumber(stage.count)}</p>
              {index > 0 && (
                <p className="text-xs text-slate-500">Drop-off: {formatNumber(stage.dropOff)}</p>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

const columnHelp: Record<string, string> = {
  name: "The fixed, privacy-safe source or landing-page category.",
  source: "The fixed source category retained separately from the campaign label.",
  campaign: "A canonical safe campaign label. Arbitrary campaign values are discarded.",
  visits: "Consented cohort sessions in this row.",
  starts: "Unique sessions in this row that meaningfully started the form.",
  callClicks: explanations.calls,
  requests: "Authoritative requests linked to consented sessions in this row.",
  completedPayments: "Captured online payments linked to consented sessions in this row.",
  conversion: explanations.conversion,
};

function TrafficTable({ report }: { report: ScopeReport }) {
  const [mode, setMode] = useState<TrafficMode>("sources");
  const [sort, setSort] = useState<{ key: keyof TrafficRow; direction: SortDirection }>({
    key: "requests",
    direction: "descending",
  });
  const rows = useMemo(() => {
    const next = [...report.traffic[mode]];
    return next.sort((first, second) => {
      const firstValue = first[sort.key] ?? "";
      const secondValue = second[sort.key] ?? "";
      const result =
        typeof firstValue === "number" && typeof secondValue === "number"
          ? firstValue - secondValue
          : String(firstValue).localeCompare(String(secondValue));
      return sort.direction === "ascending" ? result : -result;
    });
  }, [mode, report.traffic, sort]);
  const columns: Array<{ key: keyof TrafficRow; label: string }> = [
    ...(mode === "campaigns"
      ? ([
          { key: "source", label: "Source" },
          { key: "campaign", label: "Campaign" },
        ] as const)
      : ([{ key: "name", label: "Name" }] as const)),
    { key: "visits", label: "Visits" },
    { key: "starts", label: "Starts" },
    { key: "callClicks", label: "Call clicks" },
    { key: "requests", label: "Requests" },
    { key: "completedPayments", label: "Completed payments" },
    { key: "conversion", label: "Conversion" },
  ];

  function changeSort(key: keyof TrafficRow) {
    setSort((current) => ({
      key,
      direction:
        current.key === key && current.direction === "descending" ? "ascending" : "descending",
    }));
  }

  return (
    <section className="rounded-md border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <h2 className="text-lg font-bold text-navy">Traffic performance</h2>
          <InfoButton label="Traffic performance">{explanations.traffic}</InfoButton>
        </div>
        <div className="flex flex-wrap gap-1" aria-label="Traffic grouping">
          {(
            [
              ["sources", "Source"],
              ["campaigns", "Campaign"],
              ["landingPages", "Landing page"],
            ] as const
          ).map(([value, label]) => (
            <div key={value} className="flex items-center">
              <button
                type="button"
                aria-pressed={mode === value}
                onClick={() => setMode(value)}
                className={cn(
                  "h-10 rounded-md border px-3 text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold",
                  mode === value
                    ? "border-navy bg-navy text-white"
                    : "border-slate-200 bg-white text-slate-600",
                )}
              >
                {label}
              </button>
              <InfoButton label={`${label} grouping`}>
                {value === "sources"
                  ? "Compare fixed traffic-source categories."
                  : value === "campaigns"
                    ? "Compare canonical campaign labels while keeping Source separate."
                    : "Compare fixed landing-page categories without storing URLs or paths."}
              </InfoButton>
            </div>
          ))}
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="mt-5 rounded-md bg-slate-50 p-4 text-sm text-slate-600">
          No attributable traffic is available for this date range.
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200">
                {columns.map((column) => (
                  <th
                    key={column.key}
                    scope="col"
                    aria-sort={sort.key === column.key ? sort.direction : "none"}
                    className="px-2 py-2 font-bold text-slate-600"
                  >
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => changeSort(column.key)}
                        className="inline-flex min-h-10 items-center gap-1 rounded px-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                      >
                        {column.label}
                        {sort.key === column.key &&
                          (sort.direction === "ascending" ? (
                            <ChevronUp className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-4 w-4" aria-hidden="true" />
                          ))}
                      </button>
                      <InfoButton label={column.label}>{columnHelp[column.key]}</InfoButton>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key} className="border-b border-slate-100 last:border-0">
                  {columns.map((column) => {
                    const value = row[column.key];
                    return (
                      <td key={column.key} className="px-2 py-3 text-slate-700">
                        {column.key === "conversion"
                          ? `${Number(value).toFixed(1)}%`
                          : typeof value === "number"
                            ? formatNumber(value)
                            : value ?? "—"}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function RecentActivity({ scope }: { scope: ScopeName }) {
  const [expanded, setExpanded] = useState(false);
  const [activity, setActivity] = useState<RecentActivityResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const sequence = useRef(0);

  const load = useCallback(async () => {
    const requestSequence = ++sequence.current;
    setLoading(true);
    setError(false);
    try {
      const callable = httpsCallable<
        { scope: ScopeName; limit: number },
        RecentActivityResponse
      >(getClientFunctions(), "getRecentAnalyticsActivity");
      const response = await callable({ scope, limit: 25 });
      if (requestSequence === sequence.current) setActivity(response.data);
    } catch {
      if (requestSequence === sequence.current) setError(true);
    } finally {
      if (requestSequence === sequence.current) setLoading(false);
    }
  }, [scope]);

  useEffect(() => {
    if (!expanded || activity !== null || loading) return;
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [activity, expanded, load, loading]);

  return (
    <section className="rounded-md border border-slate-200 bg-white">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((value) => !value)}
        className="flex min-h-14 w-full items-center justify-between gap-4 px-5 py-3 text-left font-bold text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold"
      >
        <span>
          Recent Visitor Activity
          <span className="mt-0.5 block text-xs font-normal text-slate-500">
            Latest activity — not affected by the selected report date
          </span>
        </span>
        {expanded ? (
          <ChevronUp className="h-5 w-5" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-5 w-5" aria-hidden="true" />
        )}
      </button>
      {expanded && (
        <div className="border-t border-slate-200 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              Last refreshed at: {formatDateTime(activity?.refreshedAt ?? null)}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={load} disabled={loading}>
              <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} aria-hidden="true" />
              Refresh
            </Button>
          </div>
          {error ? (
            <div className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900">
              Recent activity could not be loaded. The main report is unaffected.
              <Button type="button" variant="outline" size="sm" className="ml-3" onClick={load}>
                Retry
              </Button>
            </div>
          ) : activity?.events.length === 0 ? (
            <p className="mt-4 text-sm text-slate-600">No recent consented activity is available.</p>
          ) : (
            <ol className="mt-4 divide-y divide-slate-100">
              {activity?.events.map((event, index) => (
                <li key={`${event.occurredAt}-${index}`} className="grid gap-1 py-3 sm:grid-cols-[1fr_auto]">
                  <span className="text-sm font-semibold text-navy">
                    {event.label}: {event.description}
                  </span>
                  <time className="text-xs text-slate-500" dateTime={event.occurredAt}>
                    {formatDateTime(event.occurredAt)}
                  </time>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}

function DataQualityPanel({ report }: { report: AnalyticsReport }) {
  const quality = report.dataQuality;
  const StatusIcon =
    quality.status === "Healthy"
      ? CheckCircle2
      : quality.status === "Warning"
        ? AlertTriangle
        : CircleAlert;
  const statusClass =
    quality.status === "Healthy"
      ? "border-emerald-200 bg-emerald-50 text-emerald-900"
      : quality.status === "Warning"
        ? "border-amber-200 bg-amber-50 text-amber-950"
        : "border-red-200 bg-red-50 text-red-900";
  const indicators: Array<[string, string | number | null, string]> = [
    ["Latest heartbeat", quality.latestHeartbeat, "The latest scheduled analytics health signal."],
    ["Last ingestion success", quality.lastIngestionSuccessAt, "The most recent successful browser-event ingestion."],
    ["Last rollup success", quality.lastRollupSuccessAt, "The most recent successful analytics rollup update."],
    ["Last report success", quality.lastReportSuccessAt, "The most recent successful report generation."],
    ["Last real event", quality.lastRealEventAt, "The latest accepted real visitor event."],
    ["Report generated", report.generatedAt, "When this report response was generated."],
    ["Data through", report.dataThrough, "The latest reporting data timestamp known to the system."],
    ["Pending attribution", quality.pendingAttributionCount, "Authoritative outcomes waiting for a valid consented session."],
    ["Oldest pending age", quality.oldestPendingAttributionMinutes, "Minutes since the oldest pending attribution was created."],
  ];

  return (
    <div className="space-y-5">
      <section className={cn("rounded-md border p-5", statusClass)}>
        <div className="flex items-start gap-3">
          <StatusIcon className="mt-1 h-6 w-6 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1">
              <h2 className="text-2xl font-bold">{quality.status}</h2>
              <InfoButton label="Data Quality status">{explanations.quality}</InfoButton>
            </div>
            <p className="mt-1 text-sm">Rolling rejection rate: {quality.rejectionRate.toFixed(2)}%</p>
            {quality.limitedTraffic && (
              <div className="mt-2 flex items-center gap-1 text-sm font-bold">
                Limited traffic
                <InfoButton label="Limited traffic">
                  Fewer than 20 eligible events were processed in the previous 24 hours, so one
                  isolated rejection does not escalate health.
                </InfoButton>
              </div>
            )}
          </div>
        </div>
      </section>
      <section className="rounded-md border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-bold text-navy">Operational health</h2>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {indicators.map(([label, value, help]) => (
            <div key={label} className="rounded-md bg-slate-50 p-3">
              <dt className="flex min-h-10 items-center justify-between gap-1 text-xs font-bold uppercase text-slate-500">
                {label}
                <InfoButton label={label}>{help}</InfoButton>
              </dt>
              <dd className="mt-1 break-words text-sm font-semibold text-navy">
                {typeof value === "number"
                  ? label === "Oldest pending age"
                    ? `${formatNumber(value)} minutes`
                    : formatNumber(value)
                  : formatDateTime(value)}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      {quality.advanced && (
        <details className="rounded-md border border-slate-200 bg-white">
          <summary className="cursor-pointer px-5 py-4 font-bold text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold">
            Advanced technical details
          </summary>
          <dl className="grid gap-3 border-t border-slate-200 p-5 sm:grid-cols-2 xl:grid-cols-3">
            {Object.entries(quality.advanced).map(([key, value]) => (
              <div key={key} className="rounded-md bg-slate-50 p-3">
                <dt className="flex items-center justify-between gap-1 text-xs font-bold text-slate-500">
                  {key.replace(/([A-Z])/g, " $1").replace(/^./, (letter) => letter.toUpperCase())}
                  <InfoButton label={key}>Restricted technical analytics indicator.</InfoButton>
                </dt>
                <dd className="mt-1 font-semibold text-navy">
                  {typeof value === "boolean"
                    ? value
                      ? "Enabled"
                      : "Disabled"
                    : typeof value === "number"
                      ? formatNumber(value)
                      : value ?? "—"}
                </dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </div>
  );
}

export function AdminAnalytics() {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [report, setReport] = useState<AnalyticsReport | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);
  const sequence = useRef(0);

  const loadReport = useCallback(async (selectedDays: 7 | 30 | 90) => {
    const requestSequence = ++sequence.current;
    setRefreshing(true);
    setFailed(false);
    try {
      const callable = httpsCallable<{ days: 7 | 30 | 90 }, AnalyticsReport>(
        getClientFunctions(),
        "getAnalyticsReport",
      );
      const response = await callable({ days: selectedDays });
      if (requestSequence === sequence.current) setReport(response.data);
    } catch {
      if (requestSequence === sequence.current) setFailed(true);
    } finally {
      if (requestSequence === sequence.current) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadReport(days), 0);
    return () => window.clearTimeout(timer);
  }, [days, loadReport]);

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-5 pb-24 pt-5 lg:pb-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-slate-500">Business results in Australia/Sydney time</p>
          {report && (
            <p className="mt-1 text-xs font-semibold text-slate-500">
              {report.range.startDate} to {report.range.endDate}
            </p>
          )}
        </div>
        <fieldset>
          <legend className="mb-1 text-xs font-bold uppercase text-slate-500">Date range</legend>
          <div className="flex rounded-md border border-slate-200 bg-white p-1">
            {([7, 30, 90] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={days === value}
                onClick={() => setDays(value)}
                className={cn(
                  "h-10 rounded px-3 text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold",
                  days === value ? "bg-navy text-white" : "text-slate-600 hover:bg-slate-50",
                )}
              >
                {value} days
              </button>
            ))}
          </div>
        </fieldset>
      </div>

      {refreshing && report && (
        <div role="status" className="flex items-center gap-2 text-sm font-semibold text-slate-600">
          <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
          Refreshing report…
        </div>
      )}
      {failed && (
        <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          The analytics report could not be loaded. Existing results remain visible where available.
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="ml-3"
            onClick={() => loadReport(days)}
          >
            Retry
          </Button>
        </div>
      )}
      {!report && refreshing && (
        <div role="status" className="rounded-md border border-slate-200 bg-white p-8 text-center text-sm font-semibold text-slate-600">
          Preparing analytics report…
        </div>
      )}

      {report && (
        <>
          {report.coverageWarnings.map((warning) => (
            <div
              key={warning.code}
              className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"
            >
              <AlertTriangle className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="flex-1">{warning.message}</span>
              <InfoButton label="Tracking coverage warning">
                Operational booking and payment totals remain authoritative; consented browser
                activity before deployment may be incomplete.
              </InfoButton>
            </div>
          ))}
          <Tabs.Root defaultValue="allWebsite" className="space-y-5">
            <Tabs.List
              aria-label="Analytics reports"
              className="grid grid-cols-3 rounded-md border border-slate-200 bg-white p-1"
            >
              {(
                [
                  ["allWebsite", "All Website"],
                  ["taxiBookings", "Taxi Bookings"],
                  ["dataQuality", "Data Quality"],
                ] as const
              ).map(([value, label]) => (
                <Tabs.Trigger
                  key={value}
                  value={value}
                  className="min-h-11 rounded px-2 text-sm font-bold text-slate-600 outline-none transition hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-gold data-[state=active]:bg-navy data-[state=active]:text-white"
                >
                  {label}
                </Tabs.Trigger>
              ))}
            </Tabs.List>
            <Tabs.Content value="allWebsite" className="space-y-5 outline-none">
              <ScopeMetrics scope="allWebsite" report={report.allWebsite} />
              <TaxiSummary report={report.taxiBookings} />
              <TrafficTable report={report.allWebsite} />
              <RecentActivity scope="allWebsite" />
            </Tabs.Content>
            <Tabs.Content value="taxiBookings" className="space-y-5 outline-none">
              <ScopeMetrics scope="taxiBookings" report={report.taxiBookings} />
              <Funnel stages={report.taxiBookings.funnel} />
              <TrafficTable report={report.taxiBookings} />
              <RecentActivity scope="taxiBookings" />
            </Tabs.Content>
            <Tabs.Content value="dataQuality" className="outline-none">
              <DataQualityPanel report={report} />
            </Tabs.Content>
          </Tabs.Root>
        </>
      )}
    </div>
  );
}
