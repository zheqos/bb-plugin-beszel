# Beszel (`bb-plugin-beszel`)

Native server monitoring dashboard for [BB](https://getbb.app) powered by your self-hosted [Beszel](https://beszel.dev) Hub — switch between resource cards and a sortable table, inspect `1h` / `12h` / `24h` inline SVG charts, Docker containers, and systemd services with zero background polling when closed.

## Preview

### Table View (Dark)

![Beszel table view in dark mode](./screenshots/overview-table-dark.jpg)

### Cards View (Dark)

![Beszel cards view in dark mode](./screenshots/overview-cards-dark.jpg)

### More screenshots

| Host Detail — Charts, Docker & Systemd | Table View (Light) |
| :---: | :---: |
| ![Beszel host detail view](./screenshots/host-detail-dark.jpg) | ![Beszel table view in light mode](./screenshots/overview-table-light.jpg) |

> [!TIP]
> **Like the look in the screenshots?** They were captured with the [Claudyan](https://getbb.app/marketplace/claudyan) theme ([GitHub](https://github.com/zheqos/bb-plugin-claudyan)). Beszel uses BB's semantic theme tokens, so it adapts to any BB theme and pairs especially well with Claudyan's calm light & dark palettes (`bb plugin install https://github.com/zheqos/bb-plugin-claudyan`).

## Highlights

- **Cards & sortable Table views**: Switch between spacious resource cards and a dense sortable table (System, CPU, Memory, Disk, Net, Load / Temp, Updates, Services) with view preference saved locally.
- **Zero background load when closed**: No server-side background services, schedules, or polling timers; UI auto-refresh runs only while mounted and `document.visibilityState === "visible"`.
- **On-demand host drill-down**: Interactive `1h` / `12h` / `24h` inline SVG charts for CPU, Memory, and TX/RX Network throughput with instant host switcher tabs.
- **Docker & systemd inspection**: Container resource usage, health, and update badges alongside systemd service totals that surface failed units first with a filterable full service list.
- **Server-side secret storage**: Your Beszel password or API token is stored exclusively in BB's `0600` server-side secrets store and is never exposed to the browser.
- **Native BB theme support**: Built with BB semantic theme tokens for crisp dark and light mode rendering.

## Install

Install from the [BB Marketplace](https://getbb.app/marketplace/beszel) or via CLI:

```sh
bb plugin install https://github.com/zheqos/bb-plugin-beszel
```

## Setup

1. In your [Beszel Hub](https://beszel.dev), create a dedicated `readonly` user account (recommended).
2. In BB, open **Settings -> Plugins -> Beszel** (or run `bb plugin config beszel`) and configure:
   - **Beszel Hub URL** — Server-side URL reachable from your BB server (e.g. `http://127.0.0.1:8090` or `http://beszel:8090`).
   - **Public Beszel URL** *(optional)* — Browser-reachable URL opened by the **Open Beszel** header button (e.g. `https://beszel.example.com`).
   - **Beszel account email** & **password** — Credentials of your Beszel account (for standard password auth).
   - **Beszel API token** *(optional — for OIDC / `DISABLE_PASSWORD_AUTH=true`)* — A long-lived PocketBase Impersonate JWT generated for your `readonly` user in PocketBase (`/_/` → Collections → `users` → select user → **Impersonate**). When set, the plugin sends it as a `Bearer` token and skips password login.
   - **Auto-refresh interval** — Refresh cadence in seconds while the tab is visible (`5`–`300`, default `15`).

## Update

```sh
bb plugin update beszel
```

## Development

```sh
npm install
npm run typecheck
npm test
npm run build
```

Run `bash scripts/check-plugin.sh` to check the latest commit, or pass a trusted tag or commit as the first argument. The script uses two temporary copies, so uncommitted edits are excluded. It requires Git, Bash, Node.js, npm and the BB CLI.

GitHub Actions runs the same checks on pull requests and pushes to `main` using Node.js 22 and BB 0.52.0. It builds with only the dependencies available during a Git install, runs the SDK and TypeScript checks and tests, and compares the two builds, including the dynamically loaded modules. Tests use fixtures and a local HTTP server. No Beszel account or Hub is required.

## Feedback

Found a bug or have a feature request? [Open an issue](https://github.com/zheqos/bb-plugin-beszel/issues).

## License

[MIT](./LICENSE)
