import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type {
  BeszelSystemDetailResponse,
  BeszelSystemOverview,
  TimeRange,
} from "../lib/contract.js";
import {
  formatBytes,
  formatMemoryMb,
  formatPercent,
  formatRateBps,
  formatStorageGb,
  formatUptime,
} from "./format.js";
import {
  ArrowLeftIcon,
  ClockIcon,
  ContainerIcon,
  CpuIcon,
  PackageIcon,
  RefreshIcon,
  ServiceIcon,
  ThermometerIcon,
} from "./icons.js";
import { SparklineChart } from "./SparklineChart.js";

export interface SystemDetailViewProps {
  system: BeszelSystemOverview;
  allSystems: BeszelSystemOverview[];
  range: TimeRange;
  detail: BeszelSystemDetailResponse | null;
  loading: boolean;
  error: string | null;
  onBack: () => void;
  onSelectSystem: (systemId: string) => void;
  onChangeRange: (range: TimeRange) => void;
  onRefresh: () => void;
}

const RANGES: TimeRange[] = ["1h", "12h", "24h"];

function statusDotColor(status: BeszelSystemOverview["status"]): string {
  if (status === "up") return "var(--success)";
  if (status === "paused" || status === "pending") return "var(--warning)";
  return "var(--destructive)";
}

export function SystemDetailView({
  system,
  allSystems,
  range,
  detail,
  loading,
  error,
  onBack,
  onSelectSystem,
  onChangeRange,
  onRefresh,
}: SystemDetailViewProps) {
  const [servicesExpanded, setServicesExpanded] = useState(false);
  const [serviceQuery, setServiceQuery] = useState("");
  const [serviceFilter, setServiceFilter] = useState<
    "all" | "failed" | "active" | "inactive"
  >("all");

  const timestamps = useMemo(
    () => (detail?.points ?? []).map((p) => p.timestamp),
    [detail],
  );
  const cpuValues = useMemo(
    () => (detail?.points ?? []).map((p) => p.cpuPercent),
    [detail],
  );
  const memValues = useMemo(
    () => (detail?.points ?? []).map((p) => p.memPercent),
    [detail],
  );
  const netSentValues = useMemo(
    () => (detail?.points ?? []).map((p) => p.netSentBps),
    [detail],
  );
  const netRecvValues = useMemo(
    () => (detail?.points ?? []).map((p) => p.netRecvBps),
    [detail],
  );

  const failedServices = useMemo(
    () => (detail?.services ?? []).filter((svc) => svc.state === "failed"),
    [detail],
  );
  const activeServiceCount = useMemo(
    () =>
      (detail?.services ?? []).filter((svc) => svc.state === "active").length,
    [detail],
  );
  const inactiveServiceCount = useMemo(
    () =>
      (detail?.services ?? []).filter((svc) => svc.state === "inactive").length,
    [detail],
  );

  const filteredServices = useMemo(() => {
    const q = serviceQuery.trim().toLowerCase();
    return (detail?.services ?? []).filter((svc) => {
      if (serviceFilter !== "all" && svc.state !== serviceFilter) return false;
      if (q !== "" && !svc.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [detail, serviceFilter, serviceQuery]);

  return (
    <div className="space-y-4">
      {/* Top navigation & quick host switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={onBack}
            className="h-8 gap-1.5 px-2.5 text-muted-foreground hover:text-foreground"
          >
            <ArrowLeftIcon className="size-3.5" />
            All systems
          </Button>
          <div className="hidden h-4 w-px bg-border sm:block" />
          <div
            className="flex flex-wrap items-center gap-1"
            role="tablist"
            aria-label="Switch monitored host"
          >
            {allSystems.map((item) => {
              const selected = item.id === system.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => onSelectSystem(item.id)}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-xs transition-colors",
                    selected
                      ? "bg-secondary font-medium text-foreground"
                      : "text-muted-foreground hover:bg-state-hover hover:text-foreground",
                  )}
                >
                  <span
                    className="size-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: statusDotColor(item.status) }}
                  />
                  <span className="max-w-36 truncate">{item.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div
            className="inline-flex items-center rounded-md border border-border bg-muted/40 p-0.5"
            role="group"
            aria-label="Chart time range"
          >
            {RANGES.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => onChangeRange(option)}
                aria-pressed={range === option}
                className={cn(
                  "cursor-pointer rounded px-2.5 py-1 font-mono text-xs transition-colors",
                  range === option
                    ? "bg-card font-medium text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {option}
              </button>
            ))}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={onRefresh}
            disabled={loading}
            aria-label="Refresh host details"
            className="h-8 gap-1.5 px-2.5"
          >
            <RefreshIcon
              className={cn("size-3.5", loading && "animate-spin")}
            />
            <span className="hidden sm:inline">Refresh</span>
          </Button>
        </div>
      </div>

      {/* Selected host summary strip */}
      <div className="rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="size-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: statusDotColor(system.status) }}
                aria-label={`Status: ${system.status}`}
              />
              <h2 className="truncate text-base font-semibold text-foreground">
                {system.name}
              </h2>
              {system.agentVersion ? (
                <span className="rounded-md border border-border bg-muted/50 px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                  v{system.agentVersion}
                </span>
              ) : null}
              {system.connectionType !== "unknown" ? (
                <span className="rounded-md border border-border bg-muted/50 px-1.5 py-0.5 text-[11px] text-muted-foreground">
                  {system.connectionType === "websocket" ? "WS" : "SSH"}
                </span>
              ) : null}
            </div>
            <p className="text-xs text-muted-foreground">
              {[
                system.osName,
                system.kernel ? `kernel ${system.kernel}` : null,
                system.arch,
              ]
                .filter(Boolean)
                .join(" · ") || "System metadata pending"}
            </p>
            {system.cpuModel ? (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <CpuIcon className="size-3.5 shrink-0 opacity-75" />
                <span className="truncate">
                  {system.cpuModel}
                  {system.cores !== null
                    ? ` (${system.cores}c${system.threads !== null && system.threads !== system.cores ? ` / ${system.threads}t` : ""})`
                    : ""}
                </span>
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
            <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2 py-1 text-muted-foreground">
              <ClockIcon className="size-3.5" />
              Up {formatUptime(system.uptimeSeconds)}
            </span>
            {system.tempCelsius !== null ? (
              <span
                className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2 py-1 font-mono"
                style={{
                  color:
                    system.tempCelsius >= 80
                      ? "var(--destructive-text, var(--destructive))"
                      : system.tempCelsius >= 68
                        ? "var(--warning-text, var(--warning))"
                        : undefined,
                }}
              >
                <ThermometerIcon className="size-3.5" />
                {system.tempCelsius.toFixed(0)}°C
              </span>
            ) : null}
            {system.updatesTotal !== null ? (
              <span
                className="inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono"
                style={
                  (system.updatesSecurity ?? 0) > 0
                    ? {
                        borderColor: "var(--surface-destructive-border, var(--destructive))",
                        backgroundColor: "var(--surface-destructive)",
                        color: "var(--destructive-text, var(--destructive))",
                      }
                    : system.updatesTotal > 0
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
              >
                <PackageIcon className="size-3.5" />
                {system.updatesTotal === 0
                  ? "0 updates"
                  : `${system.updatesTotal} upd`}
              </span>
            ) : null}
          </div>
        </div>

        {/* Live snapshot KPI strip */}
        <div className="mt-3.5 grid grid-cols-2 gap-2.5 border-t border-border pt-3.5 text-xs tabular-nums sm:grid-cols-4">
          <div className="space-y-0.5">
            <div className="text-muted-foreground">CPU</div>
            <div className="font-mono text-sm font-medium text-foreground">
              {formatPercent(system.cpuPercent)}
            </div>
            {system.loadAvg ? (
              <div className="font-mono text-[11px] text-muted-foreground">
                Load {system.loadAvg.map((n) => n.toFixed(2)).join(" · ")}
              </div>
            ) : null}
          </div>
          <div className="space-y-0.5">
            <div className="text-muted-foreground">Memory</div>
            <div className="font-mono text-sm font-medium text-foreground">
              {formatPercent(system.memPercent)}
            </div>
            {system.memUsedGb !== null && system.memTotalGb !== null ? (
              <div className="font-mono text-[11px] text-muted-foreground">
                {formatStorageGb(system.memUsedGb)} /{" "}
                {formatStorageGb(system.memTotalGb)}
              </div>
            ) : null}
          </div>
          <div className="space-y-0.5">
            <div className="text-muted-foreground">Disk</div>
            <div className="font-mono text-sm font-medium text-foreground">
              {formatPercent(system.diskPercent)}
            </div>
            {system.diskUsedGb !== null && system.diskTotalGb !== null ? (
              <div className="font-mono text-[11px] text-muted-foreground">
                {formatStorageGb(system.diskUsedGb)} /{" "}
                {formatStorageGb(system.diskTotalGb)}
              </div>
            ) : null}
          </div>
          <div className="space-y-0.5">
            <div className="text-muted-foreground">Network</div>
            <div className="font-mono text-sm font-medium text-foreground">
              {formatRateBps(system.netTotalBps)}
            </div>
            {system.netSentBps !== null && system.netRecvBps !== null ? (
              <div className="font-mono text-[11px] text-muted-foreground">
                ↑ {formatRateBps(system.netSentBps)} · ↓{" "}
                {formatRateBps(system.netRecvBps)}
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Error banner for detail fetch */}
      {error !== null ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-sm"
          style={{
            borderColor: "var(--surface-destructive-border, var(--destructive))",
            backgroundColor: "var(--surface-destructive)",
            color: "var(--destructive-text, var(--destructive))",
          }}
        >
          <div className="flex items-center gap-2">
            <Icon name="AlertTriangle" className="size-4 shrink-0" />
            <span>{error}</span>
          </div>
          <Button variant="outline" size="sm" onClick={onRefresh} className="h-7">
            Retry
          </Button>
        </div>
      ) : null}

      {/* History charts (CPU, Memory, Network) */}
      {loading && detail === null ? (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="h-[184px] animate-pulse rounded-lg border border-border bg-card/70"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          <SparklineChart
            title="CPU usage"
            timestamps={timestamps}
            series={[
              {
                id: "cpu",
                label: "CPU",
                values: cpuValues,
                stroke: "var(--primary)",
              },
            ]}
            yMax={100}
            formatValue={(v) => `${v.toFixed(1)}%`}
          />
          <SparklineChart
            title="Memory usage"
            timestamps={timestamps}
            series={[
              {
                id: "mem",
                label: "RAM",
                values: memValues,
                stroke: "var(--success)",
              },
            ]}
            yMax={100}
            formatValue={(v) => `${v.toFixed(1)}%`}
          />
          <SparklineChart
            title="Network throughput"
            timestamps={timestamps}
            series={[
              {
                id: "tx",
                label: "TX",
                values: netSentValues,
                stroke: "var(--primary)",
                fillOpacity: 0.16,
              },
              {
                id: "rx",
                label: "RX",
                values: netRecvValues,
                stroke: "var(--warning)",
                fillOpacity: 0.16,
              },
            ]}
            formatValue={(v) => formatRateBps(v)}
          />
        </div>
      )}

      {/* Docker containers table (when host reports containers) */}
      {detail !== null && detail.containers.length > 0 ? (
        <section className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div className="flex items-center gap-2">
              <ContainerIcon className="size-4 text-muted-foreground" />
              <h3 className="text-sm font-medium text-foreground">
                Docker containers
              </h3>
              <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                {detail.containers.length}
              </span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/30 text-[11px] font-medium text-muted-foreground">
                  <th className="px-4 py-2">Container</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">CPU</th>
                  <th className="px-3 py-2 text-right">Memory</th>
                  <th className="hidden px-4 py-2 text-right sm:table-cell">
                    Net
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border tabular-nums">
                {detail.containers.map((container) => (
                  <tr
                    key={container.id}
                    className="transition-colors hover:bg-state-hover"
                  >
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-foreground">
                          {container.name}
                        </span>
                        {container.health === "unhealthy" ? (
                          <span
                            className="rounded px-1.5 py-0.5 text-[10px] font-medium"
                            style={{
                              backgroundColor: "var(--surface-destructive)",
                              color:
                                "var(--destructive-text, var(--destructive))",
                            }}
                          >
                            unhealthy
                          </span>
                        ) : container.health === "healthy" ? (
                          <span
                            className="rounded border border-border px-1.5 py-0.5 text-[10px]"
                            style={{ color: "var(--success)" }}
                          >
                            healthy
                          </span>
                        ) : container.health === "starting" ? (
                          <span
                            className="rounded px-1.5 py-0.5 text-[10px]"
                            style={{
                              backgroundColor: "var(--surface-attention)",
                              color: "var(--warning-text, var(--warning))",
                            }}
                          >
                            starting
                          </span>
                        ) : null}
                        {container.updatable ? (
                          <span
                            className="rounded px-1.5 py-0.5 text-[10px]"
                            style={{
                              backgroundColor: "var(--surface-attention)",
                              color: "var(--warning-text, var(--warning))",
                            }}
                          >
                            update
                          </span>
                        ) : null}
                      </div>
                      {container.image ? (
                        <div className="mt-0.5 max-w-xs truncate font-mono text-[11px] text-muted-foreground">
                          {container.image}
                        </div>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-muted-foreground">
                      {container.status || "—"}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-foreground">
                      {container.cpuPercent.toFixed(2)}%
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-foreground">
                      {formatMemoryMb(container.memoryMb)}
                    </td>
                    <td className="hidden whitespace-nowrap px-4 py-2.5 text-right font-mono text-muted-foreground sm:table-cell">
                      {formatRateBps(container.netBps)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* Systemd services summary + failed highlights + collapsible full list */}
      {detail !== null && detail.services.length > 0 ? (
        <section className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <ServiceIcon className="size-4 text-muted-foreground" />
              <h3 className="text-sm font-medium text-foreground">
                Systemd services
              </h3>
              <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                {activeServiceCount} active
              </span>
              {failedServices.length > 0 ? (
                <span
                  className="rounded-md px-1.5 py-0.5 font-mono text-[11px] font-medium"
                  style={{
                    backgroundColor: "var(--surface-destructive)",
                    color: "var(--destructive-text, var(--destructive))",
                  }}
                >
                  {failedServices.length} failed
                </span>
              ) : null}
              {inactiveServiceCount > 0 ? (
                <span className="rounded-md bg-muted/60 px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                  {inactiveServiceCount} inactive
                </span>
              ) : null}
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setServicesExpanded((prev) => !prev)}
              aria-expanded={servicesExpanded}
              className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
            >
              <span>
                {servicesExpanded
                  ? "Hide full list"
                  : `Show all (${detail.services.length})`}
              </span>
              <Icon
                name={servicesExpanded ? "ChevronDown" : "ChevronRight"}
                className="size-3.5"
              />
            </Button>
          </div>

          {/* Failed services always visible at top */}
          {failedServices.length > 0 ? (
            <div className="border-b border-border p-3">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-medium" style={{ color: "var(--destructive-text, var(--destructive))" }}>
                <Icon name="AlertTriangle" className="size-3.5" />
                Failed services
              </div>
              <div className="space-y-1.5">
                {failedServices.map((svc) => (
                  <div
                    key={svc.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
                    style={{
                      borderColor:
                        "var(--surface-destructive-border, var(--destructive))",
                      backgroundColor: "var(--surface-destructive)",
                    }}
                  >
                    <div className="flex items-center gap-2 font-mono font-medium text-foreground">
                      <span
                        className="size-1.5 rounded-full"
                        style={{ backgroundColor: "var(--destructive)" }}
                      />
                      {svc.name}
                    </div>
                    <span
                      className="font-mono text-[11px]"
                      style={{
                        color: "var(--destructive-text, var(--destructive))",
                      }}
                    >
                      {svc.state} ({svc.sub})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="px-4 py-2.5 text-xs text-muted-foreground">
              All monitored services healthy — no failed units reported.
            </div>
          )}

          {/* Collapsible searchable full list */}
          {servicesExpanded ? (
            <div className="space-y-2.5 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={serviceQuery}
                  onChange={(event) => setServiceQuery(event.target.value)}
                  placeholder="Filter services…"
                  aria-label="Filter systemd services"
                  className="h-8 max-w-xs text-xs"
                />
                <div className="flex items-center gap-1">
                  {(["all", "failed", "active", "inactive"] as const).map(
                    (filterKey) => (
                      <button
                        key={filterKey}
                        type="button"
                        onClick={() => setServiceFilter(filterKey)}
                        className={cn(
                          "cursor-pointer rounded-md px-2 py-1 text-xs capitalize transition-colors",
                          serviceFilter === filterKey
                            ? "bg-secondary font-medium text-foreground"
                            : "text-muted-foreground hover:bg-state-hover hover:text-foreground",
                        )}
                      >
                        {filterKey}
                      </button>
                    ),
                  )}
                </div>
              </div>

              <div className="max-h-80 overflow-auto rounded-lg border border-border">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-card">
                    <tr className="border-b border-border text-[11px] font-medium text-muted-foreground">
                      <th className="px-3 py-2">Unit</th>
                      <th className="px-3 py-2">State</th>
                      <th className="px-3 py-2 text-right">CPU</th>
                      <th className="px-3 py-2 text-right">Memory</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border tabular-nums">
                    {filteredServices.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="px-3 py-4 text-center text-muted-foreground"
                        >
                          No services match the current filter.
                        </td>
                      </tr>
                    ) : (
                      filteredServices.map((svc) => (
                        <tr key={svc.id} className="hover:bg-state-hover">
                          <td className="px-3 py-1.5 font-mono text-foreground">
                            {svc.name}
                          </td>
                          <td className="whitespace-nowrap px-3 py-1.5">
                            <span
                              className="inline-flex items-center gap-1.5 font-mono text-[11px]"
                              style={{
                                color:
                                  svc.state === "failed"
                                    ? "var(--destructive-text, var(--destructive))"
                                    : svc.state === "active"
                                      ? "var(--success)"
                                      : "var(--muted-foreground)",
                              }}
                            >
                              {svc.state}
                              <span className="text-muted-foreground">
                                ({svc.sub})
                              </span>
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-1.5 text-right font-mono text-muted-foreground">
                            {svc.cpuPercent.toFixed(2)}%
                          </td>
                          <td className="whitespace-nowrap px-3 py-1.5 text-right font-mono text-muted-foreground">
                            {formatBytes(svc.memoryBytes)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
