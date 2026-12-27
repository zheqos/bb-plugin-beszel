// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, waitFor, within } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { BeszelDashboard } from "./ui/BeszelDashboard.js";
import type {
  BeszelOverviewResponse,
  BeszelSystemDetailResponse,
} from "./lib/contract.js";

const SAMPLE_OVERVIEW: BeszelOverviewResponse = {
  configured: true,
  publicUrl: "https://beszel.example.test",
  refreshIntervalSeconds: 15,
  fetchedAt: "2026-12-24T09:00:00.000Z",
  summary: {
    totalSystems: 3,
    onlineSystems: 3,
    downSystems: 0,
    pausedSystems: 0,
    totalUpdates: 7,
    securityUpdates: 1,
    failedServices: 1,
    activeAlerts: 0,
  },
  systems: [
    {
      id: "sys_home_nas_01",
      name: "home-nas",
      status: "up",
      hostname: "home-nas",
      osName: "Debian 12",
      kernel: "6.1.0",
      cpuModel: "Intel N100",
      cores: 4,
      threads: 4,
      arch: "x86_64",
      agentVersion: "0.18.7",
      connectionType: "websocket",
      uptimeSeconds: 360000,
      cpuPercent: 18.4,
      memPercent: 62.5,
      memUsedGb: 10,
      memTotalGb: 16,
      diskPercent: 68.1,
      diskUsedGb: 1200,
      diskTotalGb: 1762,
      loadAvg: [0.42, 0.38, 0.35],
      netTotalBps: 500_000,
      netSentBps: 200_000,
      netRecvBps: 300_000,
      tempCelsius: 46,
      updatesTotal: 0,
      updatesSecurity: 0,
      servicesTotal: 42,
      servicesFailed: 0,
      updatedAt: "2026-12-24T09:00:00.000Z",
    },
    {
      id: "sys_eu_app_01",
      name: "eu-app-01",
      status: "up",
      hostname: "eu-app-01",
      osName: "Ubuntu 24.04",
      kernel: "6.8.0-90",
      cpuModel: "AMD EPYC",
      cores: 2,
      threads: 2,
      arch: "x86_64",
      agentVersion: "0.18.7",
      connectionType: "websocket",
      uptimeSeconds: 900000,
      cpuPercent: 41.2,
      memPercent: 32.0,
      memUsedGb: 0.64,
      memTotalGb: 2,
      diskPercent: 25.0,
      diskUsedGb: 12,
      diskTotalGb: 48,
      loadAvg: [0.85, 0.72, 0.65],
      netTotalBps: 2_500_000,
      netSentBps: 1_200_000,
      netRecvBps: 1_300_000,
      tempCelsius: null,
      updatesTotal: 2,
      updatesSecurity: 0,
      servicesTotal: 34,
      servicesFailed: 1,
      updatedAt: "2026-12-24T09:00:00.000Z",
    },
    {
      id: "sys_db_primary_01",
      name: "db-primary",
      status: "up",
      hostname: "db-primary",
      osName: "Ubuntu 24.04",
      kernel: "6.8.0-90",
      cpuModel: "AMD EPYC",
      cores: 4,
      threads: 4,
      arch: "x86_64",
      agentVersion: "0.18.7",
      connectionType: "websocket",
      uptimeSeconds: 1_500_000,
      cpuPercent: 7.5,
      memPercent: 74.0,
      memUsedGb: 11.84,
      memTotalGb: 16,
      diskPercent: 52.0,
      diskUsedGb: 260,
      diskTotalGb: 500,
      loadAvg: [0.28, 0.31, 0.3],
      netTotalBps: 1_100_000,
      netSentBps: 450_000,
      netRecvBps: 650_000,
      tempCelsius: 52,
      updatesTotal: 5,
      updatesSecurity: 1,
      servicesTotal: 51,
      servicesFailed: 0,
      updatedAt: "2026-12-24T09:00:00.000Z",
    },
  ],
  alerts: [],
};

const SAMPLE_DETAIL: BeszelSystemDetailResponse = {
  systemId: "sys_eu_app_01",
  range: "1h",
  fetchedAt: "2026-12-24T09:00:00.000Z",
  points: [
    {
      timestamp: "2026-12-24T08:50:00.000Z",
      cpuPercent: 3.1,
      memPercent: 30,
      diskPercent: 25,
      netSentBps: 1_000_000,
      netRecvBps: 1_200_000,
      tempCelsius: null,
    },
    {
      timestamp: "2026-12-24T08:55:00.000Z",
      cpuPercent: 4.5,
      memPercent: 31,
      diskPercent: 25,
      netSentBps: 1_100_000,
      netRecvBps: 1_250_000,
      tempCelsius: null,
    },
    {
      timestamp: "2026-12-24T09:00:00.000Z",
      cpuPercent: 41.2,
      memPercent: 32,
      diskPercent: 25,
      netSentBps: 1_200_000,
      netRecvBps: 1_300_000,
      tempCelsius: null,
    },
  ],
  containers: [
    {
      id: "c1",
      name: "caddy",
      image: "caddy:2.9-alpine",
      status: "Up 10 days",
      ports: "443/tcp",
      updatable: false,
      health: "healthy",
      cpuPercent: 1.8,
      memoryMb: 128,
      netBps: 2_000_000,
    },
  ],
  services: [
    {
      id: "s1",
      name: "backup-sync.service",
      state: "failed",
      sub: "failed",
      cpuPercent: 0,
      memoryBytes: 0,
    },
    {
      id: "s2",
      name: "docker.service",
      state: "active",
      sub: "running",
      cpuPercent: 0.4,
      memoryBytes: 40_000_000,
    },
  ],
};

function tableRowHostNames(container: HTMLElement): string[] {
  const rows = container.querySelectorAll("tbody tr");
  return Array.from(rows).map((row) => {
    const label = row.getAttribute("aria-label") ?? "";
    return label.replace(/^Open details for /, "");
  });
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    value: "visible",
  });
});

describe("Beszel plugin frontend", () => {
  it("registers the Beszel navPanel cleanly with valid SDK contract", async () => {
    const app = await loadPluginApp(() => import("./app.js"));
    expect(app.navPanels).toHaveLength(1);
    expect(app.navPanels[0]).toMatchObject({
      id: "monitoring",
      title: "Beszel",
      icon: "Activity",
      path: "monitoring",
    });
  });

  it("renders overview cards, summary badges, and navigates to host detail on click", async () => {
    const app = await loadPluginApp(() => import("./app.js"));
    const panelReg = { ...app.navPanels[0]!, component: BeszelDashboard };

    const slot = renderSlot(
      panelReg,
      { subPath: "" },
      {
        rpc: {
          overview: () => SAMPLE_OVERVIEW,
        },
      },
    );

    await slot.findByText("home-nas");
    expect(slot.getByText("3/3 online")).toBeTruthy();
    expect(slot.getByText("7 updates")).toBeTruthy();
    expect(slot.getByText("1 failed service")).toBeTruthy();
    expect(slot.getByText("46°C")).toBeTruthy();

    fireEvent.click(slot.getByText("eu-app-01"));
    expect(slot.inspection.navigateCalls).toContainEqual({
      method: "toPluginPanel",
      path: "monitoring",
      options: { subPath: "sys_eu_app_01" },
    });

    slot.lifecycle.unmount();
  });

  it("switches between Cards and Table view and persists selection in localStorage", async () => {
    const app = await loadPluginApp(() => import("./app.js"));
    const panelReg = { ...app.navPanels[0]!, component: BeszelDashboard };

    const slot = renderSlot(
      panelReg,
      { subPath: "" },
      {
        rpc: {
          overview: () => SAMPLE_OVERVIEW,
        },
      },
    );

    await slot.findByText("home-nas");
    const cardsBtn = slot.getByRole("button", { name: "Cards" });
    const tableBtn = slot.getByRole("button", { name: "Table" });

    expect(cardsBtn.getAttribute("aria-pressed")).toBe("true");
    expect(tableBtn.getAttribute("aria-pressed")).toBe("false");
    expect(slot.container.querySelector("table")).toBeNull();

    // Switch to Table view.
    fireEvent.click(tableBtn);
    expect(tableBtn.getAttribute("aria-pressed")).toBe("true");
    expect(cardsBtn.getAttribute("aria-pressed")).toBe("false");
    expect(slot.container.querySelector("table")).not.toBeNull();
    expect(window.localStorage.getItem("bb-plugin-beszel:view-mode")).toBe(
      "table",
    );

    slot.lifecycle.unmount();

    // Remount and verify persisted Table view is restored immediately.
    const remounted = renderSlot(
      panelReg,
      { subPath: "" },
      {
        rpc: {
          overview: () => SAMPLE_OVERVIEW,
        },
      },
    );

    await remounted.findByRole("table");
    expect(
      remounted.getByRole("button", { name: "Table" }).getAttribute("aria-pressed"),
    ).toBe("true");

    // Switch back to Cards and verify storage updates.
    fireEvent.click(remounted.getByRole("button", { name: "Cards" }));
    expect(remounted.container.querySelector("table")).toBeNull();
    expect(window.localStorage.getItem("bb-plugin-beszel:view-mode")).toBe(
      "cards",
    );

    remounted.lifecycle.unmount();
  });

  it("sorts table rows by Name, CPU, and Updates and navigates to detail on row click or Enter", async () => {
    window.localStorage.setItem("bb-plugin-beszel:view-mode", "table");
    const app = await loadPluginApp(() => import("./app.js"));
    const panelReg = { ...app.navPanels[0]!, component: BeszelDashboard };

    const slot = renderSlot(
      panelReg,
      { subPath: "" },
      {
        rpc: {
          overview: () => SAMPLE_OVERVIEW,
        },
      },
    );

    const table = await slot.findByRole("table");

    // Default sort: System name ascending.
    expect(tableRowHostNames(table)).toEqual([
      "db-primary",
      "eu-app-01",
      "home-nas",
    ]);
    const systemHeader = within(table).getByRole("columnheader", {
      name: "System",
    });
    expect(systemHeader.getAttribute("aria-sort")).toBe("ascending");

    // Toggle System to descending.
    fireEvent.click(within(systemHeader).getByRole("button", { name: "System" }));
    expect(systemHeader.getAttribute("aria-sort")).toBe("descending");
    expect(tableRowHostNames(table)).toEqual([
      "home-nas",
      "eu-app-01",
      "db-primary",
    ]);

    // Sort by CPU: first click descending (highest CPU first), second click ascending.
    const cpuHeader = within(table).getByRole("columnheader", { name: "CPU" });
    fireEvent.click(within(cpuHeader).getByRole("button", { name: "CPU" }));
    expect(cpuHeader.getAttribute("aria-sort")).toBe("descending");
    expect(tableRowHostNames(table)).toEqual([
      "eu-app-01",
      "home-nas",
      "db-primary",
    ]);

    fireEvent.click(within(cpuHeader).getByRole("button", { name: "CPU" }));
    expect(cpuHeader.getAttribute("aria-sort")).toBe("ascending");
    expect(tableRowHostNames(table)).toEqual([
      "db-primary",
      "home-nas",
      "eu-app-01",
    ]);

    // Sort by Updates descending (5 -> 2 -> 0).
    const updatesHeader = within(table).getByRole("columnheader", {
      name: "Updates",
    });
    fireEvent.click(
      within(updatesHeader).getByRole("button", { name: "Updates" }),
    );
    expect(updatesHeader.getAttribute("aria-sort")).toBe("descending");
    expect(tableRowHostNames(table)).toEqual([
      "db-primary",
      "eu-app-01",
      "home-nas",
    ]);

    // Click a row to navigate to its detail view.
    const euRow = within(table).getByRole("row", {
      name: "Open details for eu-app-01",
    });
    fireEvent.click(euRow);
    expect(slot.inspection.navigateCalls).toContainEqual({
      method: "toPluginPanel",
      path: "monitoring",
      options: { subPath: "sys_eu_app_01" },
    });

    // Keyboard Enter on a row also opens its detail view.
    const nasRow = within(table).getByRole("row", {
      name: "Open details for home-nas",
    });
    fireEvent.keyDown(nasRow, { key: "Enter" });
    expect(slot.inspection.navigateCalls).toContainEqual({
      method: "toPluginPanel",
      path: "monitoring",
      options: { subPath: "sys_home_nas_01" },
    });

    slot.lifecycle.unmount();
  });

  it("loads system_detail on demand when a host is selected and highlights failed services", async () => {
    const app = await loadPluginApp(() => import("./app.js"));
    const panelReg = { ...app.navPanels[0]!, component: BeszelDashboard };

    const slot = renderSlot(
      panelReg,
      { subPath: "sys_eu_app_01" },
      {
        rpc: {
          overview: () => SAMPLE_OVERVIEW,
          system_detail: (input) => ({
            ...SAMPLE_DETAIL,
            range: (input as { range: "1h" | "12h" | "24h" }).range,
          }),
        },
      },
    );

    await slot.findByText("caddy");
    expect(slot.getByText("backup-sync.service")).toBeTruthy();
    expect(slot.getByLabelText("CPU usage history chart")).toBeTruthy();

    fireEvent.click(slot.getByRole("button", { name: "12h" }));
    await waitFor(() => {
      expect(slot.inspection.rpcCalls).toContainEqual({
        method: "system_detail",
        input: { systemId: "sys_eu_app_01", range: "12h" },
      });
    });

    slot.lifecycle.unmount();
  });

  it("shows setup CTA when unconfigured and pauses auto-refresh when document is hidden", async () => {
    const app = await loadPluginApp(() => import("./app.js"));
    const panelReg = { ...app.navPanels[0]!, component: BeszelDashboard };

    const unconfiguredSlot = renderSlot(
      panelReg,
      { subPath: "" },
      {
        rpc: {
          overview: () => ({
            ...SAMPLE_OVERVIEW,
            configured: false,
            systems: [],
          }),
        },
      },
    );

    await unconfiguredSlot.findByText("Connect your Beszel Hub");
    fireEvent.click(
      unconfiguredSlot.getByRole("button", { name: "Open plugin settings" }),
    );
    expect(unconfiguredSlot.inspection.navigateCalls).toContainEqual({
      method: "experimental_toSettings",
    });
    unconfiguredSlot.lifecycle.unmount();

    // Verify visibility-aware auto-refresh pauses while hidden and stops on unmount.
    vi.useFakeTimers();
    let calls = 0;
    const liveSlot = renderSlot(
      panelReg,
      { subPath: "" },
      {
        rpc: {
          overview: () => {
            calls += 1;
            return { ...SAMPLE_OVERVIEW, refreshIntervalSeconds: 10 };
          },
        },
      },
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(calls).toBe(1);

    // While visible, 10s advances trigger one refresh.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(calls).toBe(2);

    // Hide tab: advancing 30s must trigger ZERO refreshes.
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(calls).toBe(2);

    // Return to visible: triggers an immediate catch-up refresh.
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await Promise.resolve();
    });
    expect(calls).toBe(3);

    // Unmount: no further refreshes ever occur.
    liveSlot.lifecycle.unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(calls).toBe(3);
  });

  it("requests a selected host exactly once when opened directly", async () => {
    const app = await loadPluginApp(() => import("./app.js"));
    const slot = renderSlot(
      { ...app.navPanels[0]!, component: BeszelDashboard },
      { subPath: "sys_eu_app_01" },
      {
        rpc: { overview: () => SAMPLE_OVERVIEW, system_detail: () => SAMPLE_DETAIL },
      },
    );
    try {
      await slot.findByText("caddy");
      expect(
        slot.inspection.rpcCalls.filter((c) => c.method === "system_detail"),
      ).toHaveLength(1);
    } finally {
      slot.lifecycle.unmount();
    }
  });

  it("accepts slow refreshes even when the polling interval is shorter than the request", async () => {
    const app = await loadPluginApp(() => import("./app.js"));
    vi.useFakeTimers();
    let reads = 0;
    const slot = renderSlot(
      { ...app.navPanels[0]!, component: BeszelDashboard },
      { subPath: "" },
      {
        rpc: {
          overview: async () => {
            const n = ++reads;
            if (n > 1) await new Promise((resolve) => setTimeout(resolve, 6000));
            return {
              ...SAMPLE_OVERVIEW,
              refreshIntervalSeconds: 5,
              systems: [{ ...SAMPLE_OVERVIEW.systems[0]!, name: "reading-" + n }],
            };
          },
        },
      },
    );
    try {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(slot.getByText("reading-1")).toBeTruthy();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(11_100);
      });
      expect(reads).toBe(2);
      expect(slot.getByText("reading-2")).toBeTruthy();
    } finally {
      slot.lifecycle.unmount();
    }
  });

  it("never displays old charts under a new range when the new query fails", async () => {
    const app = await loadPluginApp(() => import("./app.js"));
    const slot = renderSlot(
      { ...app.navPanels[0]!, component: BeszelDashboard },
      { subPath: "sys_eu_app_01" },
      {
        rpc: {
          overview: () => SAMPLE_OVERVIEW,
          system_detail: (input) => {
            if ((input as { range: string }).range === "12h")
              throw new Error("History unavailable");
            return SAMPLE_DETAIL;
          },
        },
      },
    );
    try {
      await slot.findByLabelText("CPU usage history chart");
      fireEvent.click(slot.getByRole("button", { name: "12h" }));
      await slot.findByText(/History unavailable/);
      expect(Boolean(slot.queryByLabelText("CPU usage history chart"))).toBe(false);
    } finally {
      slot.lifecycle.unmount();
    }
  });

  it("shows missing sources without hiding the available charts", async () => {
    const app = await loadPluginApp(() => import("./app.js"));
    const slot = renderSlot(
      { ...app.navPanels[0]!, component: BeszelDashboard },
      { subPath: "sys_eu_app_01" },
      {
        rpc: {
          overview: () => ({ ...SAMPLE_OVERVIEW, unavailable: ["alerts"] }),
          system_detail: () => ({
            ...SAMPLE_DETAIL,
            services: [],
            unavailable: ["services"],
          }),
        },
      },
    );
    try {
      await slot.findByText("Data unavailable: alerts, systemd services.");
      expect(slot.getByLabelText("CPU usage history chart")).toBeTruthy();
    } finally {
      slot.lifecycle.unmount();
    }
  });

  it("does not request details for a malformed link, even after refresh", async () => {
    const app = await loadPluginApp(() => import("./app.js"));
    const slot = renderSlot(
      { ...app.navPanels[0]!, component: BeszelDashboard },
      { subPath: "/bad%ZZ/" },
      {
        rpc: { overview: () => SAMPLE_OVERVIEW, system_detail: () => SAMPLE_DETAIL },
      },
    );
    try {
      await slot.findByText("eu-app-01");
      await act(async () => {
        fireEvent.click(
          slot.getByRole("button", { name: "Refresh Beszel overview" }),
        );
      });
      expect(slot.inspection.rpcCalls.map((c) => c.method)).toEqual([
        "overview",
        "overview",
      ]);
    } finally {
      slot.lifecycle.unmount();
    }
  });
});
