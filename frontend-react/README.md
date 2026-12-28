# `frontend-react/` — ohlao-sub2api React 19 C-side Frontend

Gradual C-side React 19 frontend coexisting with the Vue 3 Admin plane (`frontend/`), built on **OHLao Craft UI (`@ai-design-system/react@1.45.1`)** and sharing the exact same design tokens, appearance storage keys, auth session keys, and i18n source of truth (`../frontend/src/i18n/locales`).

## Architecture

- **Design System**: `@ai-design-system/{react,tokens,styles,effects,stream}@1.45.1` (version-locked against `frontend/package.json` via `pnpm run check:versions`).
- **API Boundary**: `features/*`, `components/*`, and `app/*` may only call `src/api/domains/*` (`pnpm run check:boundaries`). All HTTP goes through `src/api/transport.ts`.
- **Single-Source i18n**: `pnpm run sync:i18n` copies `../frontend/src/i18n/locales/{zh,en}` read-only into `src/i18n/locales-synced/` with a SHA-256 manifest verified by `pnpm run check:i18n`.

## Commands

```bash
pnpm install --frozen-lockfile
pnpm run sync:i18n
pnpm run check:i18n
pnpm run check:boundaries
pnpm run check:versions
pnpm run typecheck
pnpm run test
pnpm run build
```
