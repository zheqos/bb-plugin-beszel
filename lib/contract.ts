import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { SYSTEM_ID_PATTERN } from "./system-id.js";

export const timeRangeSchema = z.enum(["1h", "12h", "24h"]);
export type TimeRange = z.infer<typeof timeRangeSchema>;

export const systemIdSchema = z
  .string()
  .trim()
  .regex(SYSTEM_ID_PATTERN, "Invalid Beszel system id");

export const systemStatusSchema = z.enum(["up", "down", "paused", "pending"]);
export type SystemStatus = z.infer<typeof systemStatusSchema>;

export const connectionTypeSchema = z.enum(["websocket", "ssh", "unknown"]);
export type ConnectionType = z.infer<typeof connectionTypeSchema>;

export const systemOverviewSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: systemStatusSchema,
  hostname: z.string().nullable(),
  osName: z.string().nullable(),
  kernel: z.string().nullable(),
  cpuModel: z.string().nullable(),
  cores: z.number().int().nullable(),
  threads: z.number().int().nullable(),
  arch: z.string().nullable(),
  agentVersion: z.string().nullable(),
  connectionType: connectionTypeSchema,
  uptimeSeconds: z.number().nullable(),
  cpuPercent: z.number().nullable(),
  memPercent: z.number().nullable(),
  memUsedGb: z.number().nullable(),
  memTotalGb: z.number().nullable(),
  diskPercent: z.number().nullable(),
  diskUsedGb: z.number().nullable(),
  diskTotalGb: z.number().nullable(),
  loadAvg: z.tuple([z.number(), z.number(), z.number()]).nullable(),
  netTotalBps: z.number().nullable(),
  netSentBps: z.number().nullable(),
  netRecvBps: z.number().nullable(),
  tempCelsius: z.number().nullable(),
  updatesTotal: z.number().int().nullable(),
  updatesSecurity: z.number().int().nullable(),
  servicesTotal: z.number().int().nullable(),
  servicesFailed: z.number().int().nullable(),
  updatedAt: z.string(),
});
export type BeszelSystemOverview = z.infer<typeof systemOverviewSchema>;

export const activeAlertSchema = z.object({
  id: z.string(),
  name: z.string(),
  systemId: z.string(),
  systemName: z.string(),
  value: z.number(),
  min: z.number(),
  triggered: z.boolean(),
});
export type BeszelActiveAlert = z.infer<typeof activeAlertSchema>;

export const overviewSummarySchema = z.object({
  totalSystems: z.number().int(),
  onlineSystems: z.number().int(),
  downSystems: z.number().int(),
  pausedSystems: z.number().int(),
  totalUpdates: z.number().int(),
  securityUpdates: z.number().int(),
  failedServices: z.number().int(),
  activeAlerts: z.number().int(),
});
export type BeszelOverviewSummary = z.infer<typeof overviewSummarySchema>;

const unavailableSourceSchema = z.enum([
  "alerts", "latestStats", "containers", "services", "history",
]);
export type UnavailableSource = z.infer<typeof unavailableSourceSchema>;

export const overviewResponseSchema = z.object({
  configured: z.boolean(),
  publicUrl: z.string().nullable(),
  refreshIntervalSeconds: z.number().int().min(5).max(300),
  fetchedAt: z.string(),
  unavailable: z.array(unavailableSourceSchema).optional(),
  summary: overviewSummarySchema,
  systems: z.array(systemOverviewSchema),
  alerts: z.array(activeAlertSchema),
});
export type BeszelOverviewResponse = z.infer<typeof overviewResponseSchema>;

export const statPointSchema = z.object({
  timestamp: z.string(),
  cpuPercent: z.number(),
  memPercent: z.number(),
  diskPercent: z.number(),
  netSentBps: z.number(),
  netRecvBps: z.number(),
  tempCelsius: z.number().nullable(),
});
export type BeszelStatPoint = z.infer<typeof statPointSchema>;

export const containerHealthSchema = z.enum([
  "none",
  "starting",
  "healthy",
  "unhealthy",
]);
export type ContainerHealth = z.infer<typeof containerHealthSchema>;

export const containerItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  image: z.string(),
  status: z.string(),
  ports: z.string(),
  updatable: z.boolean(),
  health: containerHealthSchema,
  cpuPercent: z.number(),
  memoryMb: z.number(),
  netBps: z.number(),
});
export type BeszelContainer = z.infer<typeof containerItemSchema>;

export const systemdStateSchema = z.enum([
  "active",
  "inactive",
  "failed",
  "activating",
  "deactivating",
  "reloading",
  "unknown",
]);
export type SystemdState = z.infer<typeof systemdStateSchema>;

export const systemdSubSchema = z.enum([
  "dead",
  "running",
  "exited",
  "failed",
  "unknown",
]);
export type SystemdSubState = z.infer<typeof systemdSubSchema>;

export const systemdServiceSchema = z.object({
  id: z.string(),
  name: z.string(),
  state: systemdStateSchema,
  sub: systemdSubSchema,
  cpuPercent: z.number(),
  memoryBytes: z.number(),
});
export type BeszelSystemdService = z.infer<typeof systemdServiceSchema>;

export const systemDetailResponseSchema = z.object({
  systemId: z.string(),
  range: timeRangeSchema,
  fetchedAt: z.string(),
  unavailable: z.array(unavailableSourceSchema).optional(),
  points: z.array(statPointSchema),
  containers: z.array(containerItemSchema),
  services: z.array(systemdServiceSchema),
});
export type BeszelSystemDetailResponse = z.infer<
  typeof systemDetailResponseSchema
>;

export const rpcContract = defineRpcContract({
  overview: {
    input: z.null(),
    output: overviewResponseSchema,
  },
  system_detail: {
    input: z
      .object({
        systemId: systemIdSchema,
        range: timeRangeSchema.default("1h"),
      })
      .strict(),
    output: systemDetailResponseSchema,
  },
});
