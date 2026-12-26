import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  useBbNavigate,
  useRpc,
  type PluginNavPanelProps,
} from "@get-bb/plugin-sdk/app";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type {
  BeszelOverviewResponse,
  BeszelSystemDetailResponse,
  BeszelSystemOverview,
  TimeRange,
  rpcContract,
} from "../lib/contract.js";
import {
  formatClockTime,
  formatPercent,
  formatRateBps,
  formatStorageGb,
  formatUptime,
  metricBarTone,
} from "./format.js";
import {
  ArrowDownIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  ClockIcon,
  CpuIcon,
  DiskIcon,
  LayoutGridIcon,
  MemoryIcon,
  NetworkIcon,
  PackageIcon,
  RefreshIcon,
  ServiceIcon,
  TableRowsIcon,
  ThermometerIcon,
} from "./icons.js";
import { SystemDetailView } from "./SystemDetailView.js";

type ViewMode = "cards" | "table";
type SortKey =
  | "name"
  | "cpu"
  | "memory"
  | "disk"
  | "net"
  | "loadTemp"
  | "updates"
  | "services";
type SortDirection = "asc" | "desc";

interface SortState {
  key: SortKey;
  direction: SortDirection;
}

const VIEW_MODE_STORAGE_KEY = "bb-plugin-beszel:view-mode";

function readStoredViewMode(): ViewMode {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return "cards";
    }
    const raw = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
    return raw === "table" || raw === "cards" ? raw : "cards";
  } catch {
    return "cards";
  }
}

function writeStoredViewMode(mode: ViewMode): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage restrictions in private browsing / sandboxed frames.
  }
}

function statusDotColor(status: BeszelSystemOverview["status"]): string {
  if (status === "up") return "var(--success)";
  if (status === "paused" || status === "pending") return "var(--warning)";
  return "var(--destructive)";
}

function barFillColor(percent: number | null): string {
  const tone = metricBarTone(percent);
  if (tone === "critical") return "var(--destructive)";
  if (tone === "warn") return "var(--warning)";
  return "var(--primary)";
}

function compareNullableNumbers(
  a: number | null,
  b: number | null,
  direction: SortDirection,
): number {
  const aValid = a !== null && Number.isFinite(a);
  const bValid = b !== null && Number.isFinite(b);
  if (!aValid && !bValid) return 0;
  if (!aValid) return 1;
  if (!bValid) return -1;
  if (a === b) return 0;
  return direction === "asc" ? a - b : b - a;
}

function effectiveNetBps(system: BeszelSystemOverview): number | null {
  if (system.netTotalBps !== null && Number.isFinite(system.netTotalBps)) {
    return system.netTotalBps;
  }
  if (system.netSentBps !== null && system.netRecvBps !== null) {
    return system.netSentBps + system.netRecvBps;
  }
  return null;
}

function compareSystemNames(a: BeszelSystemOverview, b: BeszelSystemOverview): number {
  return a.name.localeCompare(b.name, undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

function compareSystems(
  a: BeszelSystemOverview,
  b: BeszelSystemOverview,
  sort: SortState,
): number {
  let primary = 0;
  switch (sort.key) {
    case "name":
      primary = compareSystemNames(a, b);
      if (sort.direction === "desc") primary = -primary;
      break;
    case "cpu":
      primary = compareNullableNumbers(a.cpuPercent, b.cpuPercent, sort.direction);
      break;
    case "memory":
      primary = compareNullableNumbers(a.memPercent, b.memPercent, sort.direction);
      break;
    case "disk":
      primary = compareNullableNumbers(a.diskPercent, b.diskPercent, sort.direction);
      break;
    case "net":
      primary = compareNullableNumbers(
        effectiveNetBps(a),
        effectiveNetBps(b),
        sort.direction,
      );
      break;
    case "loadTemp":
      primary = compareNullableNumbers(
        a.loadAvg ? a.loadAvg[0] : null,
        b.loadAvg ? b.loadAvg[0] : null,
        sort.direction,
      );
      if (primary === 0) {
        primary = compareNullableNumbers(
          a.tempCelsius,
          b.tempCelsius,
          sort.direction,
        );
      }
      break;
    case "updates":
      primary = compareNullableNumbers(
        a.updatesTotal,
        b.updatesTotal,
        sort.direction,
      );
      if (primary === 0) {
        primary = compareNullableNumbers(
          a.updatesSecurity,
          b.updatesSecurity,
          sort.direction,
        );
      }
      break;
    case "services":
      primary = compareNullableNumbers(
        a.servicesTotal !== null && a.servicesTotal > 0
          ? (a.servicesFailed ?? 0)
          : null,
        b.servicesTotal !== null && b.servicesTotal > 0
          ? (b.servicesFailed ?? 0)
          : null,
        sort.direction,
      );
      if (primary === 0) {
        primary = compareNullableNumbers(
          a.servicesTotal !== null && a.servicesTotal > 0
            ? a.servicesTotal
            : null,
          b.servicesTotal !== null && b.servicesTotal > 0
            ? b.servicesTotal
            : null,
          sort.direction,
        );
      }
      break;
  }

  return primary !== 0 ? primary : compareSystemNames(a, b);
}

function MetricBar({
  label,
  icon,
  percent,
  sublabel,
}: {
  label: string;
  icon: React.ReactNode;
  percent: number | null;
  sublabel?: string;
}) {
  const widthPct = percent === null ? 0 : Math.max(0, Math.min(100, percent));
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-xs tabular-nums">
        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
          {icon}
          <span>{label}</span>
        </span>
        <div className="flex items-baseline gap-1.5">
          {sublabel ? (
            <span className="font-mono text-[11px] text-muted-foreground">
              {sublabel}
            </span>
          ) : null}
          <span className="font-mono font-medium text-foreground">
            {formatPercent(percent)}
          </span>
        </div>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full transition-[width] duration-300"
          style={{
            width: `${widthPct}%`,
            backgroundColor: barFillColor(percent),
          }}
        />
      </div>
    </div>
  );
}

function CompactMetricCell({
  percent,
  sublabel,
  title,
}: {
  percent: number | null;
  sublabel?: string;
  title?: string;
}) {
  const widthPct = percent === null ? 0 : Math.max(0, Math.min(100, percent));
  return (
    <div className="min-w-[92px] space-y-1" title={title}>
      <div className="flex items-center gap-2">
        <div className="h-1.5 w-14 shrink-0 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full transition-[width] duration-300"
            style={{
              width: `${widthPct}%`,
              backgroundColor: barFillColor(percent),
            }}
          />
        </div>
        <span className="font-mono text-xs font-medium text-foreground tabular-nums">
          {formatPercent(percent)}
        </span>
      </div>
      {sublabel ? (
        <div className="font-mono text-[10px] leading-tight text-muted-foreground tabular-nums">
          {sublabel}
        </div>
      ) : null}
    </div>
  );
}

function SystemCard({
  system,
  onSelect,
}: {
  system: BeszelSystemOverview;
  onSelect: () => void;
}) {
  const ramSub =
    system.memUsedGb !== null && system.memTotalGb !== null
      ? `${formatStorageGb(system.memUsedGb)} / ${formatStorageGb(system.memTotalGb)}`
      : undefined;
  const diskSub =
    system.diskUsedGb !== null && system.diskTotalGb !== null
      ? `${formatStorageGb(system.diskUsedGb)} / ${formatStorageGb(system.diskTotalGb)}`
      : undefined;

  const hasSecurityUpdates = (system.updatesSecurity ?? 0) > 0;
  const hasUpdates = (system.updatesTotal ?? 0) > 0;
  const hasFailedServices = (system.servicesFailed ?? 0) > 0;

  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "group flex w-full cursor-pointer flex-col rounded-xl border border-border bg-card p-4 text-left transition-colors",
        "hover:border-foreground/25 hover:bg-card/90 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
        system.status === "down" && "border-destructive/50",
      )}
    >
      {/* Top row: status + name + status pills */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span
              className="size-2 shrink-0 rounded-full"
              style={{ backgroundColor: statusDotColor(system.status) }}
              aria-label={`Status: ${system.status}`}
            />
            <span className="truncate text-sm font-semibold text-foreground">
              {system.name}
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
            {system.osName ? (
              <span className="truncate">{system.osName}</span>
            ) : null}
            {system.kernel ? (
              <span className="truncate font-mono opacity-80">
                {system.kernel}
              </span>
            ) : null}
            {system.uptimeSeconds !== null ? (
              <span className="inline-flex items-center gap-1 tabular-nums">
                <ClockIcon className="size-3 opacity-75" />
                {formatUptime(system.uptimeSeconds)}
              </span>
            ) : null}
          </div>
        </div>

        {/* Right badges: Temp, Updates (pu), Systemd (sv) */}
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5 font-mono text-[11px] tabular-nums">
          {system.tempCelsius !== null ? (
            <span
              className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-1.5 py-0.5 text-muted-foreground"
              style={{
                color:
                  system.tempCelsius >= 80
                    ? "var(--destructive-text, var(--destructive))"
                    : system.tempCelsius >= 68
                      ? "var(--warning-text, var(--warning))"
                      : undefined,
              }}
              title="System temperature"
            >
              <ThermometerIcon className="size-3" />
              {system.tempCelsius.toFixed(0)}°C
            </span>
          ) : null}

          {system.updatesTotal !== null ? (
            <span
              className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5"
              style={
                hasSecurityUpdates
                  ? {
                      borderColor:
                        "var(--surface-destructive-border, var(--destructive))",
                      backgroundColor: "var(--surface-destructive)",
                      color: "var(--destructive-text, var(--destructive))",
                    }
                  : hasUpdates
                    ? {
                        borderColor: "var(--warning)",
                        backgroundColor: "var(--surface-attention)",
                        color: "var(--warning-text, var(--warning))",
                      }
                    : {
                        borderColor: "var(--border)",
                        color: "var(--success)",
                      }
              }
              title={
                hasSecurityUpdates
                  ? `${system.updatesTotal} updates (${system.updatesSecurity} security)`
                  : `${system.updatesTotal} pending updates`
              }
            >
              <PackageIcon className="size-3" />
              {system.updatesTotal}
            </span>
          ) : null}

          {system.servicesTotal !== null && system.servicesTotal > 0 ? (
            <span
              className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5"
              style={
                hasFailedServices
                  ? {
                      borderColor:
                        "var(--surface-destructive-border, var(--destructive))",
                      backgroundColor: "var(--surface-destructive)",
                      color: "var(--destructive-text, var(--destructive))",
                    }
                  : {
                      borderColor: "var(--border)",
                      color: "var(--muted-foreground)",
                    }
              }
              title={
                hasFailedServices
                  ? `${system.servicesTotal} services, ${system.servicesFailed} failed`
                  : `${system.servicesTotal} active systemd services`
              }
            >
              <ServiceIcon className="size-3" />
              {hasFailedServices
                ? `${system.servicesTotal} · ${system.servicesFailed}!`
                : system.servicesTotal}
            </span>
          ) : null}
        </div>
      </div>

      {/* Metrics bars */}
      <div className="mt-3.5 space-y-2.5">
        <MetricBar
          label="CPU"
          icon={<CpuIcon className="size-3.5 opacity-80" />}
          percent={system.cpuPercent}
        />
        <MetricBar
          label="RAM"
          icon={<MemoryIcon className="size-3.5 opacity-80" />}
          percent={system.memPercent}
          sublabel={ramSub}
        />
        <MetricBar
          label="Disk"
          icon={<DiskIcon className="size-3.5 opacity-80" />}
          percent={system.diskPercent}
          sublabel={diskSub}
        />
      </div>

      {/* Footer: Load avg + Network sent/recv + open chevron */}
      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-border/80 pt-2.5 font-mono text-[11px] text-muted-foreground tabular-nums">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {system.loadAvg ? (
            <span title="Load average (1m / 5m / 15m)">
              Load {system.loadAvg.map((v) => v.toFixed(2)).join(" ")}
            </span>
          ) : null}
          <span
            className="inline-flex items-center gap-1"
            title="Network throughput"
          >
            <NetworkIcon className="size-3 opacity-80" />
            {system.netSentBps !== null && system.netRecvBps !== null ? (
              <span>
                ↑{formatRateBps(system.netSentBps)} ↓
                {formatRateBps(system.netRecvBps)}
              </span>
            ) : (
              <span>{formatRateBps(system.netTotalBps)}</span>
            )}
          </span>
        </div>
        <span className="inline-flex items-center gap-0.5 font-sans text-[11px] text-muted-foreground transition-colors group-hover:text-foreground">
          Details
          <Icon name="ChevronRight" className="size-3.5" />
        </span>
      </div>
    </button>
  );
}

const TABLE_COLUMNS: Array<{
  key: SortKey;
  label: string;
  align?: "left" | "right";
  className?: string;
}> = [
  { key: "name", label: "System", align: "left", className: "pl-4 pr-3" },
  { key: "cpu", label: "CPU", align: "left", className: "px-3" },
  { key: "memory", label: "Memory", align: "left", className: "px-3" },
  { key: "disk", label: "Disk", align: "left", className: "px-3" },
  { key: "net", label: "Net", align: "right", className: "px-3" },
  { key: "loadTemp", label: "Load / Temp", align: "right", className: "px-3" },
  { key: "updates", label: "Updates", align: "right", className: "px-3" },
  { key: "services", label: "Services", align: "right", className: "pl-3 pr-2" },
];

function SystemsTable({
  systems,
  sort,
  onToggleSort,
  onSelect,
}: {
  systems: BeszelSystemOverview[];
  sort: SortState;
  onToggleSort: (key: SortKey) => void;
  onSelect: (systemId: string) => void;
}) {
  const sortedSystems = useMemo(
    () => [...systems].sort((a, b) => compareSystems(a, b, sort)),
    [systems, sort],
  );

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-border bg-muted/30 text-[11px] font-medium text-muted-foreground">
              {TABLE_COLUMNS.map((col) => {
                const isActive = sort.key === col.key;
                const ariaSort = isActive
                  ? sort.direction === "asc"
                    ? "ascending"
                    : "descending"
                  : "none";
                const alignRight = col.align === "right";
                return (
                  <th
                    key={col.key}
                    scope="col"
                    aria-sort={ariaSort}
                    className={cn(
                      "whitespace-nowrap py-2.5 font-medium",
                      alignRight && "text-right",
                      col.className,
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => onToggleSort(col.key)}
                      className={cn(
                        "group inline-flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 -mx-1 transition-colors",
                        "hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                        isActive ? "text-foreground" : "text-muted-foreground",
                        alignRight && "flex-row-reverse",
                      )}
                    >
                      <span>{col.label}</span>
                      {isActive ? (
                        sort.direction === "asc" ? (
                          <ArrowUpIcon className="size-3 text-foreground" />
                        ) : (
                          <ArrowDownIcon className="size-3 text-foreground" />
                        )
                      ) : (
                        <ArrowUpDownIcon className="size-3 opacity-35 transition-opacity group-hover:opacity-75" />
                      )}
                    </button>
                  </th>
                );
              })}
              <th scope="col" className="w-8 py-2.5 pr-3">
                <span className="sr-only">Details</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border tabular-nums">
            {sortedSystems.map((system) => {
              const ramSub =
                system.memUsedGb !== null && system.memTotalGb !== null
                  ? `${formatStorageGb(system.memUsedGb)} / ${formatStorageGb(system.memTotalGb)}`
                  : undefined;
              const diskSub =
                system.diskUsedGb !== null && system.diskTotalGb !== null
                  ? `${formatStorageGb(system.diskUsedGb)} / ${formatStorageGb(system.diskTotalGb)}`
                  : undefined;
              const hasSecurityUpdates = (system.updatesSecurity ?? 0) > 0;
              const hasUpdates = (system.updatesTotal ?? 0) > 0;
              const hasFailedServices = (system.servicesFailed ?? 0) > 0;
              const metaParts = [
                system.osName,
                system.kernel,
                system.uptimeSeconds !== null
                  ? formatUptime(system.uptimeSeconds)
                  : null,
              ].filter((part): part is string => Boolean(part));

              return (
                <tr
                  key={system.id}
                  tabIndex={0}
                  onClick={() => onSelect(system.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      onSelect(system.id);
                    }
                  }}
                  aria-label={`Open details for ${system.name}`}
                  className={cn(
                    "group cursor-pointer transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring",
                    system.status === "down" && "bg-destructive/5",
                  )}
                >
                  {/* System */}
                  <td className="max-w-[240px] py-2.5 pl-4 pr-3 align-middle">
                    <div className="flex items-center gap-2">
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={{ backgroundColor: statusDotColor(system.status) }}
                        aria-label={`Status: ${system.status}`}
                      />
                      <span className="truncate text-[13px] font-medium text-foreground">
                        {system.name}
                      </span>
                    </div>
                    {metaParts.length > 0 ? (
                      <div className="mt-0.5 truncate pl-4 text-[11px] text-muted-foreground">
                        {metaParts.join(" · ")}
                      </div>
                    ) : null}
                  </td>

                  {/* CPU */}
                  <td className="whitespace-nowrap px-3 py-2.5 align-middle">
                    <CompactMetricCell percent={system.cpuPercent} />
                  </td>

                  {/* Memory */}
                  <td className="whitespace-nowrap px-3 py-2.5 align-middle">
                    <CompactMetricCell
                      percent={system.memPercent}
                      sublabel={ramSub}
                    />
                  </td>

                  {/* Disk */}
                  <td className="whitespace-nowrap px-3 py-2.5 align-middle">
                    <CompactMetricCell
                      percent={system.diskPercent}
                      title={diskSub}
                    />
                  </td>

                  {/* Net */}
                  <td className="whitespace-nowrap px-3 py-2.5 text-right align-middle font-mono text-[11px] text-muted-foreground">
                    {system.netSentBps !== null && system.netRecvBps !== null ? (
                      <div className="space-y-0.5 leading-tight">
                        <div className="text-foreground/90">
                          ↑ {formatRateBps(system.netSentBps)}
                        </div>
                        <div>↓ {formatRateBps(system.netRecvBps)}</div>
                      </div>
                    ) : (
                      <span>{formatRateBps(system.netTotalBps)}</span>
                    )}
                  </td>

                  {/* Load / Temp */}
                  <td className="whitespace-nowrap px-3 py-2.5 text-right align-middle font-mono text-[11px]">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <span
                        className="text-foreground"
                        title={
                          system.loadAvg
                            ? `Load average: ${system.loadAvg.map((v) => v.toFixed(2)).join(" / ")}`
                            : "Load average unavailable"
                        }
                      >
                        {system.loadAvg ? system.loadAvg[0].toFixed(2) : "—"}
                      </span>
                      {system.tempCelsius !== null ? (
                        <span
                          className="inline-flex items-center gap-0.5 rounded-md border border-border bg-muted/40 px-1.5 py-0.5 text-[10px] text-muted-foreground"
                          style={{
                            color:
                              system.tempCelsius >= 80
                                ? "var(--destructive-text, var(--destructive))"
                                : system.tempCelsius >= 68
                                  ? "var(--warning-text, var(--warning))"
                                  : undefined,
                          }}
                          title="System temperature"
                        >
                          <ThermometerIcon className="size-2.5" />
                          {system.tempCelsius.toFixed(0)}°C
                        </span>
                      ) : null}
                    </div>
                  </td>

                  {/* Updates (pu) */}
                  <td className="whitespace-nowrap px-3 py-2.5 text-right align-middle font-mono text-[11px]">
                    {system.updatesTotal !== null ? (
                      <span
                        className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5"
                        style={
                          hasSecurityUpdates
                            ? {
                                borderColor:
                                  "var(--surface-destructive-border, var(--destructive))",
                                backgroundColor: "var(--surface-destructive)",
                                color:
                                  "var(--destructive-text, var(--destructive))",
                              }
                            : hasUpdates
                              ? {
                                  borderColor: "var(--warning)",
                                  backgroundColor: "var(--surface-attention)",
                                  color: "var(--warning-text, var(--warning))",
                                }
                              : {
                                  borderColor: "var(--border)",
                                  color: "var(--success)",
                                }
                        }
                        title={
                          hasSecurityUpdates
                            ? `${system.updatesTotal} updates (${system.updatesSecurity} security)`
                            : `${system.updatesTotal} pending updates`
                        }
                      >
                        <PackageIcon className="size-3" />
                        {system.updatesTotal}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>

                  {/* Services (sv) */}
                  <td className="whitespace-nowrap py-2.5 pl-3 pr-2 text-right align-middle font-mono text-[11px]">
                    {system.servicesTotal !== null && system.servicesTotal > 0 ? (
                      <div className="inline-flex items-center justify-end gap-1">
                        <span
                          className="inline-flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5 text-muted-foreground"
                          title={`${system.servicesTotal} active systemd services`}
                        >
                          <ServiceIcon className="size-3" />
                          {system.servicesTotal}
                        </span>
                        {hasFailedServices ? (
                          <span
                            className="inline-flex items-center rounded-md border px-1.5 py-0.5 font-medium"
                            style={{
                              borderColor:
                                "var(--surface-destructive-border, var(--destructive))",
                              backgroundColor: "var(--surface-destructive)",
                              color:
                                "var(--destructive-text, var(--destructive))",
                            }}
                            title={`${system.servicesFailed} failed systemd service${system.servicesFailed === 1 ? "" : "s"}`}
                          >
                            {system.servicesFailed} failed
                          </span>
                        ) : null}
                      </div>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>

                  {/* Chevron affordance */}
                  <td className="w-8 py-2.5 pr-3 text-right align-middle text-muted-foreground">
                    <Icon
                      name="ChevronRight"
                      className="ml-auto size-3.5 opacity-30 transition-all group-hover:translate-x-0.5 group-hover:opacity-100 group-hover:text-foreground"
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SkeletonCards() {
  return (
    <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
      {[0, 1, 2, 3, 4, 5].map((idx) => (
        <div
          key={idx}
          className="h-[224px] animate-pulse rounded-xl border border-border bg-card/60 p-4"
        >
          <div className="flex items-center justify-between">
            <div className="h-4 w-44 rounded bg-muted" />
            <div className="h-4 w-16 rounded bg-muted" />
          </div>
          <div className="mt-2 h-3 w-56 rounded bg-muted/70" />
          <div className="mt-5 space-y-4">
            <div className="h-2.5 w-full rounded bg-muted/70" />
            <div className="h-2.5 w-full rounded bg-muted/70" />
            <div className="h-2.5 w-full rounded bg-muted/70" />
          </div>
        </div>
      ))}
    </div>
  );
}

function SkeletonTable() {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card/60">
      <div className="h-9 border-b border-border bg-muted/30" />
      <div className="divide-y divide-border">
        {[0, 1, 2, 3, 4, 5].map((idx) => (
          <div
            key={idx}
            className="flex animate-pulse items-center justify-between gap-4 px-4 py-3.5"
          >
            <div className="space-y-1.5">
              <div className="h-3.5 w-32 rounded bg-muted" />
              <div className="h-2.5 w-44 rounded bg-muted/60" />
            </div>
            <div className="h-2.5 w-20 rounded bg-muted/70" />
            <div className="h-2.5 w-20 rounded bg-muted/70" />
            <div className="h-2.5 w-20 rounded bg-muted/70" />
            <div className="h-2.5 w-16 rounded bg-muted/70" />
            <div className="h-4 w-12 rounded bg-muted/70" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function BeszelDashboard({ subPath }: PluginNavPanelProps) {
  const rpc = useRpc<typeof rpcContract>();
  const navigate = useBbNavigate();

  const selectedSystemId = useMemo(() => {
    const trimmed = subPath.replace(/^\/+|\/+$/g, "");
    if (trimmed === "") return null;
    try {
      return decodeURIComponent(trimmed.split("/")[0] ?? "");
    } catch {
      return trimmed.split("/")[0] ?? null;
    }
  }, [subPath]);

  const [viewMode, setViewMode] = useState<ViewMode>(readStoredViewMode);
  const [sort, setSort] = useState<SortState>({
    key: "name",
    direction: "asc",
  });

  const [overview, setOverview] = useState<BeszelOverviewResponse | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [range, setRange] = useState<TimeRange>("1h");
  const [detail, setDetail] = useState<BeszelSystemDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const overviewReqId = useRef(0);
  const detailReqId = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleChangeViewMode = useCallback((next: ViewMode) => {
    setViewMode(next);
    writeStoredViewMode(next);
  }, []);

  const handleToggleSort = useCallback((key: SortKey) => {
    setSort((prev) => {
      if (prev.key === key) {
        return {
          key,
          direction: prev.direction === "asc" ? "desc" : "asc",
        };
      }
      return {
        key,
        direction: key === "name" ? "asc" : "desc",
      };
    });
  }, []);

  const fetchOverview = useCallback(async () => {
    const reqId = ++overviewReqId.current;
    setOverviewLoading(true);
    try {
      const next = await rpc.call("overview", null);
      if (!mountedRef.current || reqId !== overviewReqId.current) return;
      setOverview(next);
      setOverviewError(null);
    } catch (cause) {
      if (!mountedRef.current || reqId !== overviewReqId.current) return;
      setOverviewError(
        cause instanceof Error ? cause.message : String(cause),
      );
    } finally {
      if (mountedRef.current && reqId === overviewReqId.current) {
        setOverviewLoading(false);
      }
    }
  }, [rpc]);

  const fetchDetail = useCallback(
    async (systemId: string, activeRange: TimeRange) => {
      const reqId = ++detailReqId.current;
      setDetailLoading(true);
      try {
        const next = await rpc.call("system_detail", {
          systemId,
          range: activeRange,
        });
        if (!mountedRef.current || reqId !== detailReqId.current) return;
        setDetail(next);
        setDetailError(null);
      } catch (cause) {
        if (!mountedRef.current || reqId !== detailReqId.current) return;
        setDetailError(
          cause instanceof Error ? cause.message : String(cause),
        );
      } finally {
        if (mountedRef.current && reqId === detailReqId.current) {
          setDetailLoading(false);
        }
      }
    },
    [rpc],
  );

  // Initial overview load on mount.
  useEffect(() => {
    void fetchOverview();
  }, [fetchOverview]);

  // On-demand detail load only when a host is selected (or range changes).
  useEffect(() => {
    if (selectedSystemId === null || overview?.configured === false) {
      detailReqId.current += 1;
      setDetail(null);
      setDetailError(null);
      setDetailLoading(false);
      return;
    }
    setDetail((prev) =>
      prev && prev.systemId === selectedSystemId ? prev : null,
    );
    void fetchDetail(selectedSystemId, range);
  }, [selectedSystemId, range, overview?.configured, fetchDetail]);

  // Escape key returns from detail view to overview.
  useEffect(() => {
    if (selectedSystemId === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        navigate.toPluginPanel("monitoring", { subPath: "" });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedSystemId, navigate]);

  const refreshIntervalSeconds = overview?.refreshIntervalSeconds ?? 15;
  const isConfigured = overview?.configured ?? true;

  // Visibility-aware auto-refresh: runs ONLY while mounted AND document is visible.
  useEffect(() => {
    if (!isConfigured) return;

    let timer: ReturnType<typeof setInterval> | null = null;
    const intervalMs = Math.max(5, refreshIntervalSeconds) * 1000;

    const tick = () => {
      if (document.visibilityState !== "visible") return;
      void fetchOverview();
      if (selectedSystemId !== null) {
        void fetchDetail(selectedSystemId, range);
      }
    };

    const startTimer = () => {
      if (timer !== null) clearInterval(timer);
      if (document.visibilityState === "visible") {
        timer = setInterval(tick, intervalMs);
      }
    };

    const stopTimer = () => {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        tick();
        startTimer();
      } else {
        stopTimer();
      }
    };

    startTimer();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      stopTimer();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [
    isConfigured,
    refreshIntervalSeconds,
    selectedSystemId,
    range,
    fetchOverview,
    fetchDetail,
  ]);

  const selectedSystem = useMemo(() => {
    if (selectedSystemId === null || overview === null) return null;
    return (
      overview.systems.find((item) => item.id === selectedSystemId) ?? null
    );
  }, [overview, selectedSystemId]);

  const handleManualRefresh = () => {
    void fetchOverview();
    if (selectedSystemId !== null) {
      void fetchDetail(selectedSystemId, range);
    }
  };

  const openSystem = (id: string) => {
    navigate.toPluginPanel("monitoring", { subPath: id });
  };

  const closeSystem = () => {
    navigate.toPluginPanel("monitoring", { subPath: "" });
  };

  const summary = overview?.summary;

  return (
    <div className="h-full min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto box-border w-full max-w-6xl space-y-4 px-4 py-4 md:px-6 md:py-5">
        {/* Top summary & controls strip */}
        {overview !== null && overview.configured ? (
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
              {summary ? (
                <>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 font-medium text-foreground">
                    <span
                      className="size-2 rounded-full"
                      style={{
                        backgroundColor:
                          summary.downSystems > 0
                            ? "var(--destructive)"
                            : summary.pausedSystems > 0
                              ? "var(--warning)"
                              : "var(--success)",
                      }}
                    />
                    {summary.onlineSystems}/{summary.totalSystems} online
                  </span>

                  {summary.totalUpdates > 0 ? (
                    <span
                      className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-medium"
                      style={
                        summary.securityUpdates > 0
                          ? {
                              borderColor:
                                "var(--surface-destructive-border, var(--destructive))",
                              backgroundColor: "var(--surface-destructive)",
                              color:
                                "var(--destructive-text, var(--destructive))",
                            }
                          : {
                              borderColor: "var(--warning)",
                              backgroundColor: "var(--surface-attention)",
                              color: "var(--warning-text, var(--warning))",
                            }
                      }
                    >
                      <PackageIcon className="size-3.5" />
                      {summary.totalUpdates} update
                      {summary.totalUpdates === 1 ? "" : "s"}
                    </span>
                  ) : null}

                  {summary.failedServices > 0 ? (
                    <span
                      className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-medium"
                      style={{
                        borderColor:
                          "var(--surface-destructive-border, var(--destructive))",
                        backgroundColor: "var(--surface-destructive)",
                        color: "var(--destructive-text, var(--destructive))",
                      }}
                    >
                      <Icon name="AlertTriangle" className="size-3.5" />
                      {summary.failedServices} failed service
                      {summary.failedServices === 1 ? "" : "s"}
                    </span>
                  ) : null}

                  {summary.activeAlerts > 0 ? (
                    <span
                      className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-medium"
                      style={{
                        borderColor:
                          "var(--surface-destructive-border, var(--destructive))",
                        backgroundColor: "var(--surface-destructive)",
                        color: "var(--destructive-text, var(--destructive))",
                      }}
                    >
                      <Icon name="AlertCircle" className="size-3.5" />
                      {summary.activeAlerts} alert
                      {summary.activeAlerts === 1 ? "" : "s"}
                    </span>
                  ) : null}
                </>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {overview.fetchedAt ? (
                <span className="font-mono text-[11px] tabular-nums">
                  Updated {formatClockTime(overview.fetchedAt)}
                </span>
              ) : null}
              {selectedSystem === null ? (
                <>
                  <div
                    className="inline-flex h-8 items-center rounded-md border border-border bg-muted/40 p-0.5"
                    role="group"
                    aria-label="Systems view mode"
                  >
                    <button
                      type="button"
                      onClick={() => handleChangeViewMode("cards")}
                      aria-pressed={viewMode === "cards"}
                      className={cn(
                        "inline-flex h-full cursor-pointer items-center gap-1.5 rounded px-2 text-xs transition-colors",
                        viewMode === "cards"
                          ? "bg-card font-medium text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <LayoutGridIcon className="size-3.5" />
                      <span>Cards</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleChangeViewMode("table")}
                      aria-pressed={viewMode === "table"}
                      className={cn(
                        "inline-flex h-full cursor-pointer items-center gap-1.5 rounded px-2 text-xs transition-colors",
                        viewMode === "table"
                          ? "bg-card font-medium text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <TableRowsIcon className="size-3.5" />
                      <span>Table</span>
                    </button>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleManualRefresh}
                    disabled={overviewLoading}
                    aria-label="Refresh Beszel overview"
                    className="h-8 gap-1.5 px-2.5"
                  >
                    <RefreshIcon
                      className={cn(
                        "size-3.5",
                        overviewLoading && "animate-spin",
                      )}
                    />
                    <span>Refresh</span>
                  </Button>
                </>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* Error banner (keeps stale views visible if already loaded) */}
        {overviewError !== null ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm"
            style={{
              borderColor:
                "var(--surface-destructive-border, var(--destructive))",
              backgroundColor: "var(--surface-destructive)",
              color: "var(--destructive-text, var(--destructive))",
            }}
          >
            <div className="flex min-w-0 items-center gap-2">
              <Icon name="AlertTriangle" className="size-4 shrink-0" />
              <span className="min-w-0 break-words">{overviewError}</span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleManualRefresh}
                className="h-7"
              >
                Retry
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate.experimental_toSettings()}
                className="h-7"
              >
                Plugin settings
              </Button>
            </div>
          </div>
        ) : null}

        {/* Triggered alerts callout (when present) */}
        {overview !== null &&
        overview.configured &&
        overview.alerts.length > 0 &&
        selectedSystem === null ? (
          <div
            className="space-y-1.5 rounded-xl border p-3.5 text-xs"
            style={{
              borderColor:
                "var(--surface-destructive-border, var(--destructive))",
              backgroundColor: "var(--surface-destructive)",
            }}
          >
            <div
              className="flex items-center gap-1.5 font-medium"
              style={{ color: "var(--destructive-text, var(--destructive))" }}
            >
              <Icon name="AlertCircle" className="size-3.5" />
              Active Beszel alerts
            </div>
            <div className="flex flex-wrap gap-2">
              {overview.alerts.map((alert) => (
                <button
                  key={alert.id}
                  type="button"
                  onClick={() => openSystem(alert.systemId)}
                  className="cursor-pointer rounded-md border border-border bg-card px-2.5 py-1 text-left text-foreground hover:bg-state-hover"
                >
                  <span className="font-medium">{alert.systemName}</span>
                  <span className="text-muted-foreground">
                    {" "}
                    · {alert.name} ({alert.value})
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {/* Main body */}
        {overview === null && overviewLoading ? (
          viewMode === "table" ? (
            <SkeletonTable />
          ) : (
            <SkeletonCards />
          )
        ) : overview !== null && !overview.configured ? (
          <div className="mx-auto max-w-md rounded-xl border border-dashed border-border bg-card/50 px-6 py-10 text-center">
            <div className="mx-auto flex size-10 items-center justify-center rounded-lg border border-border bg-card text-foreground">
              <Icon name="Settings" className="size-5" />
            </div>
            <h2 className="mt-3 text-sm font-semibold text-foreground">
              Connect your Beszel Hub
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              Configure the Beszel Hub URL and either an API token (for OIDC /
              passwordless hubs) or account email and password in plugin
              settings. Metrics load strictly on demand while this tab is open.
            </p>
            <Button
              size="sm"
              className="mt-4"
              onClick={() => navigate.experimental_toSettings()}
            >
              Open plugin settings
            </Button>
          </div>
        ) : selectedSystem !== null && overview !== null ? (
          <SystemDetailView
            system={selectedSystem}
            allSystems={overview.systems}
            range={range}
            detail={detail}
            loading={detailLoading}
            error={detailError}
            onBack={closeSystem}
            onSelectSystem={openSystem}
            onChangeRange={setRange}
            onRefresh={handleManualRefresh}
          />
        ) : overview !== null && overview.systems.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground">
            No monitored systems are visible to the configured Beszel account.
          </div>
        ) : overview !== null ? (
          viewMode === "table" ? (
            <SystemsTable
              systems={overview.systems}
              sort={sort}
              onToggleSort={handleToggleSort}
              onSelect={openSystem}
            />
          ) : (
            <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
              {overview.systems.map((system) => (
                <SystemCard
                  key={system.id}
                  system={system}
                  onSelect={() => openSystem(system.id)}
                />
              ))}
            </div>
          )
        ) : null}
      </div>
    </div>
  );
}
