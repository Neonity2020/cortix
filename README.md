# Cortix

A local-first, object-oriented personal knowledge management (PKM) app inspired by Capacities (**"Everything is an Object"**).

## Monorepo Structure

```text
cortix/
├── apps/
│   └── web/            # @cortix/web — Vite + React 19 UI, responsive views & Peek Stack
└── packages/
    ├── core/           # @cortix/core — domain types, Zod validation, pure utilities
    └── db/             # @cortix/db — wa-sqlite Web Worker (OPFS / IndexedDB) & repos
```

## Phase 1: Static Object Engine

- **Dynamic Object Types (`ObjectTypeSchema`)**: Create, edit, reorder, and delete custom object types with icons (Lucide & Emoji), theme colors, and ordered property definitions.
- **7 Polymorphic Property Types**: `text`, `number`, `date`, `checkbox`, `select` (inline option creation), `multi_select`, and `relation` (cross-type fuzzy search + inline create & link).
- **Multi-View Query Engine**: Switch between virtualized **Table View** (`@tanstack/react-table` + `@tanstack/react-virtual`, inline cell editing, column resizing & drag-and-drop reordering) and **Gallery View** (`isVisibleInCard` badges) with multi-condition `AND`/`OR` filtering and multi-field sorting.
- **Local-First SQLite Engine**: Runs `wa-sqlite` inside a dedicated Web Worker with OPFS (`AccessHandlePoolVFS`) and IndexedDB (`IDBBatchAtomicVFS`) persistence, `json_extract` / `json_each` filtering, and an `object_relations` edge table powering **Referenced By** backlinks and Peek Stack navigation.

## Tech Stack

- pnpm Workspaces (`pnpm@12.28.0`)
- Vite + React 19 + TypeScript 5 (`strict: true`)
- Tailwind CSS v4 + Radix UI + Lucide Icons
- `@tanstack/react-table` + `@tanstack/react-virtual`
- Zustand + Zod + ULID + `wa-sqlite` + `react-day-picker`

## Development

```bash
pnpm install
pnpm dev
pnpm typecheck
pnpm test
pnpm build
pnpm preview
```
