# 0001 — Expo + React Native as the single client codebase

- **Status:** Accepted, Nov 2026
- **Context:** The investor demo needs iOS, Android and a shareable web link, delivered quickly by a small team, with the landing page's exact brand.
- **Decision:** Build one Expo (SDK 58) app with Expo Router and TypeScript. The same code ships to Expo Go, EAS native builds and a static web export (Cloudflare Pages, with a phone frame on desktop). There is no separate web prototype; the earlier Vite prototype was removed.
- **Consequences:** One UI and one set of tests (Playwright drives the web build). Some platform differences remain: token storage on web (see SECURITY.md) and haptics. Native-only modules have to stay compatible with Expo Go during the demo phase.
