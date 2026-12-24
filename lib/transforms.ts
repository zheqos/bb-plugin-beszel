import type {
  BeszelActiveAlert,
  BeszelContainer,
  BeszelOverviewSummary,
  BeszelStatPoint,
  BeszelSystemDetailResponse,
  BeszelSystemOverview,
  BeszelSystemdService,
  ConnectionType,
  ContainerHealth,
  SystemStatus,
  SystemdState,
  SystemdSubState,
  TimeRange,
} from "./contract.js";

const BYTES_PER_GIB = 1024 ** 3;
const BYTES_PER_MIB = 1024 ** 2;

export interface RawBeszelSystem {
  id: string;
  name?: unknown;
  status?: unknown;
  updated?: unknown;
  info?: unknown;
}

export interface RawBeszelSystemDetail {
  id?: unknown;
  system?: unknown;
  hostname?: unknown;
  os_name?: unknown;
  kernel?: unknown;
  cpu?: unknown;
  cores?: unknown;
  threads?: unknown;
  arch?: unknown;
  memory?: unknown;
}

export interface RawBeszelSystemStat {
  id?: unknown;
  system?: unknown;
  type?: unknown;
  created?: unknown;
  stats?: unknown;
}

export interface RawBeszelContainer {
  id?: unknown;
  system?: unknown;
  name?: unknown;
  image?: unknown;
  status?: unknown;
  ports?: unknown;
  updatable?: unknown;
  health?: unknown;
  cpu?: unknown;
  memory?: unknown;
  net?: unknown;
}

export interface RawBeszelSystemdService {
  id?: unknown;
  system?: unknown;
  name?: unknown;
  state?: unknown;
  sub?: unknown;
  cpu?: unknown;
  memory?: unknown;
}

export interface RawBeszelAlert {
  id?: unknown;
  name?: unknown;
  system?: unknown;
  value?: unknown;
  min?: unknown;
  triggered?: unknown;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

export function finiteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return null;
}

export function finiteInt(value: unknown): number | null {
  const num = finiteNumber(value);
  return num === null ? null : Math.trunc(num);
}

export function cleanString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export function normalizePercent(value: unknown): number | null {
  const num = finiteNumber(value);
  if (num === null) return null;
  return Math.round(Math.max(0, Math.min(100, num)) * 100) / 100;
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function parseSystemStatus(value: unknown): SystemStatus {
  if (value === "up" || value === "down" || value === "paused" || value === "pending") {
    return value;
  }
  return "down";
}

export function parseConnectionType(value: unknown): ConnectionType {
  const num = finiteInt(value);
  if (num === 2) return "websocket";
  if (num === 1) return "ssh";
  return "unknown";
}

export function parseContainerHealth(value: unknown): ContainerHealth {
  const num = finiteInt(value);
  if (num === 1) return "starting";
  if (num === 2) return "healthy";
  if (num === 3) return "unhealthy";
  return "none";
}

export function parseSystemdState(value: unknown): SystemdState {
  switch (finiteInt(value)) {
    case 0:
      return "active";
    case 1:
      return "inactive";
    case 2:
      return "failed";
    case 3:
      return "activating";
    case 4:
      return "deactivating";
    case 5:
      return "reloading";
    default:
      return "unknown";
  }
}

export function parseSystemdSub(value: unknown): SystemdSubState {
  switch (finiteInt(value)) {
    case 0:
      return "dead";
    case 1:
      return "running";
    case 2:
      return "exited";
    case 3:
      return "failed";
    default:
      return "unknown";
  }
}

function parseLoadAvg(value: unknown): [number, number, number] | null {
  if (!Array.isArray(value) || value.length < 3) return null;
  const a = finiteNumber(value[0]);
  const b = finiteNumber(value[1]);
  const c = finiteNumber(value[2]);
  if (a === null || b === null || c === null) return null;
  return [round2(a), round2(b), round2(c)];
}

function parseIntPair(value: unknown): [number, number] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const first = finiteInt(value[0]);
  if (first === null) return null;
  const second = value.length > 1 ? (finiteInt(value[1]) ?? 0) : 0;
  return [Math.max(0, first), Math.max(0, second)];
}

function extractNetworkPair(stats: Record<string, unknown>): {
  sentBps: number | null;
  recvBps: number | null;
} {
  if (Array.isArray(stats.b) && stats.b.length >= 2) {
    const sent = finiteNumber(stats.b[0]);
    const recv = finiteNumber(stats.b[1]);
    if (sent !== null && recv !== null) {
      return { sentBps: Math.max(0, sent), recvBps: Math.max(0, recv) };
    }
  }
  // Legacy Beszel agents reported ns/nr in MB/s.
  const ns = finiteNumber(stats.ns);
  const nr = finiteNumber(stats.nr);
  if (ns !== null || nr !== null) {
    return {
      sentBps: Math.max(0, (ns ?? 0) * BYTES_PER_MIB),
      recvBps: Math.max(0, (nr ?? 0) * BYTES_PER_MIB),
    };
  }
  return { sentBps: null, recvBps: null };
}

function extractMaxTemp(tempField: unknown): number | null {
  const direct = finiteNumber(tempField);
  if (direct !== null) return round2(direct);
  const rec = asRecord(tempField);
  let max: number | null = null;
  for (const val of Object.values(rec)) {
    const n = finiteNumber(val);
    if (n !== null && (max === null || n > max)) {
      max = n;
    }
  }
  return max === null ? null : round2(max);
}

export function normalizeTimestamp(raw: unknown): string {
  const str = cleanString(raw);
  if (str === null) return new Date(0).toISOString();
  // PocketBase returns "YYYY-MM-DD HH:MM:SS.sssZ"
  const normalized = str.includes(" ") && !str.includes("T") ? str.replace(" ", "T") : str;
  const parsed = Date.parse(normalized);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : str;
}

export function buildSystemOverviews(args: {
  systems: RawBeszelSystem[];
  details: RawBeszelSystemDetail[];
  latestStats: RawBeszelSystemStat[];
}): BeszelSystemOverview[] {
  const detailsBySystem = new Map<string, RawBeszelSystemDetail>();
  for (const detail of args.details) {
    const sid = cleanString(detail.system) ?? cleanString(detail.id);
    if (sid !== null) detailsBySystem.set(sid, detail);
  }

  // latestStats may contain multiple rows per system; keep the newest created per system.
  const latestStatBySystem = new Map<
    string,
    { createdMs: number; stats: Record<string, unknown> }
  >();
  for (const row of args.latestStats) {
    const sid = cleanString(row.system);
    if (sid === null) continue;
    const createdIso = normalizeTimestamp(row.created);
    const createdMs = Date.parse(createdIso);
    const prev = latestStatBySystem.get(sid);
    if (prev === undefined || (Number.isFinite(createdMs) && createdMs > prev.createdMs)) {
      latestStatBySystem.set(sid, {
        createdMs: Number.isFinite(createdMs) ? createdMs : 0,
        stats: asRecord(row.stats),
      });
    }
  }

  return args.systems.map((sys) => {
    const info = asRecord(sys.info);
    const detail = detailsBySystem.get(sys.id);
    const stat = latestStatBySystem.get(sys.id)?.stats ?? {};
    const status = parseSystemStatus(sys.status);

    const cpuPercent = normalizePercent(info.cpu ?? stat.cpu);
    const memPercent = normalizePercent(info.mp ?? stat.mp);
    const diskPercent = normalizePercent(info.dp ?? stat.dp);

    // Prefer detailed memory numbers from latest stat, fall back to system_details.memory bytes.
    const detailMemBytes = finiteNumber(detail?.memory);
    let memTotalGb = finiteNumber(stat.m);
    let memUsedGb = finiteNumber(stat.mu);
    if (memTotalGb === null && Array.isArray(stat.mem) && stat.mem.length >= 2) {
      const totalB = finiteNumber(stat.mem[0]);
      const usedB = finiteNumber(stat.mem[1]);
      if (totalB !== null && totalB > 0) memTotalGb = round2(totalB / BYTES_PER_GIB);
      if (usedB !== null && usedB >= 0) memUsedGb = round2(usedB / BYTES_PER_GIB);
    }
    if (memTotalGb === null && detailMemBytes !== null && detailMemBytes > 0) {
      memTotalGb = round2(detailMemBytes / BYTES_PER_GIB);
    }
    if (memUsedGb === null && memTotalGb !== null && memPercent !== null) {
      memUsedGb = round2((memTotalGb * memPercent) / 100);
    }

    const diskTotalGb = finiteNumber(stat.d);
    const diskUsedGb = finiteNumber(stat.du);

    const { sentBps, recvBps } = extractNetworkPair(stat);
    const infoNetTotal = finiteNumber(info.bb);
    const netTotalBps =
      infoNetTotal !== null
        ? Math.max(0, infoNetTotal)
        : sentBps !== null && recvBps !== null
          ? sentBps + recvBps
          : null;

    const tempCelsius = extractMaxTemp(info.dt ?? stat.t);
    const pu = parseIntPair(info.pu);
    const sv = parseIntPair(info.sv);

    return {
      id: sys.id,
      name: cleanString(sys.name) ?? sys.id,
      status,
      hostname: cleanString(detail?.hostname),
      osName: cleanString(detail?.os_name),
      kernel: cleanString(detail?.kernel),
      cpuModel: cleanString(detail?.cpu),
      cores: finiteInt(detail?.cores),
      threads: finiteInt(detail?.threads) ?? finiteInt(info.t),
      arch: cleanString(detail?.arch),
      agentVersion: cleanString(info.v),
      connectionType: parseConnectionType(info.ct),
      uptimeSeconds: finiteNumber(info.u),
      cpuPercent,
      memPercent,
      memUsedGb: memUsedGb === null ? null : round2(memUsedGb),
      memTotalGb: memTotalGb === null ? null : round2(memTotalGb),
      diskPercent,
      diskUsedGb: diskUsedGb === null ? null : round2(diskUsedGb),
      diskTotalGb: diskTotalGb === null ? null : round2(diskTotalGb),
      loadAvg: parseLoadAvg(info.la ?? stat.la),
      netTotalBps,
      netSentBps: sentBps,
      netRecvBps: recvBps,
      tempCelsius,
      updatesTotal: pu ? pu[0] : null,
      updatesSecurity: pu ? pu[1] : null,
      servicesTotal: sv ? sv[0] : null,
      servicesFailed: sv ? sv[1] : null,
      updatedAt: normalizeTimestamp(sys.updated),
    };
  });
}

export function transformActiveAlerts(
  alerts: RawBeszelAlert[],
  systems: BeszelSystemOverview[],
): BeszelActiveAlert[] {
  const nameById = new Map(systems.map((s) => [s.id, s.name]));
  const result: BeszelActiveAlert[] = [];
  for (const row of alerts) {
    if (row.triggered !== true) continue;
    const id = cleanString(row.id);
    const systemId = cleanString(row.system);
    const name = cleanString(row.name);
    if (id === null || systemId === null || name === null) continue;
    result.push({
      id,
      name,
      systemId,
      systemName: nameById.get(systemId) ?? systemId,
      value: finiteNumber(row.value) ?? 0,
      min: finiteNumber(row.min) ?? 0,
      triggered: true,
    });
  }
  return result.slice(0, 100);
}

export function buildOverviewSummary(
  systems: BeszelSystemOverview[],
  alerts: BeszelActiveAlert[],
): BeszelOverviewSummary {
  let onlineSystems = 0;
  let downSystems = 0;
  let pausedSystems = 0;
  let totalUpdates = 0;
  let securityUpdates = 0;
  let failedServices = 0;

  for (const sys of systems) {
    if (sys.status === "up") onlineSystems += 1;
    else if (sys.status === "paused") pausedSystems += 1;
    else downSystems += 1;

    if (sys.updatesTotal !== null) totalUpdates += sys.updatesTotal;
    if (sys.updatesSecurity !== null) securityUpdates += sys.updatesSecurity;
    if (sys.servicesFailed !== null) failedServices += sys.servicesFailed;
  }

  return {
    totalSystems: systems.length,
    onlineSystems,
    downSystems,
    pausedSystems,
    totalUpdates,
    securityUpdates,
    failedServices,
    activeAlerts: alerts.length,
  };
}

export function transformStatPoints(
  rows: RawBeszelSystemStat[],
  maxPoints = 96,
): BeszelStatPoint[] {
  const parsed: Array<{ ms: number; point: BeszelStatPoint }> = [];
  for (const row of rows) {
    const stats = asRecord(row.stats);
    const timestamp = normalizeTimestamp(row.created);
    const ms = Date.parse(timestamp);
    const { sentBps, recvBps } = extractNetworkPair(stats);
    parsed.push({
      ms: Number.isFinite(ms) ? ms : 0,
      point: {
        timestamp,
        cpuPercent: normalizePercent(stats.cpu) ?? 0,
        memPercent: normalizePercent(stats.mp) ?? 0,
        diskPercent: normalizePercent(stats.dp) ?? 0,
        netSentBps: sentBps ?? 0,
        netRecvBps: recvBps ?? 0,
        tempCelsius: extractMaxTemp(stats.t),
      },
    });
  }

  parsed.sort((a, b) => a.ms - b.ms);
  const ordered = parsed.map((entry) => entry.point);
  return downsamplePoints(ordered, maxPoints);
}

export function downsamplePoints(
  points: BeszelStatPoint[],
  maxPoints: number,
): BeszelStatPoint[] {
  if (points.length <= maxPoints || maxPoints < 2) {
    return points;
  }
  const sampled: BeszelStatPoint[] = [];
  const step = (points.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i += 1) {
    const index = Math.min(points.length - 1, Math.round(i * step));
    sampled.push(points[index]!);
  }
  return sampled;
}

const CONTAINER_HEALTH_RANK: Record<ContainerHealth, number> = {
  unhealthy: 0,
  starting: 1,
  healthy: 2,
  none: 3,
};

export function transformContainers(
  rows: RawBeszelContainer[],
): BeszelContainer[] {
  const items: BeszelContainer[] = [];
  for (const row of rows) {
    const id = cleanString(row.id);
    const name = cleanString(row.name);
    if (id === null || name === null) continue;
    items.push({
      id,
      name,
      image: cleanString(row.image) ?? "",
      status: cleanString(row.status) ?? "",
      ports: cleanString(row.ports) ?? "",
      updatable: row.updatable === true,
      health: parseContainerHealth(row.health),
      cpuPercent: round2(Math.max(0, finiteNumber(row.cpu) ?? 0)),
      memoryMb: round2(Math.max(0, finiteNumber(row.memory) ?? 0)),
      netBps: Math.max(0, finiteNumber(row.net) ?? 0),
    });
  }

  items.sort((a, b) => {
    const healthDiff =
      CONTAINER_HEALTH_RANK[a.health] - CONTAINER_HEALTH_RANK[b.health];
    if (healthDiff !== 0) return healthDiff;
    if (b.cpuPercent !== a.cpuPercent) return b.cpuPercent - a.cpuPercent;
    if (b.memoryMb !== a.memoryMb) return b.memoryMb - a.memoryMb;
    return a.name.localeCompare(b.name);
  });

  return items.slice(0, 200);
}

const SYSTEMD_STATE_RANK: Record<SystemdState, number> = {
  failed: 0,
  activating: 1,
  deactivating: 2,
  reloading: 3,
  active: 4,
  inactive: 5,
  unknown: 6,
};

export function transformSystemdServices(
  rows: RawBeszelSystemdService[],
): BeszelSystemdService[] {
  const items: BeszelSystemdService[] = [];
  for (const row of rows) {
    const id = cleanString(row.id);
    const name = cleanString(row.name);
    if (id === null || name === null) continue;
    items.push({
      id,
      name,
      state: parseSystemdState(row.state),
      sub: parseSystemdSub(row.sub),
      cpuPercent: round2(Math.max(0, finiteNumber(row.cpu) ?? 0)),
      memoryBytes: Math.max(0, Math.round(finiteNumber(row.memory) ?? 0)),
    });
  }

  items.sort((a, b) => {
    const stateDiff = SYSTEMD_STATE_RANK[a.state] - SYSTEMD_STATE_RANK[b.state];
    if (stateDiff !== 0) return stateDiff;
    if (b.memoryBytes !== a.memoryBytes) return b.memoryBytes - a.memoryBytes;
    return a.name.localeCompare(b.name);
  });

  return items.slice(0, 500);
}

export function rangeQuerySpec(
  range: TimeRange,
  nowMs = Date.now(),
): {
  primaryType: "1m" | "10m" | "20m";
  sinceFilter: string;
} {
  const hours = range === "1h" ? 1 : range === "12h" ? 12 : 24;
  const primaryType = range === "1h" ? "1m" : range === "12h" ? "10m" : "20m";
  const since = new Date(nowMs - hours * 60 * 60 * 1000);
  // PocketBase datetime comparison uses "YYYY-MM-DD HH:MM:SS" in UTC.
  const sinceFilter = since.toISOString().replace("T", " ").slice(0, 19);
  return { primaryType, sinceFilter };
}

export function emptyOverviewSummary(): BeszelOverviewSummary {
  return {
    totalSystems: 0,
    onlineSystems: 0,
    downSystems: 0,
    pausedSystems: 0,
    totalUpdates: 0,
    securityUpdates: 0,
    failedServices: 0,
    activeAlerts: 0,
  };
}

export function buildSystemDetailResponse(args: {
  systemId: string;
  range: TimeRange;
  fetchedAt: string;
  stats: RawBeszelSystemStat[];
  containers: RawBeszelContainer[];
  services: RawBeszelSystemdService[];
}): BeszelSystemDetailResponse {
  return {
    systemId: args.systemId,
    range: args.range,
    fetchedAt: args.fetchedAt,
    points: transformStatPoints(args.stats, 96),
    containers: transformContainers(args.containers),
    services: transformSystemdServices(args.services),
  };
}
