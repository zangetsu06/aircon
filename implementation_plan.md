# Milestone 2 Implementation Plan — Mobile-First PWA Frontend

Build the dark-mode, one-handed PWA frontend specified in [SPEC.md](file:///Users/Nick/Documents/AI%20Projects/Air%20Con%20App/SPEC.md) on top of the verified Milestone 1 API routes (`/api/auth`, `/api/units`, and `/api/units/[id]/command`).

> [!IMPORTANT]
> **Strict v1 Scope & Security Boundaries**
> - No Section 4 out-of-scope features (no schedules, timers, energy charts, local LAN transport, or smart-home bridges).
> - Zero `server-only` imports, credentials, or MELView tokens in any client component; all network calls go exclusively through `/api/*`.
> - `.env.local` is never read or logged.

---

## Proposed File Structure & Changes

### 1. Client-Safe Types & Preset Configuration (`src/lib/`)

- **[NEW] `src/lib/types.ts`**
  - Extracts shared, client-safe TypeScript interfaces (`UnitMode`, `ConnectionState`, `UnitStatus`, `UnitCapabilities`, `UnitSnapshot`, `UnitsResult`, `UnitCommandInput`) plus API response types (`AuthResponse`, `CommandAckResponse`, `ApiErrorResponse`).
  - Adds client-facing UI connection badge state (`DisplayConnectionState = 'connected' | 'syncing' | 'unit_unreachable' | 'melview_unavailable'`).
- **[MODIFY] [melview.ts](file:///Users/Nick/Documents/AI%20Projects/Air%20Con%20App/src/lib/melview.ts)**
  - Imports and re-exports those shared types from `src/lib/types.ts` so all existing Milestone 1 server routes and 17 tests stay 100% compatible without any client bundle touching `server-only`.
- **[NEW] `src/lib/presets.ts`**
  - Simple, editable config file defining the v1 one-tap presets from [SPEC.md](file:///Users/Nick/Documents/AI%20Projects/Air%20Con%20App/SPEC.md):
    1. **Cool Living Room 23°C** (`power: true`, `mode: 'cool'`, `setpoint: 23`, `fan: 0`, optional room match `"Living Room"` with fallback to the first unit)
    2. **Bedtime Quiet 21°C** (`power: true`, `mode: 'cool'`, `setpoint: 21`, `fan: 1`)
    3. **Quick Warm-Up 22°C** (`power: true`, `mode: 'heat'`, `setpoint: 22`, `fan: 5`)
  - Includes pure helper functions to resolve target unit(s), clamp preset setpoints to each unit's `minTemp`/`maxTemp` and `tempStep`, and disable presets whose mode isn't supported by a unit (e.g., `coolOnly`).
- **[NEW] `src/lib/unit-controls.ts`**
  - Pure UI helpers for:
    - Building supported fan speed options from `capabilities.fanStages` (`0: Auto`, `1: Quiet/Low`, `2: Low`, `3: Medium`, `5: High`, `6: Super`).
    - Building supported vertical vane options strictly when `capabilities.hasVaneVertical` is true (`0: Auto` only when `hasVaneAuto` is true, plus `7: Swing` and fixed positions `1`–`5`).
    - Computing mode-aware temperature bounds (`tempBoundsByMode[mode]` with fallback to `minTemp`/`maxTemp`) and stepping cleanly by `capabilities.tempStep` (`0.5` or `1`).
    - Formatting connection badge labels & tones for the 4 spec states (`Connected (MELView)`, `Syncing...`, `Unit Unreachable`, `MELView Unavailable`).

---

### 2. Data & Command ACK Hook (`src/hooks/`)

- **[NEW] `src/hooks/useAirConDashboard.ts`**
  - Owns the full client-side state machine connecting React to Milestone 1's API routes:
    - **Auth bootstrap:** Calls `GET /api/auth` on mount (`checking` → `locked` or `unlocked`). Handles `POST /api/auth` login and automatically returns to `locked` if any API call later responds with `401`.
    - **Unit fetching & caching:** Calls `GET /api/units` (respecting the 20s server cache) on unlock and every 25s while visible, and `GET /api/units?refresh=1` on manual refresh. Tracks `lastUpdatedAt` for the live `"Last updated X seconds ago"` indicator.
    - **Visibility-aware polling:** Listens to `document.visibilitychange`. Immediately pauses background polling and the relative-time ticker when `document.visibilityState === 'hidden'`, and resumes when visible again (triggering a cached refresh if stale ≥ 20s). Never polls over an in-flight command.
    - **No Optimistic Lies (Command ACK):**
      - Keeps `units` strictly as the last **server-confirmed** state—never mutating values optimistically before MELView confirms.
      - Tracks `pendingByUnitId` (the in-flight `UnitCommandInput` + human label like `"Setting 23.0°C..."`) and `errorByUnitId` (message, `timedOut`, and the exact `failedCommand` payload for one-tap **Retry**).
      - Calls `POST /api/units/[id]/command`:
        - `200 { confirmed: true, unit }`: replaces that unit with confirmed data, clears pending/error state, updates `lastUpdatedAt`.
        - `504 { confirmed: false, timedOut: true, lastConfirmedUnit }`: reverts cleanly to `lastConfirmedUnit` (if present, else keeps current confirmed state) and surfaces an inline timeout notice with **Retry** and **Dismiss**.
        - `503` / network error: reverts cleanly, marks connection state appropriately (`MELView Unavailable`), and exposes inline **Retry**.
    - **All Off & Presets:** Provides `triggerPreset(preset)` and `turnAllOff()` helpers that dispatch commands through the exact same ACK + revert/Retry pipeline.

---

### 3. Mobile-First Dark UI Components (`src/components/`)

All interactive controls will enforce `min-h-[44px]` / `min-w-[44px]` tap targets, clear dark-mode contrast on `#090d16` / `slate-900` surfaces, and zero horizontal overflow on a `390x844` mobile viewport.

- **[NEW] `src/components/Icons.tsx`**
  - Crisp, zero-dependency inline SVG icons for AC modes (Cool snowflake, Heat sun/flame, Dry droplet, Fan blades, Auto sparkle), Power, Refresh, Chevron, Lock, Alert, and Spinner.
- **[NEW] `src/components/PasscodeGate.tsx`**
  - Mobile-first dark passcode lock screen with masked input, optional visibility toggle, clear inline error feedback on wrong passcode, and full-width ≥ 48px unlock button.
- **[NEW] `src/components/ConnectionBadge.tsx`**
  - Renders the exact 4 diagnostic badges (`Connected (MELView)`, `Syncing...`, `Unit Unreachable`, `MELView Unavailable`) with semantic dot/pulse indicators and accessible contrast.
- **[NEW] `src/components/PresetChips.tsx`**
  - Horizontal quick-action preset bar at the top of the dashboard with ≥ 44px chips, pending spinner on active preset, and subtle indication if a preset isn't supported by the unit.
- **[NEW] `src/components/UnitCard.tsx`**
  - Compact room card displaying:
    - Room name + `ConnectionBadge` (plus brief helper hint when `Unit Unreachable`).
    - Large, high-contrast tabular-numeral readout for **Indoor Temp** vs. **Target Setpoint** and active **Mode** icon/pill.
    - One-tap **Power** button (`48x48px`) and `-` / `+` temperature steppers (`48x48px`) matching `capabilities.tempStep` (`0.5°C` or `1°C`).
    - Explicit pending status pill while a command is in flight (e.g., `"Syncing: Setpoint 23.0°C..."`) and inline error/timeout banner with **Retry** button on failure.
    - Expandable **Controls** section showing only supported **Mode**, **Fan Speed**, and **Vane / Airflow** controls.
- **[NEW] `src/components/Dashboard.tsx`**
  - Top bar (app title, `"Last updated X seconds ago"`, manual Refresh button), `PresetChips`, global `MELView Unavailable` banner if needed, skeleton loading cards on cold load (preventing layout shift), list of `UnitCard`s, and sticky bottom thumb-zone **All Off** master button.
- **[NEW] `src/components/AirConApp.tsx`**
  - Client root component switching cleanly between loading skeleton, `PasscodeGate`, and `Dashboard`.

---

### 4. App Shell & Installable PWA Setup (`src/app/` & `public/`)

- **[MODIFY] [page.tsx](file:///Users/Nick/Documents/AI%20Projects/Air%20Con%20App/src/app/page.tsx)**
  - Replaces the Milestone 1 placeholder with `<AirConApp />`.
- **[MODIFY] [layout.tsx](file:///Users/Nick/Documents/AI%20Projects/Air%20Con%20App/src/app/layout.tsx)**
  - Adds PWA metadata (`manifest: '/manifest.json'`, `appleWebApp` standalone config, home-screen icons, `viewportFit: 'cover'`, dark `themeColor: '#090d16'`).
- **[MODIFY] [globals.css](file:///Users/Nick/Documents/AI%20Projects/Air%20Con%20App/src/app/globals.css)**
  - Adds subtle mobile touch polish (`-webkit-tap-highlight-color: transparent`, safe-area spacing utilities, dark scrollbar styling).
- **[NEW] `public/manifest.json`**
  - Standalone PWA manifest (`display: "standalone"`, `start_url: "/"`, dark theme/background colors, portrait orientation, PNG icons).
- **[NEW] `public/icons/icon-192.png`, `public/icons/icon-512.png`, `public/icons/apple-touch-icon.png`, `public/icons/icon.svg`**
  - Clean, minimal dark-mode home-screen icon set (cool-blue thermostat/airflow emblem on deep navy `#090d16` rounded canvas) generated locally with no external dependencies.

---

## Verification Plan

1. **Automated Tests & Build**
   - Add unit tests in `tests/ui-helpers.test.ts` covering preset resolution/clamping, capability-gated fan/vane option filtering, temperature stepping (`0.5°C` vs `1°C`), and connection badge mapping.
   - Run `npm test` (all 17 Milestone 1 tests + new Milestone 2 helper tests pass).
   - Run `npx tsc --noEmit` and `npm run build` (confirming zero TypeScript errors and zero `server-only` boundary leaks).

2. **Built-In Browser Verification (`390x844` Mobile Viewport)**
   - Run a temporary local mock MELView HTTP server alongside Next.js (using test-only env vars overriding `MELVIEW_BASE_URL` and `APP_PASSCODE` so `.env.local` is never read and the real AC unit is never touched).
   - Verify end-to-end in Antigravity's built-in Chrome browser at `390x844`:
     - **Cold load & Passcode Lock Screen:** confirms `GET /api/auth`, rejects an invalid passcode with inline feedback, unlocks via `POST /api/auth`.
     - **Dashboard & PWA:** verifies dark-mode contrast, ≥ 44px tap targets on all interactive buttons, room temp vs. setpoint, connection badge, presets, expandable mode/fan/vane controls, `"Last updated X seconds ago"` + manual Refresh, **All Off** master button, and `/manifest.json` + icons.
     - **Simulated `504` Timeout Revert + Retry:** triggers a command when the mock server holds back confirmation past 5s → verifies explicit `Syncing...` pending state → verifies `504` response cleanly reverts UI to `lastConfirmedUnit` and shows inline **Retry** → clicks **Retry** and confirms the unit updates cleanly.
     - **Security check:** confirms zero credentials or upstream MELView tokens appear in browser network responses or client JS.
   - Capture `390x844` mobile screenshots and include them in the Milestone 2 Walkthrough artifact alongside a plain-English guide to how React state, hooks, and `fetch` connect the UI to Milestone 1's API routes.
