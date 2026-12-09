# CONTRIBUTING — Cortix 开发指南

> English version: [CONTRIBUTING.md](./CONTRIBUTING.md)

感谢参与 Cortix（local-first 对象型 PKM）的开发。本文档描述仓库结构、开发流程与约定，提交改动前请通读。

## 环境要求

| 工具 | 版本 | 说明 |
| --- | --- | --- |
| Node.js | ≥ 22.13（推荐 24 LTS+） | `@cortix/db` 的测试用内置 `node:sqlite` 跑真实 SQLite，低版本需 experimental flag |
| pnpm | ≥ 10（仓库锁定 12.x） | 根 `package.json` 的 `packageManager` 已固定；可用 `corepack enable` 激活 |

```bash
pnpm install        # 首次安装；esbuild 构建脚本已在 pnpm-workspace.yaml 白名单
pnpm dev            # 启动 apps/web（Vite，默认 http://localhost:5173）
```

## 常用命令（根目录执行）

```bash
pnpm dev            # 开发服务器（HMR 跨包生效）
pnpm build          # 全仓构建（内部包免构建，仅 web 产 vite build）
pnpm test           # 全部 vitest 测试
pnpm typecheck      # 全部 tsc 类型检查
pnpm --filter @cortix/web dev   # 单包执行任意 script
```

提交前最低验证：`pnpm -r typecheck && pnpm -r test && pnpm build` 三项全绿。

## Monorepo 结构

```
cortix/
├── apps/web/          @cortix/web — Vite + React 19 应用（UI、stores、路由、peek 弹窗栈）
└── packages/
    ├── core/          @cortix/core — 纯域逻辑：类型、zod 校验、通用工具（无 React 依赖）
    └── db/            @cortix/db  — 存储引擎：wa-sqlite Web Worker、仓储层、查询编译器
```

依赖方向严格单向：`web → db → core`，`web → core`。禁止反向导入与循环依赖。

**内部包消费方式**：`@cortix/core` 与 `@cortix/db` 直接导出 TS 源码（`exports → ./src/index.ts`），没有构建步骤。Vite/vitest 会把 pnpm symlink 的 workspace 包当作源码处理，HMR 直通。给包新增对外能力时，在对应 `src/index.ts` 补一行导出即可。

## 分层与导入约定

运行时调用链：`components → stores(zustand) → repositories → queryBuilder → sqlite-worker(Web Worker)`。

导入写法：

| 场景 | 写法 |
| --- | --- |
| 跨包导入（web 中引 core/db） | `import { objectRepo } from '@cortix/db'` |
| web 应用内部 | `@/components/...`、`@/stores/...`、`@/lib/icons`、`@/lib/colors`（vite.config.ts 与 tsconfig paths 双配置） |
| 包内部相对引用 | `../client`、`./types/schema` 等，不用别名 |

新增导出一律走包的 barrel（`packages/*/src/index.ts`），不要从包内深路径导入。

## 数据模型速览

4 张表：`object_types`（类型 schema，属性定义存 `properties_json`）、`space_objects`（对象，属性值存 `properties_json`）、`object_relations`（关系边表，与 JSON 双写）、`collection_views`（视图配置）。

- 关系属性同时存在于 `properties_json`（目标 ID 数组）与 `object_relations` 边表；所有写入必须经 `collectRelationStatements` / `updateObjectProperty` 保持双写一致。
- `SCHEMA_SQL` 是幂等 `CREATE IF NOT EXISTS`；种子数据仅在空库执行（`runMigrationsAndSeed`）。破坏性 schema 变更请走 `resetWorkspaceData` 流程并同步更新种子。
- 属性类型共 7 种：`text / number / date / checkbox / select / multi_select / relation`。

## 常见任务清单

**新增属性类型**（全链路 5 处）：

1. `packages/core/src/types/schema.ts`：`PropertyType` 联合 + `PropertyConfigMap` 条目
2. `packages/core/src/validation.ts`：`validatePropertyValue` 分支 + `coercePropertyValue` 转换规则
3. `packages/db/src/queryBuilder.ts`：过滤 clause + 排序表达式 + `getOperatorsForPropertyType`
4. `apps/web/src/components/properties/`：新 Cell 组件并注册进 `registry.tsx`
5. 如需种子示例，更新 `packages/db/src/migrations.ts`

**新增视图布局**：`packages/core/src/types/view.ts` 的 `ViewLayout` → `CollectionPage.tsx` 分支渲染 → `typeRepo.createType` 默认视图。

**新增过滤操作符**：`FilterOperator` 联合 → `queryBuilder.ts` 对应 `build*Clause` → `getOperatorsForPropertyType` 暴露给 UI。

## 查询编译器安全红线（`queryBuilder.ts`）

- 属性 ID 拼入 JSON path 前必须通过 `assertSafePropertyId`（白名单 `/^[a-zA-Z0-9_-]+$/`），这是防 SQL 注入的关键路径，已有测试覆盖。
- 一切用户值走参数绑定（`?`），严禁字符串拼接进 SQL。
- 排序保持「空值垫底」语义（`emptyLast` CASE 表达式），新增排序类型请沿用。

## 移动端适配规范（<768px 用 `max-md:`）

- hover 专属交互必须提供触屏路径：`hidden group-hover/x:inline-flex` → `hidden max-md:inline-flex md:group-hover/x:inline-flex`
- 所有 `Popover.Content` 必须带 `max-w-[calc(100vw-1rem)]`（Radix 只做碰撞位移不收缩）
- 容器留白用 `px-4 md:px-6`；视口高度用 `h-dvh`，不用 `vh`
- 表格在窄屏的既定策略是横向滚动 + sticky 首列（`sticky left-0`），不要为移动端另做卡片降级

## 测试

- 测试文件与源码同目录放置：`src/__tests__/*.test.ts`，vitest 自动发现。
- `@cortix/db` 的测试可直接 `import { DatabaseSync } from 'node:sqlite'` 在真 SQLite 上跑查询编译产物（参考 `packages/db/src/__tests__/queryBuilder.test.ts`），不要在测试中启动 Web Worker / wasm。
- 性能断言（如 1,000 行 <50ms）保留在测试中，本机波动大时放宽阈值而不是删除断言。

## 提交规范

- Conventional Commits：`feat(web): ...`、`fix(db): ...`、`refactor(core): ...`，scope 取包名（`web` / `core` / `db` / 根配置省略）。
- 一个提交做一件事；导入路径批量大改与逻辑变更分开提交。
- 不提交生成物：`dist/`、`node_modules/`、`*.tsbuildinfo`。

## 已知边界

- 主 JS chunk 约 720 KB，触发 Vite 体积告警；引入路由级/弹窗级动态 `import()` 是预期的后续工作。
- `wa-sqlite` 依赖 OPFS / IndexedDB，纯 `file://` 打开不可用，务必经 dev server 或构建产物访问。
- 仓库当前未初始化 git；协作前请先 `git init` 并补 `.gitignore`（node_modules、dist、.tmp、*.tsbuildinfo）。
