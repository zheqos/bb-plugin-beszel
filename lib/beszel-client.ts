import { createHash } from "node:crypto";
import type { TimeRange } from "./contract.js";
import {
  rangeQuerySpec,
  type RawBeszelAlert,
  type RawBeszelContainer,
  type RawBeszelSystem,
  type RawBeszelSystemDetail,
  type RawBeszelSystemStat,
  type RawBeszelSystemdService,
} from "./transforms.js";

export interface BeszelPasswordCredentials {
  baseUrl: string;
  email: string;
  password: string;
}

export interface BeszelTokenCredentials {
  baseUrl: string;
  apiToken: string;
}

export type BeszelCredentials =
  | BeszelPasswordCredentials
  | BeszelTokenCredentials;

export interface BeszelClientOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  now?: () => number;
}

interface CachedToken {
  token: string;
  expiresAtMs: number;
  credentialHash: string;
}

interface PocketBaseListResponse<T> {
  items?: T[];
  totalItems?: number;
}

export class BeszelClientError extends Error {
  readonly status: number | null;
  readonly kind: "config" | "auth" | "network" | "http";

  constructor(
    message: string,
    kind: "config" | "auth" | "network" | "http",
    status: number | null = null,
  ) {
    super(message);
    this.name = "BeszelClientError";
    this.kind = kind;
    this.status = status;
  }
}

const DEFAULT_TIMEOUT_MS = 7_000;
const TOKEN_REFRESH_MARGIN_MS = 60_000;
const FALLBACK_TOKEN_TTL_MS = 10 * 60_000;

export function normalizeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

export function normalizeBearerToken(raw: string): string | null {
  const trimmed = raw.trim().replace(/^Bearer\s+/i, "").trim();
  if (trimmed === "" || /[\s\r\n]/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function parseJwtExpMs(token: string): number | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const payloadJson = Buffer.from(parts[1]!, "base64url").toString("utf8");
    const payload = JSON.parse(payloadJson) as { exp?: unknown };
    if (typeof payload.exp === "number" && Number.isFinite(payload.exp)) {
      return payload.exp * 1000;
    }
    return null;
  } catch {
    return null;
  }
}

function hashCredentials(creds: BeszelPasswordCredentials): string {
  return createHash("sha256")
    .update(`${creds.baseUrl}\0${creds.email}\0${creds.password}`)
    .digest("hex");
}

function escapePocketBaseValue(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll("'", "\\'");
}

export class BeszelClient {
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly now: () => number;
  private cached: CachedToken | null = null;
  private inflightAuth: Promise<CachedToken> | null = null;
  private inflightAuthKey: string | null = null;
  private activeControllers = new Set<AbortController>();

  constructor(options: BeszelClientOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.now = options.now ?? Date.now;
  }

  clearAuth(): void {
    this.cached = null;
    this.inflightAuth = null;
    this.inflightAuthKey = null;
  }

  dispose(): void {
    this.clearAuth();
    for (const controller of this.activeControllers) {
      controller.abort();
    }
    this.activeControllers.clear();
  }

  private async fetchWithTimeout(
    url: string,
    init: RequestInit,
    externalSignal?: AbortSignal,
  ): Promise<Response> {
    const controller = new AbortController();
    this.activeControllers.add(controller);

    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        this.activeControllers.delete(controller);
        throw new BeszelClientError("Request aborted", "network");
      }
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }

    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await this.fetchImpl(url, {
        ...init,
        signal: controller.signal,
      });
    } catch (cause) {
      if (controller.signal.aborted && !externalSignal?.aborted) {
        throw new BeszelClientError(
          `Beszel Hub request timed out after ${Math.round(this.timeoutMs / 1000)}s`,
          "network",
        );
      }
      const detail =
        cause instanceof Error && cause.message
          ? cause.message
          : "network error";
      throw new BeszelClientError(
        `Could not reach Beszel Hub (${detail})`,
        "network",
      );
    } finally {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener("abort", onExternalAbort);
      }
      this.activeControllers.delete(controller);
    }
  }

  private async authenticate(
    creds: BeszelCredentials,
    forceRefresh: boolean,
    signal?: AbortSignal,
  ): Promise<string> {
    const baseUrl = normalizeHttpUrl(creds.baseUrl);
    if (baseUrl === null) {
      throw new BeszelClientError("Invalid Beszel Hub URL", "config");
    }

    if ("apiToken" in creds) {
      const token = normalizeBearerToken(creds.apiToken);
      if (token === null) {
        throw new BeszelClientError("Invalid Beszel API token", "config");
      }
      return token;
    }

    const credentialHash = hashCredentials({ ...creds, baseUrl });
    const nowMs = this.now();

    if (
      !forceRefresh &&
      this.cached !== null &&
      this.cached.credentialHash === credentialHash &&
      this.cached.expiresAtMs - TOKEN_REFRESH_MARGIN_MS > nowMs
    ) {
      return this.cached.token;
    }

    if (
      !forceRefresh &&
      this.inflightAuth !== null &&
      this.inflightAuthKey === credentialHash
    ) {
      const resolved = await this.inflightAuth;
      return resolved.token;
    }

    const loginPromise = (async (): Promise<CachedToken> => {
      const response = await this.fetchWithTimeout(
        `${baseUrl}/api/collections/users/auth-with-password`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "application/json",
          },
          body: JSON.stringify({
            identity: creds.email,
            password: creds.password,
          }),
        },
        signal,
      );

      if (response.status === 400 || response.status === 401 || response.status === 403) {
        throw new BeszelClientError(
          "Beszel authentication failed — check email and password in plugin settings.",
          "auth",
          response.status,
        );
      }
      if (!response.ok) {
        throw new BeszelClientError(
          `Beszel authentication failed (HTTP ${response.status}).`,
          "http",
          response.status,
        );
      }

      let payload: { token?: unknown };
      try {
        payload = (await response.json()) as { token?: unknown };
      } catch {
        throw new BeszelClientError(
          "Beszel returned an unreadable authentication response.",
          "http",
          response.status,
        );
      }

      if (typeof payload.token !== "string" || payload.token.trim() === "") {
        throw new BeszelClientError(
          "Beszel authentication succeeded without a session token.",
          "auth",
          response.status,
        );
      }

      const expMs = parseJwtExpMs(payload.token);
      const next: CachedToken = {
        token: payload.token,
        expiresAtMs: expMs ?? this.now() + FALLBACK_TOKEN_TTL_MS,
        credentialHash,
      };
      this.cached = next;
      return next;
    })();

    this.inflightAuth = loginPromise;
    this.inflightAuthKey = credentialHash;

    try {
      const resolved = await loginPromise;
      return resolved.token;
    } finally {
      if (this.inflightAuth === loginPromise) {
        this.inflightAuth = null;
        this.inflightAuthKey = null;
      }
    }
  }

  async listCollection<T>(
    creds: BeszelCredentials,
    collection: string,
    params: Record<string, string>,
    signal?: AbortSignal,
  ): Promise<T[]> {
    const baseUrl = normalizeHttpUrl(creds.baseUrl);
    if (baseUrl === null) {
      throw new BeszelClientError("Invalid Beszel Hub URL", "config");
    }

    const search = new URLSearchParams(params);
    const url = `${baseUrl}/api/collections/${encodeURIComponent(collection)}/records?${search.toString()}`;

    const attempt = async (forceRefresh: boolean): Promise<Response> => {
      const token = await this.authenticate(creds, forceRefresh, signal);
      return this.fetchWithTimeout(
        url,
        {
          method: "GET",
          headers: {
            accept: "application/json",
            authorization: `Bearer ${token}`,
          },
        },
        signal,
      );
    };

    const isStaticToken = "apiToken" in creds;
    let response = await attempt(false);
    if (!isStaticToken && (response.status === 401 || response.status === 403)) {
      // Transparently re-authenticate once on expired/revoked session token.
      this.clearAuth();
      response = await attempt(true);
    }

    if (response.status === 401 && isStaticToken) {
      throw new BeszelClientError(
        "Beszel API token was rejected or expired — check or regenerate the token in plugin settings.",
        "auth",
        response.status,
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new BeszelClientError(
        `Beszel denied read access to ${collection} (HTTP ${response.status}).`,
        "auth",
        response.status,
      );
    }
    if (!response.ok) {
      throw new BeszelClientError(
        `Beszel query failed for ${collection} (HTTP ${response.status}).`,
        "http",
        response.status,
      );
    }

    let body: PocketBaseListResponse<T>;
    try {
      body = (await response.json()) as PocketBaseListResponse<T>;
    } catch {
      throw new BeszelClientError(
        `Beszel returned invalid JSON for ${collection}.`,
        "http",
        response.status,
      );
    }

    return Array.isArray(body.items) ? body.items : [];
  }

  async fetchOverviewData(
    creds: BeszelCredentials,
    signal?: AbortSignal,
  ): Promise<{
    systems: RawBeszelSystem[];
    details: RawBeszelSystemDetail[];
    latestStats: RawBeszelSystemStat[];
    alerts: RawBeszelAlert[];
  }> {
    // Prime authentication once before fanning out parallel collection reads.
    await this.authenticate(creds, false, signal);

    const [systems, details, latestStats, alerts] = await Promise.all([
      this.listCollection<RawBeszelSystem>(
        creds,
        "systems",
        {
          perPage: "100",
          sort: "created",
          fields: "id,name,status,updated,info",
        },
        signal,
      ),
      this.listCollection<RawBeszelSystemDetail>(
        creds,
        "system_details",
        {
          perPage: "100",
          fields: "id,system,hostname,os_name,kernel,cpu,cores,threads,arch,memory",
        },
        signal,
      ),
      this.listCollection<RawBeszelSystemStat>(
        creds,
        "system_stats",
        {
          perPage: "40",
          sort: "-created",
          filter: "(type='1m')",
          fields: "system,created,stats",
        },
        signal,
      ).catch(() => [] as RawBeszelSystemStat[]),
      this.listCollection<RawBeszelAlert>(
        creds,
        "alerts",
        {
          perPage: "100",
          filter: "(triggered=true)",
          fields: "id,name,system,value,min,triggered",
        },
        signal,
      ).catch(() => [] as RawBeszelAlert[]),
    ]);

    return { systems, details, latestStats, alerts };
  }

  async fetchSystemDetailData(
    creds: BeszelCredentials,
    systemId: string,
    range: TimeRange,
    signal?: AbortSignal,
  ): Promise<{
    stats: RawBeszelSystemStat[];
    containers: RawBeszelContainer[];
    services: RawBeszelSystemdService[];
  }> {
    await this.authenticate(creds, false, signal);

    const safeId = escapePocketBaseValue(systemId);
    const { primaryType, sinceFilter } = rangeQuerySpec(range, this.now());
    const statsFilter = `(system='${safeId}' && type='${primaryType}' && created>='${sinceFilter}')`;
    const systemFilter = `(system='${safeId}')`;

    const [primaryStats, containers, services] = await Promise.all([
      this.listCollection<RawBeszelSystemStat>(
        creds,
        "system_stats",
        {
          perPage: "120",
          sort: "created",
          filter: statsFilter,
          fields: "system,type,created,stats",
        },
        signal,
      ),
      this.listCollection<RawBeszelContainer>(
        creds,
        "containers",
        {
          perPage: "200",
          filter: systemFilter,
          fields: "id,system,name,image,status,ports,updatable,health,cpu,memory,net",
        },
        signal,
      ).catch(() => [] as RawBeszelContainer[]),
      this.listCollection<RawBeszelSystemdService>(
        creds,
        "systemd_services",
        {
          perPage: "500",
          filter: systemFilter,
          fields: "id,system,name,state,sub,cpu,memory",
        },
        signal,
      ).catch(() => [] as RawBeszelSystemdService[]),
    ]);

    let stats = primaryStats;
    // If higher-granularity rollups (10m/20m) haven't accumulated enough points yet
    // (for example, on a freshly deployed Beszel hub), fall back to recent 1m points.
    if (stats.length < 2 && primaryType !== "1m") {
      const fallbackFilter = `(system='${safeId}' && type='1m' && created>='${sinceFilter}')`;
      const fallbackStats = await this.listCollection<RawBeszelSystemStat>(
        creds,
        "system_stats",
        {
          perPage: "300",
          sort: "-created",
          filter: fallbackFilter,
          fields: "system,type,created,stats",
        },
        signal,
      ).catch(() => [] as RawBeszelSystemStat[]);
      if (fallbackStats.length > stats.length) {
        stats = fallbackStats;
      }
    }

    return { stats, containers, services };
  }
}
