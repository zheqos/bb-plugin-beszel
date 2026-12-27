import {
  experimental_PluginRpcRefusal,
  type BbPluginApi,
} from "@get-bb/plugin-sdk";
import { z } from "zod";
import {
  BeszelClient,
  BeszelClientError,
  normalizeBearerToken,
  normalizeHttpUrl,
  type BeszelClientOptions,
  type BeszelCredentials,
} from "./lib/beszel-client.js";
import { rpcContract } from "./lib/contract.js";
import {
  buildOverviewSummary,
  buildSystemDetailResponse,
  buildSystemOverviews,
  emptyOverviewSummary,
  transformActiveAlerts,
} from "./lib/transforms.js";

export { rpcContract } from "./lib/contract.js";
export type {
  BeszelActiveAlert,
  BeszelContainer,
  BeszelOverviewResponse,
  BeszelOverviewSummary,
  BeszelStatPoint,
  BeszelSystemDetailResponse,
  BeszelSystemOverview,
  BeszelSystemdService,
  TimeRange,
} from "./lib/contract.js";

const optionalHttpUrlSchema = z
  .string()
  .trim()
  .refine(
    (value) => value === "" || normalizeHttpUrl(value) !== null,
    "Must be empty or a valid http:// or https:// URL",
  );

const optionalEmailSchema = z
  .string()
  .trim()
  .refine(
    (value) => value === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
    "Must be empty or a valid email address",
  );

const refreshIntervalSchema = z.number().int().min(5).max(300);

export interface BeszelPluginFactoryOptions {
  clientOptions?: BeszelClientOptions;
}

export function createBeszelPlugin(options: BeszelPluginFactoryOptions = {}) {
  return async function plugin(bb: BbPluginApi) {
    const client = new BeszelClient(options.clientOptions);

    const settings = bb.settings.define({
      beszelUrl: {
        type: "string",
        label: "Beszel Hub URL (server-side)",
        experimental_schema: optionalHttpUrlSchema,
        default: "",
      },
      publicUrl: {
        type: "string",
        label: "Public Beszel URL (Open Beszel button)",
        experimental_schema: optionalHttpUrlSchema,
        default: "",
      },
      email: {
        type: "string",
        label: "Beszel account email",
        experimental_schema: optionalEmailSchema,
        default: "",
      },
      password: {
        type: "string",
        label: "Beszel account password",
        secret: true,
      },
      apiToken: {
        type: "string",
        label: "Beszel API token (optional — for OIDC / DISABLE_PASSWORD_AUTH)",
        secret: true,
      },
      refreshIntervalSeconds: {
        type: "number",
        label: "Auto-refresh interval (seconds, only while panel is open)",
        experimental_schema: refreshIntervalSchema,
        default: 15,
      },
    });

    settings.onChange((next, prev) => {
      if (
        next.beszelUrl !== prev.beszelUrl ||
        next.email !== prev.email ||
        next.password !== prev.password ||
        next.apiToken !== prev.apiToken
      ) {
        client.clearAuth();
        bb.log.info("Beszel connection settings updated; cleared cached token");
      }
    });

    async function readConfig(): Promise<{
      credentials: BeszelCredentials | null;
      publicUrl: string | null;
      refreshIntervalSeconds: number;
    }> {
      const current = await settings.get();
      const baseUrl = normalizeHttpUrl(current.beszelUrl);
      const email = current.email.trim();
      const password =
        typeof current.password === "string" ? current.password : "";
      const apiToken =
        typeof current.apiToken === "string"
          ? normalizeBearerToken(current.apiToken)
          : null;
      const publicUrl = normalizeHttpUrl(current.publicUrl);
      const refreshIntervalSeconds =
        Number.isInteger(current.refreshIntervalSeconds) &&
        current.refreshIntervalSeconds >= 5 &&
        current.refreshIntervalSeconds <= 300
          ? current.refreshIntervalSeconds
          : 15;

      const credentials: BeszelCredentials | null =
        baseUrl !== null && apiToken !== null
          ? { baseUrl, apiToken }
          : baseUrl !== null && email !== "" && password !== ""
            ? { baseUrl, email, password }
            : null;

      return { credentials, publicUrl, refreshIntervalSeconds };
    }

    function toSafeError(cause: unknown, action: string): Error {
      if (cause instanceof experimental_PluginRpcRefusal) {
        return cause;
      }
      if (cause instanceof BeszelClientError) {
        bb.log.warn(`${action}: ${cause.message}`);
        return new Error(cause.message);
      }
      const message =
        cause instanceof Error && cause.message
          ? cause.message
          : "Unexpected error querying Beszel Hub";
      bb.log.error(`${action}: ${message}`);
      return new Error(message);
    }

    // Strictly on-demand RPC — zero background timers, schedules, or services.
    bb.rpc.register(rpcContract, {
      overview: async (_input, context) => {
        const { credentials, publicUrl, refreshIntervalSeconds } =
          await readConfig();
        const fetchedAt = new Date().toISOString();

        if (credentials === null) {
          return {
            configured: false,
            publicUrl,
            refreshIntervalSeconds,
            fetchedAt,
            summary: emptyOverviewSummary(),
            systems: [],
            alerts: [],
          };
        }

        try {
          const raw = await client.fetchOverviewData(
            credentials,
            context.experimental_signal,
          );
          const systems = buildSystemOverviews({
            systems: raw.systems,
            details: raw.details,
            latestStats: raw.latestStats,
          });
          const alerts = transformActiveAlerts(raw.alerts, systems);
          const summary = buildOverviewSummary(systems, alerts);

          return {
            configured: true,
            unavailable: raw.unavailable,
            publicUrl,
            refreshIntervalSeconds,
            fetchedAt,
            summary,
            systems,
            alerts,
          };
        } catch (cause) {
          throw toSafeError(cause, "overview");
        }
      },

      system_detail: async ({ systemId, range }, context) => {
        const { credentials } = await readConfig();
        if (credentials === null) {
          throw new experimental_PluginRpcRefusal({
            code: "invalid",
            message:
              "Beszel is not configured. Set Beszel Hub URL and either an API token or email and password in plugin settings.",
          });
        }

        try {
          const raw = await client.fetchSystemDetailData(
            credentials,
            systemId,
            range,
            context.experimental_signal,
          );
          const detail = buildSystemDetailResponse({
            systemId,
            range,
            fetchedAt: new Date().toISOString(),
            stats: raw.stats,
            containers: raw.containers,
            services: raw.services,
          });
          return { ...detail, unavailable: raw.unavailable };
        } catch (cause) {
          throw toSafeError(cause, `system_detail(${systemId})`);
        }
      },
    });

    bb.onDispose(() => {
      client.dispose();
      bb.log.info("Beszel plugin disposed");
    });

    bb.log.info("Beszel plugin loaded (on-demand mode; zero background polling)");
  };
}

export default createBeszelPlugin();
