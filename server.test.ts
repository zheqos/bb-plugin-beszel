import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createFakePluginHost,
  experimental_scanPublicSdkOnly,
} from "@get-bb/plugin-sdk/testing";
import { describe, expect, it, vi } from "vitest";
import {
  BeszelClient,
  normalizeBearerToken,
  normalizeHttpUrl,
  parseJwtExpMs,
} from "./lib/beszel-client.js";
import {
  buildOverviewSummary,
  buildSystemOverviews,
  downsamplePoints,
  transformContainers,
  transformStatPoints,
  transformSystemdServices,
} from "./lib/transforms.js";
import { createBeszelPlugin } from "./server.js";

const PACKAGE_ROOT = dirname(fileURLToPath(import.meta.url));

function makeFakeJwt(expSeconds: number): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ exp: expSeconds })).toString("base64url");
  return `${header}.${payload}.sig`;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("URL and JWT helpers", () => {
  it("accepts http/https URLs and strips trailing slashes", () => {
    expect(normalizeHttpUrl("http://127.0.0.1:8090///")).toBe(
      "http://127.0.0.1:8090",
    );
    expect(normalizeHttpUrl("https://b.example.test/sub/")).toBe(
      "https://b.example.test/sub",
    );
    expect(normalizeHttpUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeHttpUrl("ftp://example.test")).toBeNull();
    expect(normalizeHttpUrl("not a url")).toBeNull();
    expect(normalizeHttpUrl("   ")).toBeNull();
  });

  it("extracts exp claim from JWT tokens safely", () => {
    const token = makeFakeJwt(1_800_000_000);
    expect(parseJwtExpMs(token)).toBe(1_800_000_000_000);
    expect(parseJwtExpMs("not-a-jwt")).toBeNull();
  });

  it("normalizes bearer API tokens and rejects empty or multiline values", () => {
    expect(normalizeBearerToken("  eyJ.abc.def  ")).toBe("eyJ.abc.def");
    expect(normalizeBearerToken("Bearer eyJ.abc.def")).toBe("eyJ.abc.def");
    expect(normalizeBearerToken("bearer   eyJ.abc.def")).toBe("eyJ.abc.def");
    expect(normalizeBearerToken("   ")).toBeNull();
    expect(normalizeBearerToken("eyJ.abc\r\nX-Injected: 1")).toBeNull();
    expect(normalizeBearerToken("token with spaces")).toBeNull();
  });
});

describe("Beszel data transformations", () => {
  it("merges systems, system_details, and newest 1m stats cleanly", () => {
    const systems = buildSystemOverviews({
      systems: [
        {
          id: "sys000000000001",
          name: "NAS",
          status: "up",
          updated: "2026-12-24 09:00:00.000Z",
          info: {
            t: 4,
            u: 2_531_303,
            cpu: 8.82,
            mp: 55.24,
            dp: 34.81,
            v: "0.21.2",
            dt: 46,
            bb: 537_293,
            la: [0.37, 0.25, 0.26],
            ct: 2,
          },
        },
        {
          id: "sys000000000002",
          name: "SE Exit",
          status: "up",
          updated: "2026-12-24 09:00:00.000Z",
          info: {
            t: 1,
            u: 913,
            cpu: 0.97,
            mp: 46.67,
            dp: 36.9,
            v: "0.21.2",
            bb: 75_104,
            la: [0.37, 0.21, 0.18],
            ct: 2,
            sv: [73, 1],
            pu: [3, 1],
          },
        },
      ],
      details: [
        {
          system: "sys000000000001",
          hostname: "home-nas",
          os_name: "Debian 12\n",
          kernel: "4.4.302+",
          cpu: "Intel Celeron J4125",
          cores: 4,
          threads: 4,
          arch: "x86_64",
          memory: 8_170_635_264,
        },
        {
          system: "sys000000000002",
          hostname: "se-exit",
          os_name: "Ubuntu 26.10",
          kernel: "6.14.0",
          cores: 1,
          threads: 1,
          memory: 1_073_741_824,
        },
      ],
      latestStats: [
        {
          system: "sys000000000001",
          created: "2026-12-24 08:59:00.000Z",
          stats: { b: [100, 200], m: 7.61, mu: 4.0, d: 5354.88, du: 1860.0 },
        },
        {
          system: "sys000000000001",
          created: "2026-12-24 09:01:00.000Z",
          stats: { b: [27541, 509752], m: 7.61, mu: 4.11, d: 5354.88, du: 1863.8 },
        },
      ],
    });

    expect(systems).toHaveLength(2);
    expect(systems[0]!.osName).toBe("Debian 12");
    expect(systems[0]!.netSentBps).toBe(27_541);
    expect(systems[0]!.netRecvBps).toBe(509_752);
    expect(systems[0]!.memUsedGb).toBe(4.11);
    expect(systems[0]!.memTotalGb).toBe(7.61);
    expect(systems[0]!.tempCelsius).toBe(46);

    // Falls back to system_details.memory * mp/100 when no latest stat exists.
    expect(systems[1]!.memTotalGb).toBe(1);
    expect(systems[1]!.memUsedGb).toBe(0.47);
    expect(systems[1]!.updatesTotal).toBe(3);
    expect(systems[1]!.updatesSecurity).toBe(1);
    expect(systems[1]!.servicesTotal).toBe(73);
    expect(systems[1]!.servicesFailed).toBe(1);

    const summary = buildOverviewSummary(systems, []);
    expect(summary).toEqual({
      totalSystems: 2,
      onlineSystems: 2,
      downSystems: 0,
      pausedSystems: 0,
      totalUpdates: 3,
      securityUpdates: 1,
      failedServices: 1,
      activeAlerts: 0,
    });
  });

  it("sorts containers with unhealthy first and systemd services with failed first", () => {
    const containers = transformContainers([
      { id: "c1", name: "ok-low", health: 2, cpu: 0.1, memory: 20 },
      { id: "c2", name: "bad", health: 3, cpu: 0.01, memory: 10 },
      { id: "c3", name: "ok-high", health: 2, cpu: 5.5, memory: 500 },
    ]);
    expect(containers.map((c) => c.name)).toEqual(["bad", "ok-high", "ok-low"]);
    expect(containers[0]!.health).toBe("unhealthy");

    const services = transformSystemdServices([
      { id: "s1", name: "ssh", state: 0, sub: 1, cpu: 0.1, memory: 2000 },
      { id: "s2", name: "backup-sync.service", state: 2, sub: 3, cpu: 0, memory: 0 },
      { id: "s3", name: "caddy", state: 3, sub: 4, cpu: 0, memory: 3000 },
    ]);
    expect(services.map((s) => `${s.name}:${s.state}:${s.sub}`)).toEqual([
      "backup-sync.service:failed:failed",
      "caddy:activating:unknown",
      "ssh:active:running",
    ]);
  });

  it("orders stat points chronologically and downsamples large series", () => {
    const raw = Array.from({ length: 150 }, (_, idx) => ({
      created: new Date(1_700_000_000_000 + (149 - idx) * 60_000).toISOString(),
      stats: { cpu: idx % 100, mp: 40, dp: 20, b: [1000, 2000] },
    }));
    const points = transformStatPoints(raw, 50);
    expect(points).toHaveLength(50);
    expect(Date.parse(points[0]!.timestamp)).toBeLessThan(
      Date.parse(points[points.length - 1]!.timestamp),
    );
    expect(downsamplePoints(points, 100)).toHaveLength(50);
  });
});

describe("BeszelClient auth caching, 401 retry, and timeout handling", () => {
  it("caches auth token across requests and retries once on 401", async () => {
    let authCalls = 0;
    let systemsCalls = 0;
    let nowMs = 1_700_000_000_000;
    const token1 = makeFakeJwt(Math.floor(nowMs / 1000) + 3600);
    const token2 = makeFakeJwt(Math.floor(nowMs / 1000) + 7200);

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/collections/users/auth-with-password")) {
        authCalls += 1;
        return jsonResponse({ token: authCalls === 1 ? token1 : token2 });
      }
      if (url.includes("/api/collections/systems/records")) {
        systemsCalls += 1;
        const authHeader = new Headers(init?.headers).get("authorization");
        // Simulate token expiry on the 2nd systems call.
        if (systemsCalls === 2 && authHeader === `Bearer ${token1}`) {
          return jsonResponse({ message: "Unauthorized" }, 401);
        }
        return jsonResponse({ items: [{ id: "sys1", name: "Host 1", status: "up" }] });
      }
      return jsonResponse({ items: [] });
    });

    const client = new BeszelClient({
      fetchImpl: fetchMock as unknown as typeof fetch,
      now: () => nowMs,
    });
    const creds = {
      baseUrl: "http://127.0.0.1:8090",
      email: "bb-monitor@beszel.local",
      password: "super-secret-value-never-leaked",
    };

    const first = await client.listCollection(creds, "systems", { perPage: "10" });
    expect(first).toHaveLength(1);
    expect(authCalls).toBe(1);

    // 2nd call hits 401 with cached token1 -> transparently re-auths -> succeeds with token2.
    const second = await client.listCollection(creds, "systems", { perPage: "10" });
    expect(second).toHaveLength(1);
    expect(authCalls).toBe(2);
    expect(systemsCalls).toBe(3);

    // 3rd call reuses cached token2 without re-authenticating.
    await client.listCollection(creds, "systems", { perPage: "10" });
    expect(authCalls).toBe(2);
  });

  it("never leaks password in authentication errors", async () => {
    const secret = "ultra-secret-password-12345";
    const fetchMock = vi.fn(async () =>
      jsonResponse({ message: "Failed to authenticate." }, 400),
    );
    const client = new BeszelClient({
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    await expect(
      client.listCollection(
        {
          baseUrl: "http://127.0.0.1:8090",
          email: "bb-monitor@beszel.local",
          password: secret,
        },
        "systems",
        {},
      ),
    ).rejects.toThrow(/authentication failed/i);

    try {
      await client.listCollection(
        {
          baseUrl: "http://127.0.0.1:8090",
          email: "bb-monitor@beszel.local",
          password: secret,
        },
        "systems",
        {},
      );
    } catch (err) {
      expect(String(err)).not.toContain(secret);
    }
  });

  it("supports static PocketBase API/impersonate tokens without password auth and never leaks the token", async () => {
    const staticToken = makeFakeJwt(2_000_000_000);
    let systemsCalls = 0;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("auth-with-password")) {
        throw new Error("auth-with-password should not be called for apiToken auth");
      }
      if (url.includes("/api/collections/systems/records")) {
        systemsCalls += 1;
        expect(new Headers(init?.headers).get("authorization")).toBe(
          `Bearer ${staticToken}`,
        );
        if (systemsCalls === 2) {
          return jsonResponse({ message: "Unauthorized" }, 401);
        }
        return jsonResponse({ items: [{ id: "sys1", name: "Host 1", status: "up" }] });
      }
      return jsonResponse({ items: [] });
    });

    const client = new BeszelClient({
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    const creds = {
      baseUrl: "http://127.0.0.1:8090",
      apiToken: `Bearer ${staticToken}`,
    };

    const items = await client.listCollection(creds, "systems", { perPage: "10" });
    expect(items).toHaveLength(1);
    expect(systemsCalls).toBe(1);

    // On 401 with a static token, fail cleanly without retrying or leaking the token.
    try {
      await client.listCollection(creds, "systems", { perPage: "10" });
      expect.unreachable("Expected 401 error");
    } catch (err) {
      expect(String(err)).toMatch(/api token was rejected or expired/i);
      expect(String(err)).not.toContain(staticToken);
    }
    expect(systemsCalls).toBe(2);
  });
});

describe("BB plugin integration & contract rules", () => {
  it("registers zero background services/schedules and handles unconfigured state gracefully", async () => {
    const { bb, harness } = createFakePluginHost({ pluginId: "beszel" });
    const plugin = createBeszelPlugin();
    await plugin(bb);

    expect(harness.inspection.registrations.services).toEqual([]);
    expect(harness.inspection.registrations.schedules).toEqual([]);

    const overview = (await harness.behavior.callRpc("overview", null)) as {
      configured: boolean;
      systems: unknown[];
    };
    expect(overview.configured).toBe(false);
    expect(overview.systems).toEqual([]);

    // Unconfigured system_detail returns clean refusal instead of crashing.
    await expect(
      harness.behavior.callRpc("system_detail", {
        systemId: "sys000000000001",
        range: "1h",
      }),
    ).rejects.toThrow(/not configured/i);

    await harness.lifecycle.dispose();
  });

  it("rejects malformed systemId inputs and invalid settings at the Zod boundary", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL) =>
      jsonResponse({ token: makeFakeJwt(2_000_000_000), items: [] }),
    );
    const { bb, harness } = createFakePluginHost({
      pluginId: "beszel",
      settings: {
        beszelUrl: "http://127.0.0.1:8090",
        publicUrl: "https://b.example.test",
        email: "bb-monitor@beszel.local",
        password: "test-password",
      },
    });
    const plugin = createBeszelPlugin({
      clientOptions: { fetchImpl: fetchMock as unknown as typeof fetch },
    });
    await plugin(bb);

    // Filter injection attempt rejected by systemId regex before hitting Beszel.
    await expect(
      harness.behavior.callRpc("system_detail", {
        systemId: "abc' || 1=1 || '",
        range: "1h",
      }),
    ).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();

    // Invalid setting values rejected by settings schema.
    await expect(
      harness.behavior.setSettings({ beszelUrl: "ftp://bad.host" }),
    ).rejects.toThrow();
    await expect(
      harness.behavior.setSettings({ refreshIntervalSeconds: 2 }),
    ).rejects.toThrow();

    // Valid overview call succeeds and clears token when credentials change.
    const res = (await harness.behavior.callRpc("overview", null)) as {
      configured: boolean;
      publicUrl: string | null;
    };
    expect(res.configured).toBe(true);
    expect(res.publicUrl).toBe("https://b.example.test");

    const authCountBefore = fetchMock.mock.calls.filter(([u]) =>
      String(u).includes("auth-with-password"),
    ).length;
    await harness.behavior.setSettings({ password: "rotated-password" });
    await harness.behavior.callRpc("overview", null);
    const authCountAfter = fetchMock.mock.calls.filter(([u]) =>
      String(u).includes("auth-with-password"),
    ).length;
    expect(authCountAfter).toBe(authCountBefore + 1);

    await harness.lifecycle.dispose();
  });

  it("supports token-only plugin configuration and prefers apiToken over email/password", async () => {
    const staticToken = makeFakeJwt(2_000_000_000);
    const seenAuthHeaders: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("auth-with-password")) {
        return jsonResponse({ message: "Password auth disabled" }, 400);
      }
      const header = new Headers(init?.headers).get("authorization");
      if (header) seenAuthHeaders.push(header);
      return jsonResponse({ items: [] });
    });

    const { bb, harness } = createFakePluginHost({
      pluginId: "beszel",
      settings: {
        beszelUrl: "http://127.0.0.1:8090",
        apiToken: staticToken,
      },
    });
    const plugin = createBeszelPlugin({
      clientOptions: { fetchImpl: fetchMock as unknown as typeof fetch },
    });
    await plugin(bb);

    const overview = (await harness.behavior.callRpc("overview", null)) as {
      configured: boolean;
    };
    expect(overview.configured).toBe(true);
    expect(seenAuthHeaders.length).toBeGreaterThan(0);
    expect(seenAuthHeaders.every((h) => h === `Bearer ${staticToken}`)).toBe(true);

    // Even if email/password are also populated, apiToken takes precedence.
    await harness.behavior.setSettings({
      email: "bb-monitor@beszel.local",
      password: "unused-when-token-is-set",
    });
    const overview2 = (await harness.behavior.callRpc("overview", null)) as {
      configured: boolean;
    };
    expect(overview2.configured).toBe(true);
    expect(
      fetchMock.mock.calls.some(([u]) => String(u).includes("auth-with-password")),
    ).toBe(false);

    await harness.lifecycle.dispose();
  });

  it("deduplicates concurrent login calls and falls back to 1m stats when 12h rollup is sparse", async () => {
    let authCalls = 0;
    const token = makeFakeJwt(Math.floor(Date.now() / 1000) + 3600);
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/collections/users/auth-with-password")) {
        authCalls += 1;
        await new Promise((r) => setTimeout(r, 15));
        return jsonResponse({ token });
      }
      if (url.includes("system_stats") && url.includes("type%3D%2710m%27")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("system_stats") && url.includes("type%3D%271m%27")) {
        return jsonResponse({
          items: [
            {
              system: "sys1",
              created: "2026-12-24 09:00:00.000Z",
              stats: { cpu: 10, mp: 40, dp: 20, b: [100, 200] },
            },
            {
              system: "sys1",
              created: "2026-12-24 09:01:00.000Z",
              stats: { cpu: 12, mp: 41, dp: 20, b: [150, 250] },
            },
          ],
        });
      }
      return jsonResponse({ items: [] });
    });

    const client = new BeszelClient({
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    const creds = {
      baseUrl: "http://127.0.0.1:8090",
      email: "bb-monitor@beszel.local",
      password: "pw",
    };

    const [a, b] = await Promise.all([
      client.fetchSystemDetailData(creds, "sys1", "12h"),
      client.fetchSystemDetailData(creds, "sys1", "12h"),
    ]);

    expect(authCalls).toBe(1);
    expect(a.stats).toHaveLength(2);
    expect(b.stats).toHaveLength(2);
  });

  it("uses only public @get-bb/plugin-sdk imports", async () => {
    const scan = await experimental_scanPublicSdkOnly(PACKAGE_ROOT, {
      allow: [
        /^@testing-library\//,
        /^@radix-ui\//,
        /^class-variance-authority$/,
        /^clsx$/,
        /^tailwind-merge$/,
        /^react(\/.*)?$/,
        /^react-dom(\/.*)?$/,
        /^vitest(\/.*)?$/,
        /^@\//,
      ],
    });
    expect(scan.violations).toEqual([]);
    expect(scan.privateDependencies).toEqual([]);
  });
});
