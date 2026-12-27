import { createHash } from "node:crypto";
import type { TimeRange, UnavailableSource } from "./contract.js";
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

interface Login {
  credentialHash: string;
  controller: AbortController;
  result: Promise<CachedToken>;
  readers: number;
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

// An unavailable collection must be distinguishable from a successful empty read.
function optionalRead(
  unavailable: UnavailableSource[],
  source: UnavailableSource,
  signal?: AbortSignal,
) {
  return (cause: unknown): never[] => {
    if (signal?.aborted || !(cause instanceof BeszelClientError)) throw cause;
    unavailable.push(source);
    return [];
  };
}

export class BeszelClient {
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly now: () => number;
  private cached: CachedToken | null = null;
  private inflightAuth: Login | null = null;
  private activeControllers = new Set<AbortController>();

  constructor(options: BeszelClientOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.now = options.now ?? Date.now;
  }

  clearAuth(): void {
    this.cached = null;
    this.inflightAuth?.controller.abort();
    this.inflightAuth = null;
  }

  dispose(): void {
    this.clearAuth();
    for (const controller of this.activeControllers) {
      controller.abort();
    }
    this.activeControllers.clear();
  }

  private async fetchJson<T>(
    url: string,
    init: RequestInit,
    invalidJsonMessage: string,
    externalSignal?: AbortSignal,
  ): Promise<{ status: number; ok: boolean; body: T | null }> {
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

    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.timeoutMs);

    try {
      const response = await this.fetchImpl(url, {
        ...init,
        signal: controller.signal,
      });
      const { status, ok } = response;
      if (!ok) {
        // A retry or refusal only needs the status. Release the response stream.
        void response.body?.cancel().catch(() => {});
        return { status, ok, body: null };
      }

      // Keep timeout, RPC cancellation and plugin disposal active through EOF.
      try {
        const body = (await response.json()) as T;
        return { status, ok, body };
      } catch (cause) {
        if (controller.signal.aborted) throw cause;
        throw new BeszelClientError(invalidJsonMessage, "http", status);
      }
    } catch (cause) {
      if (cause instanceof BeszelClientError) throw cause;
      if (timedOut) {
        throw new BeszelClientError(
          `Beszel Hub request timed out after ${this.timeoutMs / 1000}s`,
          "network",
        );
      }
      if (controller.signal.aborted) {
        throw new BeszelClientError("Request aborted", "network");
      }
      throw new BeszelClientError("Could not reach Beszel Hub", "network");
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
    signal?: AbortSignal,
  ): Promise<Pick<CachedToken, "token">> {
    const baseUrl = normalizeHttpUrl(creds.baseUrl);
    if (baseUrl === null) {
      throw new BeszelClientError("Invalid Beszel Hub URL", "config");
    }

    if ("apiToken" in creds) {
      const token = normalizeBearerToken(creds.apiToken);
      if (token === null) {
        throw new BeszelClientError("Invalid Beszel API token", "config");
      }
      return { token };
    }

    const credentialHash = hashCredentials({ ...creds, baseUrl });
    const nowMs = this.now();

    if (
      this.cached !== null &&
      this.cached.credentialHash === credentialHash &&
      this.cached.expiresAtMs - TOKEN_REFRESH_MARGIN_MS > nowMs
    ) {
      return this.cached;
    }

    if (signal?.aborted) throw new BeszelClientError("Request aborted", "network");
    let login = this.inflightAuth;
    if (
      !login ||
      login.credentialHash !== credentialHash ||
      login.controller.signal.aborted
    ) {
      const controller = new AbortController();
      const result = this.login(
        { ...creds, baseUrl },
        credentialHash,
        controller.signal,
      )
        .then((session) => {
          if (this.inflightAuth?.controller === controller) this.cached = session;
          return session;
        })
        .finally(() => {
          if (this.inflightAuth?.controller === controller) this.inflightAuth = null;
        });
      login = { credentialHash, controller, result, readers: 0 };
      this.inflightAuth = login;
    }

    // A cancelled panel should only release its own wait on the shared login.
    login.readers++;
    let onAbort: (() => void) | undefined;
    try {
      if (!signal) return await login.result;
      const cancelled = new Promise<never>((_, reject) => {
        onAbort = () => reject(new BeszelClientError("Request aborted", "network"));
        signal.addEventListener("abort", onAbort, { once: true });
      });
      return await Promise.race([login.result, cancelled]);
    } finally {
      if (onAbort) signal?.removeEventListener("abort", onAbort);
      login.readers--;
      if (!login.readers && signal?.aborted) login.controller.abort();
    }
  }

  private async login(
    creds: BeszelPasswordCredentials,
    credentialHash: string,
    signal: AbortSignal,
  ): Promise<CachedToken> {
    const { baseUrl } = creds;
    const response = await this.fetchJson<{ token?: unknown }>(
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
      "Beszel returned an unreadable authentication response.",
      signal,
    );

    if (
      response.status === 400 ||
      response.status === 401 ||
      response.status === 403
    ) {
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

    const payload = response.body;
    if (typeof payload?.token !== "string" || payload.token.trim() === "") {
      throw new BeszelClientError(
        "Beszel authentication succeeded without a session token.",
        "auth",
        response.status,
      );
    }

    const expMs = parseJwtExpMs(payload.token);
    return {
      token: payload.token,
      expiresAtMs: expMs ?? this.now() + FALLBACK_TOKEN_TTL_MS,
      credentialHash,
    };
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

    const attempt = (token: string) =>
      this.fetchJson<PocketBaseListResponse<T>>(
        url,
        {
          method: "GET",
          headers: {
            accept: "application/json",
            authorization: `Bearer ${token}`,
          },
        },
        `Beszel returned invalid JSON for ${collection}.`,
        signal,
      );

    const isStaticToken = "apiToken" in creds;
    const session = await this.authenticate(creds, signal);
    let response = await attempt(session.token);
    if (!isStaticToken && (response.status === 401 || response.status === 403)) {
      // Only evict the rejected session. Other reads may already be refreshing
      // it or using a newer session, even when the token strings are identical.
      if (this.cached === session) this.cached = null;
      const refreshed = await this.authenticate(creds, signal);
      response = await attempt(refreshed.token);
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

    const items = response.body?.items;
    if (!Array.isArray(items)) {
      throw new BeszelClientError(
        `Beszel returned an invalid list for ${collection}.`,
        "http",
        response.status,
      );
    }
    return items;
  }

  async fetchOverviewData(
    creds: BeszelCredentials,
    signal?: AbortSignal,
  ): Promise<{
    systems: RawBeszelSystem[];
    details: RawBeszelSystemDetail[];
    latestStats: RawBeszelSystemStat[];
    alerts: RawBeszelAlert[];
    unavailable: UnavailableSource[];
  }> {
    const unavailable: UnavailableSource[] = [];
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
      ).catch(optionalRead(unavailable, "latestStats", signal)),
      this.listCollection<RawBeszelAlert>(
        creds,
        "alerts",
        {
          perPage: "100",
          filter: "(triggered=true)",
          fields: "id,name,system,value,min,triggered",
        },
        signal,
      ).catch(optionalRead(unavailable, "alerts", signal)),
    ]);

    return { systems, details, latestStats, alerts, unavailable };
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
    unavailable: UnavailableSource[];
  }> {
    const unavailable: UnavailableSource[] = [];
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
      ).catch(optionalRead(unavailable, "containers", signal)),
      this.listCollection<RawBeszelSystemdService>(
        creds,
        "systemd_services",
        {
          perPage: "500",
          filter: systemFilter,
          fields: "id,system,name,state,sub,cpu,memory",
        },
        signal,
      ).catch(optionalRead(unavailable, "services", signal)),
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
      ).catch(optionalRead(unavailable, "history", signal));
      if (fallbackStats.length > stats.length) {
        stats = fallbackStats;
      }
    }

    return { stats, containers, services, unavailable };
  }
}
