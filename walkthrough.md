# Milestone 1 Walkthrough — Backend API Proxy & Passcode Auth

Milestone 1 is complete. Your Next.js (App Router + TypeScript + Tailwind CSS) backend is scaffolded alongside your existing [spec.md](file:///Users/Nick/Documents/AI%20Projects/Air%20Con%20App/spec.md), [melview-spike.ts](file:///Users/Nick/Documents/AI%20Projects/Air%20Con%20App/scripts/melview-spike.ts), `.env.local`, and `.agents/` directory — all left intact.

---

## How the Backend Works (Big Picture)

```mermaid
flowchart LR
    Phone["Your Phone / Browser"] -->|"1. POST /api/auth (passcode)"| AuthRoute["api/auth/route.ts"]
    AuthRoute -->|"Sets signed HttpOnly ac_session cookie"| Phone
    Phone -->|"2. GET /api/units (cookie sent automatically)"| UnitsRoute["api/units/route.ts"]
    UnitsRoute -->|"Verifies cookie"| AuthLib["lib/auth.ts"]
    UnitsRoute -->|"Checks 20s TTL cache"| MelviewLib["lib/melview.ts"]
    MelviewLib -->|"Cache miss / ?refresh=1 / post-command"| MELView["api.melview.net (AU/NZ)"]
    Phone -->|"3. POST /api/units/[id]/command"| CmdRoute["api/units/[id]/command/route.ts"]
    CmdRoute -->|"Sends command + polls up to 5s + clears cache"| MelviewLib
```

> [!IMPORTANT]
> Your `MELVIEW_EMAIL`, `MELVIEW_PASSWORD`, `APP_PASSCODE`, `SESSION_SECRET`, and MELView's upstream `auth=` cookie **never leave the server**. Both core library files start with `import 'server-only'`, which causes Next.js to fail the build if a browser component ever tries to import them by mistake.

---

## Plain-English Guide to Every New File

### 1. Core Server Libraries (`src/lib/`)

- **[auth.ts](file:///Users/Nick/Documents/AI%20Projects/Air%20Con%20App/src/lib/auth.ts)** — *Your household passcode bouncer & cookie signer.*
  - Checks a user-submitted passcode against `process.env.APP_PASSCODE` using constant-time comparison (`crypto.timingSafeEqual`) so attackers cannot guess the passcode by measuring response times.
  - Creates a signed session token (`<base64url-payload>.<hmac-sha256-signature>`) using `process.env.SESSION_SECRET` that stays valid for 30 days.
  - Attaches that token as an `HttpOnly`, `SameSite=Lax` cookie (`ac_session`, plus `Secure` in production on Vercel) so browser JavaScript cannot read or steal it.
  - Exports `requireAuth(request)`, which every protected API route calls at the very top; if the cookie is missing, edited/tampered with, or expired, it immediately returns `401 Unauthorized`.

- **[melview.ts](file:///Users/Nick/Documents/AI%20Projects/Air%20Con%20App/src/lib/melview.ts)** — *Your server-side translator & rate-limit shield for Mitsubishi MELView.*
  - Extracted directly from the working Milestone 0 script [melview-spike.ts](file:///Users/Nick/Documents/AI%20Projects/Air%20Con%20App/scripts/melview-spike.ts).
  - **MELView session reuse:** Logs into `api.melview.net/api/login.aspx` and keeps MELView's `auth=` cookie in server memory for 20 minutes. If MELView ever expires it early (401/403 or HTML redirect), it automatically logs in once and retries.
  - **20-second status cache:** Stores the normalized unit list, status, and capabilities for 20 seconds (right inside the spec's 15–30s guardrail). If multiple requests arrive at once, they share a single in-flight fetch so MELView is never spammed.
  - **Structured command translation:** Accepts clean JSON fields (`power`, `setpoint`, `mode`, `fan`, `vaneVertical`, `vaneHorizontal`), validates ranges, and converts them to MELView tokens like `PW1,MD3,TS23`.
  - **5-second ACK confirmation:** After sending a command via `unitcommand.aspx`, it clears the status cache and polls MELView within a strict 5-second window until the AC unit actually reports the requested state. If 5 seconds pass without confirmation, it returns `timedOut: true` along with the unit's last observed state so the Milestone 2 UI can revert honestly and show a **Retry** button.
  - **Explicit diagnostics:** Distinguishes `connected` (normal), `unit_unreachable` (MELView responded, but the indoor Wi-Fi adapter reported a fault/offline flag), and `melview_unavailable` (auth error, 429 rate limit, timeout, or upstream outage).

---

### 2. Server-Side API Routes (`src/app/api/`)

- **[route.ts](file:///Users/Nick/Documents/AI%20Projects/Air%20Con%20App/src/app/api/auth/route.ts)** (`/api/auth`) — *Sign-in & session check.*
  - `POST /api/auth`: Reads `{ passcode }`. Returns `400` if blank/invalid JSON, `401` if wrong passcode, or `200 { authenticated: true }` with the signed `HttpOnly` cookie on success.
  - `GET /api/auth`: Returns `{ authenticated: true | false }` so the future Milestone 2 frontend knows immediately whether to show the passcode screen or the dashboard.

- **[route.ts](file:///Users/Nick/Documents/AI%20Projects/Air%20Con%20App/src/app/api/units/route.ts)** (`/api/units`) — *Read your AC units safely.*
  - Protected by `requireAuth`.
  - Returns `{ units, fetchedAt, cached, ttlSeconds, connectionState }` from the 20s cache, or bypasses the cache when called as `GET /api/units?refresh=1` (for pull-to-refresh).
  - Returns `503` with `connectionState: "melview_unavailable"` if MELView cannot be reached.

- **[route.ts](file:///Users/Nick/Documents/AI%20Projects/Air%20Con%20App/src/app/api/units/%5Bid%5D/command/route.ts)** (`/api/units/[id]/command`) — *Send a change and verify it stuck.*
  - Protected by `requireAuth`.
  - Validates the JSON command body (`400` if empty or invalid).
  - Returns `200 { confirmed: true, unit }` if confirmed within 5 seconds, `504 { confirmed: false, timedOut: true, lastConfirmedUnit }` if the 5-second ACK window expires, or `503` if MELView is unavailable.
  - Sets `Cache-Control: no-store` on all API routes so browsers/CDNs never cache private responses.

---

### 3. Minimal Next.js App Shell (`src/app/`)

- **[layout.tsx](file:///Users/Nick/Documents/AI%20Projects/Air%20Con%20App/src/app/layout.tsx)** & **[globals.css](file:///Users/Nick/Documents/AI%20Projects/Air%20Con%20App/src/app/globals.css)** — Sets up dark mode by default (`color-scheme: dark`), mobile viewport metadata, and Tailwind CSS v4.
- **[page.tsx](file:///Users/Nick/Documents/AI%20Projects/Air%20Con%20App/src/app/page.tsx)** — Simple dark-mode placeholder screen confirming the Milestone 1 API is ready; Milestone 2 will replace this with the full mobile-first PWA dashboard.

---

### 4. Project Configuration Files

- **[package.json](file:///Users/Nick/Documents/AI%20Projects/Air%20Con%20App/package.json)** — Declares dependencies (`next`, `react`, `react-dom`, `server-only`, `tailwindcss`, `typescript`, `vitest`) and npm scripts (`dev`, `build`, `start`, `test`).
- **[tsconfig.json](file:///Users/Nick/Documents/AI%20Projects/Air%20Con%20App/tsconfig.json)** — Strict TypeScript rules and the `@/*` → `src/*` import shortcut; excludes `scripts/` so your Milestone 0 spike script stays independent.
- **[next.config.ts](file:///Users/Nick/Documents/AI%20Projects/Air%20Con%20App/next.config.ts)** & **[postcss.config.mjs](file:///Users/Nick/Documents/AI%20Projects/Air%20Con%20App/postcss.config.mjs)** — Minimal Next.js and Tailwind CSS v4 build setup.
- **[vitest.config.ts](file:///Users/Nick/Documents/AI%20Projects/Air%20Con%20App/vitest.config.ts)** — Configures Vitest to run Node-based API tests with the `@/*` path alias and a tiny test stub for Next.js's `server-only` marker.
- **[.gitignore](file:///Users/Nick/Documents/AI%20Projects/Air%20Con%20App/.gitignore)** — Keeps `.env.local`, `.next/`, `node_modules/`, and build artifacts out of git.

---

### 5. Automated Tests (`tests/`)

All tests run against a fast, fake in-memory MELView server with a controllable clock — so they never hit your real AC unit and finish in under a second:

- **[mock-melview.ts](file:///Users/Nick/Documents/AI%20Projects/Air%20Con%20App/tests/helpers/mock-melview.ts)** — Shared test harness that simulates MELView's `/login.aspx`, `/rooms.aspx`, `/unitcommand.aspx`, and `/unitcapabilities.aspx` endpoints plus virtual time advancement.
- **[server-only.ts](file:///Users/Nick/Documents/AI%20Projects/Air%20Con%20App/tests/mocks/server-only.ts)** — One-line no-op stub so Vitest can import `server-only` modules in Node.
- **[auth.test.ts](file:///Users/Nick/Documents/AI%20Projects/Air%20Con%20App/tests/auth.test.ts)** (6 tests) — Verifies wrong/missing passcode rejection, signed `HttpOnly` cookie issuance, `GET /api/auth`, and `401` rejection for missing, tampered, or expired cookies on protected routes.
- **[units-cache.test.ts](file:///Users/Nick/Documents/AI%20Projects/Air%20Con%20App/tests/units-cache.test.ts)** (6 tests) — Verifies 20s cache hits (zero extra MELView calls), `?refresh=1` bypass (while still reusing the MELView auth cookie), automatic expiry after 20s, immediate cache invalidation after sending a command, `unit_unreachable` fault mapping, and `503 melview_unavailable`.
- **[command-ack.test.ts](file:///Users/Nick/Documents/AI%20Projects/Air%20Con%20App/tests/command-ack.test.ts)** (5 tests) — Verifies command translation (`PW1,MD3,TS23.5,FS2`), confirmation within 5s, `504` timeout handling with `lastConfirmedUnit` and cache clearing, strict 5s stop during slow responses, `400` validation errors, and zero secret leakage in responses.

---

## Verification Results

| Check | Command | Result |
| :--- | :--- | :--- |
| Automated unit & API tests | `npm test` | **17 / 17 passed** across 3 suites (380ms) |
| Production build & lint | `npm run build` | **Passed** (`/`, `/api/auth`, `/api/units`, `/api/units/[id]/command`) |
| Strict TypeScript check | `npx tsc --noEmit` | **Passed** (0 errors) |
| Milestone 0 spike script | `node scripts/melview-spike.ts --help` | **Intact** (prints CLI usage cleanly) |
