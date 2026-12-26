Inspect every Linux server, VPS, and homelab host tracked by your Beszel Hub directly inside a BB sidebar tab, with metrics fetched only while the dashboard is open.

## What you get

- **Cards and sortable Table views:** Switch between resource cards and a compact sortable table showing status, OS, uptime, CPU, memory, disk, network throughput, load average, temperature, pending package updates, and systemd health. Your chosen view persists locally.
- **On-demand host drill-down:** Open any system for interactive inline SVG charts (`1h`, `12h`, and `24h`) tracking CPU, memory, and TX/RX network throughput, with quick tabs to jump between hosts.
- **Docker and systemd details:** View Docker container status, health, update badges, CPU, memory, and network rates alongside systemd service counts with failed units highlighted first and a filterable full list.
- **Alerts and updates at a glance:** Summary pills surface offline hosts, security updates, failed units, and triggered Beszel alerts, paired with a header shortcut to your Beszel web UI.

## How it works

This plugin runs no background services, schedules, or server-side polling timers. Requests go through your BB server to Beszel's PocketBase API only when the **Beszel** tab is active, pausing auto-refresh automatically whenever the tab is hidden or closed. Your password or API token stays in BB's server-side secrets store and is never exposed to the browser.

## Appearance

Every card, table row, badge, and chart uses BB's semantic theme tokens and adapts automatically to light and dark modes. The screenshots were captured with the [Claudyan](https://getbb.app/marketplace/claudyan) theme (`bb plugin install https://github.com/zheqos/bb-plugin-claudyan`), which pairs closely with this dashboard's flat surfaces and crisp typography.

## Requirements

Requires a running self-hosted Beszel Hub (https://beszel.dev) reachable from your BB server and a Beszel user account (a dedicated `readonly` user is recommended). Configure the Hub URL, optional Public URL, either an API token (PocketBase impersonate token for OIDC / `DISABLE_PASSWORD_AUTH=true` hubs) or email/password, and refresh interval in **Settings -> Plugins -> Beszel**.
