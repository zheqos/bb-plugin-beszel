export function formatPercent(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return value >= 100
    ? "100%"
    : value >= 10
      ? `${value.toFixed(1)}%`
      : `${value.toFixed(1)}%`;
}

export function formatStorageGb(gb: number | null): string {
  if (gb === null || !Number.isFinite(gb)) return "—";
  if (gb >= 1000) {
    return `${(gb / 1024).toFixed(2)} TB`;
  }
  if (gb >= 100) {
    return `${gb.toFixed(0)} GB`;
  }
  if (gb >= 10) {
    return `${gb.toFixed(1)} GB`;
  }
  return `${gb.toFixed(2)} GB`;
}

export function formatMemoryMb(mb: number): string {
  if (!Number.isFinite(mb) || mb <= 0) return "0 MB";
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(2)} GB`;
  }
  if (mb >= 100) {
    return `${mb.toFixed(0)} MB`;
  }
  return `${mb.toFixed(1)} MB`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let idx = 0;
  let value = bytes;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  const decimals = idx === 0 ? 0 : value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(decimals)} ${units[idx]}`;
}

export function formatRateBps(bps: number | null): string {
  if (bps === null || !Number.isFinite(bps)) return "—";
  if (bps < 1) return "0 B/s";
  const units = ["B/s", "KB/s", "MB/s", "GB/s"];
  let idx = 0;
  let value = bps;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  const decimals = idx === 0 ? 0 : value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(decimals)} ${units[idx]}`;
}

export function formatUptime(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return "—";
  const total = Math.floor(seconds);
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3_600);
  const mins = Math.floor((total % 3_600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${Math.max(1, mins)}m`;
}

export function formatClockTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function formatShortAxisTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function metricBarTone(percent: number | null): "normal" | "warn" | "critical" {
  if (percent === null) return "normal";
  if (percent >= 90) return "critical";
  if (percent >= 75) return "warn";
  return "normal";
}
