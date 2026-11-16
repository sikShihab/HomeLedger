# HomeLedger

A collaborative household expense and bill tracker. One shared, real-time dashboard for everyone who lives in the house.

- **Zero dependencies.** Node 22.13+ only (built-in SQLite). No `npm install`, no build step.
- One process serves the API, the real-time stream and the web app.
- Your data is a single SQLite file.

## Run it

```bash
node server.js            # http://localhost:3000
```

or with Docker:

```bash
docker compose up -d --build
```

| Env var    | Default                   | Purpose                              |
|------------|---------------------------|--------------------------------------|
| `PORT`     | `3000`                    | HTTP port                            |
| `APP_NAME` | `HomeLedger`              | Product name shown in the UI/title   |
| `DB_PATH`  | `./data/homeledger.db`    | SQLite file (put it on a volume)     |
| `TRUST_PROXY` | _off_                  | Set to `true` behind a reverse proxy / PaaS so rate limits use each visitor's real IP (otherwise everyone shares the proxy's IP and gets limited together) |

Run the tests with `npm test`. Press `n` anywhere in the app to add an expense.

## Deploy

**Put it behind HTTPS.** Sign-in tokens travel in headers, so never run it on the open internet over plain HTTP.

- **Any VPS (simplest):** `docker compose up -d --build`, then put Caddy in front, which gets HTTPS certificates automatically:
  ```
  # Caddyfile
  ledger.example.com {
      reverse_proxy localhost:3000
  }
  ```
- **Render:** `render.yaml` is a ready Blueprint (Docker service + 1 GB disk at `/data`, health check on `/healthz`, `TRUST_PROXY=true`). New → Blueprint → select the repo. Persistent disks need a paid instance.
- **Fly.io:** `fly.toml` is included. Run `fly launch --no-deploy --copy-config`, `fly volumes create homeledger_data --size 1`, then `fly deploy`.
- **Railway or anything else with Docker:** deploy this folder, mount a volume at `/data`, set `TRUST_PROXY=true`, health check `/healthz`.
- **Not Vercel / Netlify / Lambda.** The app needs a long-running process, a writable disk for SQLite and open SSE connections. Serverless hosts would lose data.
- If you use nginx, disable buffering for the live-update stream: `proxy_buffering off;` for `/api/events`.
- **Run a single instance.** Live updates are held in memory, and SQLite is a single-writer database. One small instance comfortably serves a household, or hundreds of them.
- **Back up** the `/data` volume (or the `.db` file) regularly.

## How access works

1. The person who creates a household becomes its **Admin**.
2. Admins create **invitation links** (`/#/join/<token>`) with a role, an optional expiry and an optional max-uses count. They can revoke a link at any time.
3. Opening a link shows only the household name. Joining gives the person a session on that device.
4. Every data request needs a signed-in session. Anonymous visitors, or someone who only guesses the site URL, get nothing.
5. Removing a member ends their sessions and live connection immediately. Their past entries stay.
6. To use a household on a second device, a signed-in user creates a **one-time sign-in link** (valid 15 minutes) under *Household → Sign in on another device*.

**Roles and permissions.** Admins can do everything. For each Member, an admin can toggle *add expenses*, *add bills* and *record payments*. Members can edit or delete only what they created. A household always keeps at least one admin.

## Security notes

- Session and one-time sign-in tokens are stored hashed (SHA-256). Invite tokens are stored in plain text so admins can re-copy active links. They are visible to admins only.
- The invite token lives in the URL **fragment** (`#/join/…`), so it is never sent to the server in a request line, access log or `Referer`. The app also scrubs it from the address bar after joining.
- Strict Content-Security-Policy (no inline scripts or styles), `X-Frame-Options: DENY`, no-referrer. User text is only ever inserted as text nodes.
- Rate limits on household creation, joining, invite lookups and device sign-in. These are in-memory and per-IP, so with a reverse proxy make sure the real client IP is what the limiter sees, or add limits at the proxy.
- CSV export neutralises spreadsheet formula injection.
- There are no passwords or email addresses, by design. Identity is "this device holds a valid session", and a lost device is handled by removing the member (or by them leaving) from the Household page.

## Money and splitting

- Amounts are stored as integer cents.
- Each entry (an *expense* or a *bill*) has a category, date, optional due date and a list of people it is split between equally.
- Payments are recorded against entries. Partial payments are supported and overpaying is rejected.
- **Balances:** whoever pays gets credit, and everyone in the split owes their equal share of each payment. *Settle up* payments between members bring balances back toward zero, and the app suggests the fewest transfers.
- **Dashboard totals** are per month, by the entry's date: total, per category, paid, pending and overdue.

## Mobile and install

The UI is responsive (bottom navigation, floating add button, bottom-sheet forms) and ships a web manifest, so "Add to Home Screen" gives an app-like icon on Android and iOS.

## Project layout

```
server.js        API, auth, SQLite schema, real-time (SSE), static files
public/          index.html, app.js (UI), styles.css
test/api.test.js end-to-end API tests (npm test)
```

## Ideas for later

Recurring bills (there is a "copy to next month" button today), unequal splits, receipt photos, push/email reminders for due dates, and a multi-instance setup using Postgres plus a message bus.
