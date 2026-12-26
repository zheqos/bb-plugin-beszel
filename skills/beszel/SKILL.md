---
name: beszel
description: Configure and inspect the Beszel monitoring BB plugin (settings, on-demand RPC methods, and zero-background-load design).
---

# Beszel Monitoring Plugin (`beszel`)

Displays Beszel Hub host telemetry in Cards or sortable Table views, SVG history charts, Docker containers, and systemd service status natively inside a BB sidebar tab (`/plugins/beszel/monitoring`).

## Zero Background Load

- Runs **no** server-side background services, schedules, or polling timers.
- Authenticates lazily with Beszel's PocketBase API and caches the session token in memory on the BB server (transparently refreshing on 401/expiry).
- Auto-refresh runs only while the Beszel tab is mounted and `document.visibilityState === "visible"`.

## Settings (`bb plugin config beszel`)

| Key | Secret | Purpose |
| --- | --- | --- |
| `beszelUrl` | No | Server-side URL reachable from the BB server (e.g. `http://127.0.0.1:8090` or `http://beszel:8090`). |
| `publicUrl` | No | Browser-reachable URL opened by the **Open Beszel** button (e.g. `https://beszel.example.com`). |
| `email` | No | Dedicated least-privilege `readonly` Beszel account email (used with `password` when `apiToken` is not set). |
| `password` | Yes | Stored server-side in BB's `0600` plugin secrets store; never exposed to the frontend. |
| `apiToken` | Yes | Optional PocketBase static Bearer / Impersonate token (for Beszel hubs using OIDC with `DISABLE_PASSWORD_AUTH=true`). Takes precedence over `email`/`password` when set; stored server-side as a secret. |
| `refreshIntervalSeconds` | No | UI refresh cadence while visible (`5`–`300`, default `15`). |

## RPC Surface (`bb plugin rpc call beszel <method>`)

- `overview` (input: `null`) — Returns summary badges, all accessible systems with OS/kernel/CPU/RAM/Disk/Load/Net/Temp/Updates/Systemd metrics, and active triggered alerts.
- `system_detail` (input: `{ "systemId": "<id>", "range": "1h" | "12h" | "24h" }`) — Returns time-series metrics (`points`), Docker `containers`, and `systemd_services` for one host.
