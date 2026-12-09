# Contributing to Cortix

Thanks for contributing to Cortix, a local-first, object-oriented PKM app. This guide covers the repository layout, workflows, and conventions. Please read it before opening a change. (中文版见 [CONTRIBUTING-zh.md](./CONTRIBUTING-zh.md)。)

## Prerequisites

| Tool | Version | Notes |
| --- | --- | --- |
| Node.js | ≥ 22.13 (24 LTS+ recommended) | `@cortix/db` tests run real SQLite through the built-in `node:sqlite`; older versions need an experimental flag |
| pnpm | ≥ 10 (repo pins 12.x) | Pinned via `packageManager` in the root `package.json`; activate with `corepack enable` |

```bash
pnpm install        # first install; the esbuild build script is allowlisted in pnpm-workspace.yaml
pnpm dev            # starts apps/web (Vite, http://localhost:5173)
```

## Common Commands (from the repo root)

```bash
pnpm dev            # dev server (HMR works across workspace packages)
pnpm build          # build everything (internal packages need no build; only web runs vite build)
pnpm test           # all vitest suites
pnpm typecheck      # all tsc type checks
pnpm --filter @cortix/web dev   # run any script in a single package
```

Minimum verification before submitting: `pnpm -r typecheck && pnpm -r test && pnpm build` — all three must pass.

## Monorepo Layout

```
cortix/
├── apps/web/          @cortix/web — Vite + React 19 app (UI, stores, routing, Peek stack)
└── packages/
    ├── core/          @cortix/core — pure domain logic: types, Zod validation, utilities (no React)
    └── db/            @cortix/db  — storage engine: wa-sqlite Web Worker, repositories, query compiler
```

Dependencies flow strictly one way: `web → db → core` and `web → core`. Never import against the arrow or create cycles.

**How internal packages are consumed**: `@cortix/core` and `@cortix/db` export TypeScript source directly (`exports → ./src/index.ts`) with no build step. Vite/vitest treat pnpm-symlinked workspace packages as source, so HMR works end to end. To expose new capability from a package, add one export line to its `src/index.ts` barrel.

## Layering & Import Conventions

Runtime call chain: `components → stores (zustand) → repositories → queryBuilder → sqlite-worker (Web Worker)`.

| Context | Style |
| --- | --- |
| Cross-package (web importing core/db) | `import { objectRepo } from '@cortix/db'` |
| Inside the web app | `@/components/...`, `@/stores/...`, `@/lib/icons`, `@/lib/colors` (wired in both `vite.config.ts` and tsconfig paths) |
| Inside a package | relative imports (`../client`, `./types/schema`); no aliases |

Public surface goes through each package's barrel (`packages/*/src/index.ts`); never deep-import into a package's internals.

## Data Model in Brief

Four tables: `object_types` (type schema, property definitions in `properties_json`), `space_objects` (objects, property values in `properties_json`), `object_relations` (relation edge table, dual-written with the JSON), `collection_views` (view configs).

- Relation properties live in both `properties_json` (array of target IDs) and the `object_relations` edge table. All writes must go through `collectRelationStatements` / `updateObjectProperty` to keep the two in sync.
- `SCHEMA_SQL` is idempotent (`CREATE TABLE IF NOT EXISTS`); seed data runs only on an empty database (`runMigrationsAndSeed`). For breaking schema changes, use the `resetWorkspaceData` path and update the seed together.
- Seven property types: `text / number / date / checkbox / select / multi_select / relation`.

## Recipes

**Adding a property type** (five touch points):

1. `packages/core/src/types/schema.ts` — extend the `PropertyType` union and add a `PropertyConfigMap` entry
2. `packages/core/src/validation.ts` — `validatePropertyValue` branch + `coercePropertyValue` conversion rules
3. `packages/db/src/queryBuilder.ts` — filter clause, sort expression, and `getOperatorsForPropertyType`
4. `apps/web/src/components/properties/` — new cell component, registered in `registry.tsx`
5. If a seed example makes sense, update `packages/db/src/migrations.ts`

**Adding a view layout**: `ViewLayout` in `packages/core/src/types/view.ts` → render branch in `CollectionPage.tsx` → default views in `typeRepo.createType`.

**Adding a filter operator**: `FilterOperator` union → matching `build*Clause` in `queryBuilder.ts` → expose it via `getOperatorsForPropertyType`.

## Query Compiler Safety Rules (`queryBuilder.ts`)

- Every property ID interpolated into a JSON path must pass `assertSafePropertyId` (allowlist `/^[a-zA-Z0-9_-]+$/`). This is the SQL-injection boundary and is covered by tests.
- All user values bind through parameters (`?`); never concatenate values into SQL.
- Sorting keeps the "empty values last" semantic (`emptyLast` CASE expression); follow it for new sortable types.

## Mobile Conventions (<768px via `max-md:`)

- Every hover-only affordance needs a touch path: `hidden group-hover/x:inline-flex` → `hidden max-md:inline-flex md:group-hover/x:inline-flex`
- Every `Popover.Content` carries `max-w-[calc(100vw-1rem)]` (Radix shifts on collision but never shrinks)
- Container padding uses `px-4 md:px-6`; viewport height uses `h-dvh`, never `vh`
- On narrow screens the table's settled strategy is horizontal scroll with a sticky first column (`sticky left-0`) — don't build a card fallback for it

## Testing

- Test files live next to their sources: `src/__tests__/*.test.ts`, discovered by vitest automatically.
- `@cortix/db` tests may `import { DatabaseSync } from 'node:sqlite'` and execute compiled queries against real SQLite (see `packages/db/src/__tests__/queryBuilder.test.ts`). Never start a Web Worker or wasm inside tests.
- Performance assertions (e.g. 1,000 rows < 50ms) stay in the suite; if a threshold is flaky on your machine, relax the number rather than deleting the assertion.

## Commit Conventions

- Conventional Commits: `feat(web): ...`, `fix(db): ...`, `refactor(core): ...` — scope is the package name (`web` / `core` / `db`; omit for root config).
- One commit, one concern; keep bulk import rewrites separate from behavior changes.
- Never commit build output: `dist/`, `node_modules/`, `*.tsbuildinfo`.

## Known Limits

- The main JS chunk is ~720 KB and trips Vite's size warning; route/modal-level dynamic `import()` is the expected follow-up.
- `wa-sqlite` needs OPFS or IndexedDB, so the app cannot run from `file://` — always use the dev server or built output.
- The repository has no git history yet; run `git init` and add a `.gitignore` (`node_modules`, `dist`, `.tmp`, `*.tsbuildinfo`) before collaborating.
