---
trigger: always_on
---

# Project Rules

- Always treat `SPEC.md` as the source of truth for v1 scope. Never build features listed in Section 4 (Out of Scope).
- Never read, log, print, or hardcode credentials from `.env.local`. Always reference `process.env.*` server-side only.
- Never expose MELView credentials, session tokens, or direct MELView calls to client-side React code.
- Always cache/debounce MELView status reads (15–30s TTL) so we never trigger IP rate-limiting.
- Design mobile-first (390x844 viewport), dark mode default, with ≥ 44px tap targets.
- Keep diffs small and testable; verify UI changes in the built-in browser before marking tasks complete.
