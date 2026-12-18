# SPEC.md — Mitsubishi AC Control PWA (v1)

**Status:** Ready for Antigravity v1 Build  
**Target Region:** Australia / New Zealand (Mitsubishi Electric — MELView)  
**Primary Device:** Mobile web (iOS Safari & Android Chrome via Add to Home Screen)

## 1. Objective
Replace the slow, clunky official **Mitsubishi Wi-Fi Control** app with a fast, reliable, one-handed Progressive Web App (PWA) for personal household use. Focus exclusively on the 90% daily actions—checking room temperature, toggling power, adjusting setpoint/mode, and triggering quick presets—with honest state feedback.

## 2. Locked Tech Stack & Architecture
Do not introduce alternative frameworks, native wrappers, or multi-vendor driver abstractions in v1.

| Layer | Choice | Notes |
| :--- | :--- | :--- |
| **Framework** | Next.js (App Router, TypeScript) | Single repo for UI + server-side API proxy |
| **Styling** | Tailwind CSS | Mobile-first, Dark Mode default, ≥ 44px tap targets |
| **App Delivery** | Progressive Web App (PWA) | `manifest.json`, home-screen icons, standalone display mode |
| **AC Transport** | Unofficial AU/NZ MELView API (`app.melview.net`) | Called strictly server-side from Next.js Route Handlers |
| **Hosting** | Vercel | Free tier; secrets configured in Vercel Environment Variables |
| **Secrets** | `.env.local` (never committed) | `MELVIEW_EMAIL`, `MELVIEW_PASSWORD`, `APP_PASSCODE`, `SESSION_SECRET` |

### Security & Rate-Limit Rules
- **Server-side only:** MELView credentials and session tokens must never reach the browser, client bundle, or logs.
- **Household passcode gate:** Require a simple passcode entry (`APP_PASSCODE`) on first visit, issuing an `HttpOnly`, `Secure`, `SameSite=Lax` session cookie so the public Vercel URL cannot be used by strangers.
- **Polling & cache guardrails:** Cache unit status server-side for **15–30 seconds** (bypassing cache immediately after a user command) and pause background polling when the browser tab is hidden so MELView does not rate-limit or block the IP.

## 3. Functional Requirements (v1 Scope)

### 3.1 At-a-Glance Dashboard
- **Room Cards:** Display all discovered units on a single screen, each showing:
  - Room name and explicit connection badge
  - Current indoor temperature vs. target setpoint (large, high-contrast type)
  - Active mode indicator (Cool, Heat, Dry, Fan, Auto)
  - One-tap **Power** toggle and `-` / `+` temperature steppers (0.5°C or 1°C, matching what the unit reports in the CLI spike)
- **Master Action:** Single **All Off** button at the top or bottom thumb zone.
- **Manual Refresh:** Pull-to-refresh or compact refresh button showing "Last updated X seconds ago."

### 3.2 Unit Controls (Expandable Card or Drawer)
Expose only the controls verified as supported by the household's unit(s) during Milestone 0:
- **Modes:** Cool, Heat, Dry, Fan Only, Auto
- **Fan Speed:** Auto, Quiet/Low, Medium, High
- **Vane / Airflow:** Auto, Swing, or basic fixed positions (if supported by unit)

### 3.3 No Optimistic Lies (Command ACK)
- When a user changes power, temperature, or mode, show a clear **pending/syncing** indicator on that control rather than pretending it already succeeded.
- Confirm state via a follow-up read from MELView.
- If confirmation fails or times out after **5 seconds**, revert the control to the last confirmed state and display an inline **Retry** button.

### 3.4 Explicit Connection Diagnostics
Replace generic "Offline" errors with clear, actionable badges:
- `Connected (MELView)` — Unit responded cleanly.
- `Syncing...` — Command or refresh in flight.
- `Unit Unreachable` — MELView is up, but the indoor Wi-Fi adapter is not responding (check power/Wi-Fi).
- `MELView Unavailable` — Auth error, rate limit, or upstream cloud outage.

### 3.5 One-Tap Presets
Include 2–4 configurable quick-action chips at the top of the dashboard (stored in a simple config file for v1):
- `[Preset 1 — e.g., Cool Living Room 23°C]`
- `[Preset 2 — e.g., Bedtime Quiet 21°C]`
- `[Preset 3 — e.g., Quick Warm-Up 22°C]`

## 4. Explicitly Out of Scope for v1 (Do Not Build)
Keep future ideas in `VISION.md`. Antigravity must **not** scaffold, stub, or abstract for any of the following in v1:
- Mitsubishi Heavy Industries (MHI / WF-RAC) or ESPHome / CN105 hardware bridges
- Local LAN ECHONET Lite UDP discovery or transport switching
- Native iOS/Android apps, SwiftUI/Kotlin, React Native, or home-screen widgets
- Wi-Fi pairing / onboarding flows or router diagnostics
- Visual weekly schedules, countdown timers, geofencing, or weather rules
- Multi-user RBAC, activity audit logs, or energy/kWh telemetry charts
- Home Assistant, Apple HomeKit, Matter, Google Home, or Alexa integrations

## 5. Build Milestones & Verification

1. **Milestone 0 — MELView CLI Spike (`scripts/melview-spike.ts`)**
   - Standalone TypeScript script reading `.env.local`.
   - Authenticates with `app.melview.net`, prints all units (ID, room name, indoor temp, setpoint, mode, fan, power), and supports a `--dry-run` default before applying a test command with `--apply`.
   - *Gate:* Do not start Next.js UI work until this script reads and updates the real unit reliably.

2. **Milestone 1 — API Proxy & Passcode Auth**
   - Implement `/api/auth`, `/api/units` (GET with short TTL cache), and `/api/units/[id]/command` (POST + confirmation check).
   - Add automated tests for auth rejection, cache hit/bypass, and 5-second command timeout handling.

3. **Milestone 2 — Mobile-First PWA UI**
   - Build passcode screen, dashboard cards, expandable unit controls, Command ACK pending/revert/retry flow, connection badges, presets, and PWA manifest.
   - Verify in Antigravity's browser at mobile viewport (`390x844`):
     - Cold load renders cached/skeleton state immediately without layout shift.
     - All interactive controls have ≥ 44px tap targets and clear dark-mode contrast.
     - Simulated API timeout cleanly reverts UI state and exposes the **Retry** action.
     - No secrets appear in browser network responses or client JS.
