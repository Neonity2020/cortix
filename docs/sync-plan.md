# Cortix 同步方案（定稿实施版）

> 状态：**已定稿**（评审通过，可进入一期实施）
> 日期：2026-12-12
> 适用范围：Cortix 本地优先知识库（`apps/web` + `apps/desktop` + `packages/db`；快照格式兼容后续 `apps/android` 接入）
> 目标：解决多浏览器/多端数据不一致问题（如 Chrome 的 YouTube 笔记 2 条 vs 内置浏览器 3 条）

---

## 1. 背景与问题

Cortix 当前是本地优先架构：数据存浏览器 OPFS（wa-sqlite，数据库文件 `cortix.db`）。每个浏览器/每个访问域名都是独立存储空间，互不相通：

| 端 | 存储位置 | 当前条数示例 |
|---|---|---|
| ZCode 内置浏览器（IAB） | IAB 的 OPFS（`cortix-opfs-v1`） | YouTube 3 条 |
| 用户默认 Chrome | Chrome 的 OPFS / IndexedDB | YouTube 2 条 |

由此产生两个主要问题（外加同浏览器多标签页并发锁退化为内存/IndexedDB 的问题）：

1. **同一应用、不同浏览器看到不同数据**（用户实际踩坑：YouTube 笔记条数不一致）。
2. **换域名即丢数据**：`127.0.0.1:5173` 与 Tailscale `*.ts.net` 地址是不同的 origin，OPFS 完全隔离。

目标：不改变「本地优先、可离线」的使用方式的前提下，让笔记、类型、视图、附件在各端最终一致。

---

## 2. 现状盘点（代码依据）

| 项 | 现状与评审核实细节 | 关键位置 |
|---|---|---|
| 主数据存储 | wa-sqlite（WASM SQLite），后端优先级 OPFS → IndexedDB → Memory | `packages/db/src/sqlite-worker.ts`、`packages/db/src/client.ts` |
| 表结构 | 4 张表：`object_types`、`space_objects`、`object_relations`、`collection_views`，开启 `PRAGMA foreign_keys = ON`。**注意**：`collection_views` 当前缺少 `updated_at`；`object_relations` 为三元复合主键且完全由 `space_objects.properties_json` 派生 | `packages/db/src/schemaSql.ts`、`packages/db/src/repositories/objectRepo.ts` |
| ID 策略 | 业务新建使用 `generateId(prefix)`（ULID），**但并非全库无冲突**：内置种子对象（`obj_book_*`、`obj_page_*`、`obj_youtube_*`）及日志（`daily_YYYY-MM-DD`）使用固定 ID；`Tag`/`Page`/`Person`/`Book` 默认视图用 `generateId('view')` 生成随机 ID，而 `Daily Note`/`YouTube` 默认视图用固定 ID | `packages/core/src/utils.ts`、`packages/core/src/dailyNotes.ts`、`packages/db/src/migrations.ts` |
| 系统类型标记 | 当前仅 `Tag`（`type_tag`）和 `Daily Note`（`type_daily_note`）设置了 `isSystem: true`；`Page`/`Person`/`Book`/`YouTube` 为 `isSystem: false` | `packages/db/src/migrations.ts` |
| 级联更新与迁移写路径 | `objectRepo.deleteObject()` 清理反向引用、`typeRepo.removePropertyFromType()`/`convertPropertyType()` 批量更新 `properties_json` 时**未更新被改对象的 `updated_at`**；`migrations.ts` 直接调用 `dbClient` 绕过 Repo | `packages/db/src/repositories/objectRepo.ts`、`typeRepo.ts`、`migrations.ts` |
| 导出 / 导入 | Web 端 `exportWorkspaceSnapshot()` 导出 `version: 1` snake_case JSON；Android 端 `exportWorkspaceJson()` 导出 camelCase JSON；Web 端**无导入入口** | `packages/db/src/migrations.ts`、`apps/android/.../CortixRepository.kt`、`SettingsModal.tsx` |
| 附件 | 三级后端：自定义文件夹 → 用户目录 `~/.cortix/attachments`（经本机桥）→ OPFS/IndexedDB 兜底；文件以 `attachments/<文件名>` 引用，天然含时间戳与随机后缀 | `apps/web/src/lib/attachments.ts` |
| 桌面端 & Web dev | Electron 45（`server.ts`）与 Vite dev/preview（`vite-*.ts`）目前双写了 `/__cortix_attachments`、`/__cortix_ai`、`/__cortix_youtube` 路由；`vite.config.ts` 已配置 `server.allowedHosts: ['.ts.net']` | `apps/desktop/src/server.ts`、`apps/web/vite.config.ts` |
| 变更日志/墓碑 | **无**；删除为物理删除 | `packages/db/src/repositories/objectRepo.ts` |
| 设置 | 主题、侧栏宽度等存 localStorage（`cortix:settings`），按端独立 | `apps/web/src/stores/useSettingsStore.ts` |

**结论**：底层存储（OPFS）不用动；同步建在应用层数据之上，但必须针对固定 ID、视图去重、派生关系重建、级联时间戳和双进程共享 SQLite 做严谨收敛。

---

## 3. 定稿设计决策

| 决策项 | 定稿选择 | 关键说明 |
|---|---|---|
| 同步方式 | **本机中枢（local hub）**，Vite dev 与 Electron 复用同一共享 Node 中枢模块 | 底层采用 Node 22+/24 与 Electron 45 内置 **`node:sqlite`**（零原生 ABI 编译风险），开启 `WAL` + `busy_timeout = 5000` + `BEGIN IMMEDIATE` 事务，**中枢进程不持有内存可变状态** |
| 同步表范围 | 只同步 **3 张真相表**：`object_types`、`space_objects`、`collection_views` | `object_relations` 属于派生索引，**不进变更日志**，由各端在应用 `space_objects` 增量后于同一事务内按 `properties_json` 本地重建 |
| 删除语义 | 客户端业务表保留物理删除，统一由 **`deleted_ids` 墓碑表** 跟踪删除（**一期必须纳入**） | 不在业务表新增 `deleted_at`，避免漏改现有查询造成已删数据复活；墓碑随 `push/pull` 同步，30 天后压缩并配合 `compacted_seq` 安全阀 |
| 并发与冲突 | 基于中枢水位 **`base_seq` 判定并发**；先做**内容等价判断**，真正冲突时整行 LWW（附 `serverNow + 60s` 时钟钳制）+ 败者保留冲突副本 | 避免固定 ID 种子对象/Daily Note 产生假冲突副本；冲突副本完整保留败者 `properties` 与正文 |
| 附件通道 | 独立通道（**二期**）；`(name, size)` 轻清单增量补传 + 按需读取 | 同机 Chrome / IAB 已通过 `user-dir` 桥直连 `~/.cortix/attachments/`，重点解决历史 OPFS/IDB 附件回传，不将大 PDF 预拉入浏览器存储 |
| 导出与快照 | **统一升级为 `version: 2` 规范格式**，同时兼容导入旧 `version: 1` | 一套 schema 同时服务手动导出/导入与 `FULL_RESYNC_REQUIRED` 全量重同步 |
| 界面设置 | `cortix:settings`（主题、侧栏宽等）**不同步**，各端独立 | 允许桌面端与不同尺寸浏览器保留各自的视图舒适度 |

---

## 4. 架构与写入埋点规范

### 4.1 总体架构

```
        ┌─ Chrome (127.0.0.1:5173) ────────┐
客户端 ──┼─ ZCode 内置浏览器 (同上) ────────┼─→  共享 Node 中枢中间件 (/__cortix_sync/*)
        └─ Cortix.app (Electron, 45821) ───┘      │  (node:sqlite + WAL + busy_timeout=5000)
                                                  ├─ 中枢数据库 ~/.cortix/sync/cortix-hub.db
                                                  └─ 附件目录  ~/.cortix/attachments/
```

- **共享中枢模块**：抽出独立 Node 共享模块（供 `apps/desktop/src/server.ts` 与 `apps/web` 的 Vite 插件共同挂载 `/__cortix_sync/*`）。由于 Vite dev（端口 `5173`）与 Electron（端口 `45821`）可能同时访问同一个 `cortix-hub.db`：
  1. 初始化连接强制执行 `PRAGMA journal_mode = WAL;`、`PRAGMA synchronous = NORMAL;`、`PRAGMA busy_timeout = 5000;`、`PRAGMA foreign_keys = ON;`；
  2. 所有写事务统一使用 `BEGIN IMMEDIATE ... COMMIT`；
  3. 服务端**完全无状态**，所有水位、设备登记、配对凭证与 `compacted_seq` 均直接读写数据库或密钥文件。
- **客户端写入埋点与防回环**：
  - **本地用户写路径**（`objectRepo` / `typeRepo` / `viewRepo` 及内部级联更新）：在同一 SQLite 事务中写入业务表并更新 `sync_outbox`（或 `deleted_ids`）；
  - **补齐漏网时间戳**：修复 `objectRepo.deleteObject` 清理引用方 `properties_json`、以及 `typeRepo.removePropertyFromType` / `convertPropertyType` 批量修改对象时未更新受影响对象 `updated_at` 的问题，确保级联修改也会入队同步；
  - **同步拉取写路径（严禁写 outbox）**：`pull` 应用增量与首次对账落库使用独立的内部事务方法，不向 `sync_outbox` 追加记录，彻底杜绝“pull → outbox → push”死循环；
  - **重置操作隔离**：Settings 中区分「重置本地缓存并从中心重新同步」与「清空全部已同步工作区数据」，防止单端排查故障时误删全端数据。

---

## 5. 同步协议与数据表（定稿 DDL）

### 5.1 表结构调整与新增元数据表

客户端与中枢严格区分职责，不再共用同一 `change_log` 定义：

#### （A）客户端表结构升级与同步元数据（`packages/db`）

1. 现有 `collection_views` 升级增加 `updated_at INTEGER NOT NULL DEFAULT 0`（迁移时为存量行补齐时间戳）。
2. 新增 4 张同步元数据表：

```sql
-- 待推送出站队列：按 (table_name, record_id) 合并去重
sync_outbox (
  table_name   TEXT NOT NULL,     -- object_types | space_objects | collection_views
  record_id    TEXT NOT NULL,
  op           TEXT NOT NULL,     -- 'upsert' | 'delete'
  payload      TEXT,              -- 完整行 JSON（upsert 时）
  updated_at   INTEGER NOT NULL,
  base_seq     INTEGER NOT NULL,  -- 本记录首次被本地修改前对应的 last_synced_seq（无则为 0）
  PRIMARY KEY (table_name, record_id)
);

-- 已对齐基线记录：用于确定 base_seq 与内容比对
sync_record_meta (
  table_name   TEXT NOT NULL,
  record_id    TEXT NOT NULL,
  server_seq   INTEGER NOT NULL,
  content_hash TEXT NOT NULL,
  updated_at   INTEGER NOT NULL,
  PRIMARY KEY (table_name, record_id)
);

-- 删除墓碑：客户端与中枢统一用墓碑防已删数据复活
deleted_ids (
  table_name   TEXT NOT NULL,
  record_id    TEXT NOT NULL,
  deleted_at   INTEGER NOT NULL,
  PRIMARY KEY (table_name, record_id)
);

-- 同步状态键值
sync_state (
  key          TEXT PRIMARY KEY,  -- 'deviceId' | 'deviceName' | 'lastPulledSeq' | 'lastSyncAt' | 'syncToken'
  value        TEXT NOT NULL
);
```

#### （B）中枢表结构（`~/.cortix/sync/cortix-hub.db`）

```sql
-- 中枢权威当前态（含墓碑状态）
hub_records (
  table_name   TEXT NOT NULL,
  record_id    TEXT NOT NULL,
  op           TEXT NOT NULL,     -- 'upsert' | 'delete'
  payload      TEXT,              -- upsert 时为规范化行 JSON；delete 时为 NULL
  content_hash TEXT,              -- 规范化业务内容哈希（用于等价判断）
  updated_at   INTEGER NOT NULL,  -- 经 serverNow 钳制后的逻辑时间 ms
  deleted_at   INTEGER,
  server_seq   INTEGER NOT NULL,
  device_id    TEXT NOT NULL,
  PRIMARY KEY (table_name, record_id)
);

-- 中枢单调递增增量日志（供 pull?sinceSeq=N 使用）
change_log (
  seq          INTEGER PRIMARY KEY AUTOINCREMENT,
  table_name   TEXT NOT NULL,
  record_id    TEXT NOT NULL,
  op           TEXT NOT NULL,
  payload      TEXT,
  updated_at   INTEGER NOT NULL,
  device_id    TEXT NOT NULL
);

-- 已注册设备及各自确认水位
sync_devices (
  device_id       TEXT PRIMARY KEY,
  device_name     TEXT,
  last_pulled_seq INTEGER NOT NULL DEFAULT 0,
  last_seen_at    INTEGER NOT NULL
);

-- 中枢元数据（如 compacted_seq、hub_epoch）
hub_meta (
  key   TEXT PRIMARY KEY,         -- 'compacted_seq' | 'hub_epoch'
  value TEXT NOT NULL
);
```

### 5.2 同步接口与流程

- **接口清单**：
  - `GET  /__cortix_sync/status`：返回中枢在线状态、`latestSeq`、`compactedSeq`、`serverNow`（需带配对 token）。
  - `POST /__cortix_sync/pair`：首次配对交换一次性配对码获取 `syncToken`（详见 §8）。
  - `POST /__cortix_sync/push`：请求体 `{ deviceId, deviceName, changes[] }`；每条 change 含 `{ tableName, recordId, op, payload, updatedAt, baseSeq }`。返回 `{ latestSeq, serverNow, accepted[], conflicts[], rejected[] }`。
  - `GET  /__cortix_sync/pull?sinceSeq=N&deviceId=...`：若 `N < compacted_seq`，返回 `410` `{ code: 'FULL_RESYNC_REQUIRED', compactedSeq, latestSeq }`；否则返回 `{ latestSeq, serverNow, changes[] }` 并更新 `sync_devices.last_pulled_seq`。
  - `GET  /__cortix_sync/snapshot`：返回 `version: 2` 全量权威快照及当前 `latestSeq`，供新设备或过期设备做全量重同步。
- **标准触发流程**：
  1. `POST /__cortix_sync/push` 推送本地 `sync_outbox` 变更；
  2. `GET /__cortix_sync/pull?sinceSeq=lastPulledSeq` 拉取远端增量（若遇 `FULL_RESYNC_REQUIRED` 则拉取 `/snapshot` 覆写对齐）；
  3. 客户端在**单一 SQLite 事务**内按拓扑顺序应用增量：
     - **先 Upsert**：`object_types` → `space_objects` → `collection_views`；
     - **重建索引**：按受影响对象的 `properties_json` 重建 `object_relations`（若引用目标暂不存在则跳过待后续补齐）；
     - **后 Delete**：`collection_views` → `space_objects`（同时删 `object_relations`）→ `object_types`，并清理/记录 `deleted_ids`；
     - 清除本次已确认的 `sync_outbox`，更新 `sync_record_meta` 与 `lastPulledSeq`，通知前端 Store 刷新（若对象详情页标题/正文输入框正处于聚焦编辑状态，遵循现有 `titleFocusedRef` / `bodyFocusedRef` 保护策略）。
- **触发时机**：应用启动、窗口重新聚焦、`online` 事件、本地写操作防抖（~500ms）、Settings 手动点击「立即同步」。

### 5.3 冲突判定与合并规则（已收敛）

1. **并发判定（基于水位，而非时钟）**：
   - 中枢比较客户端提交的 `baseSeq` 与 `hub_records` 中当前记录的 `server_seq`：
   - 若 `baseSeq >= hub.server_seq`（含中枢尚无此记录），无并发冲突，直接接受写入。
   - 若 `baseSeq < hub.server_seq`，说明另一端在客户端上次对齐之后已经改过同一条记录，进入**冲突处理**。
2. **内容等价静默合并（消除种子与 Daily Note 假冲突）**：
   - 发生并发冲突时，先计算规范化业务字段（忽略 `updated_at`、键序差异）的 `content_hash`。
   - 若两端业务内容完全一致（例如两个浏览器各自初始化的 `obj_book_systems` 或同一天的空 `daily_YYYY-MM-DD`），**直接静默合并，不生成冲突副本**。
3. **时钟防偏与 LWW 胜负**：
   - 中枢接收 `updatedAt` 时做上限钳制：`effectiveUpdatedAt = Math.min(clientUpdatedAt, serverNow + 60_000)`，防止单端系统时间超前导致长期霸占胜者。
   - 内容确实不同且并发冲突时，`effectiveUpdatedAt` 更大者胜出（相等时按 `deviceId` 字典序稳定决胜）。
4. **冲突副本生成（无损保留属性与正文）**：
   - 针对 `space_objects` 冲突，败者自动另存为新 ULID 对象：
     - 标题：`冲突副本-YYYYMMDD-HHmm-<原标题>`，`is_archived = 0`，原 `type_id` 不变；
     - **保留败者的 `properties` 与 `plain_body`**（并在正文顶部附加简短冲突来源说明），避免仅保留正文而丢失属性修改。
5. **受保护内置类型策略**：
   - `is_system = 1` 的系统类型（`type_tag`、`type_daily_note`）以及内置核心类型白名单（`type_page`、`type_person`、`type_book`、`type_youtube`）设为**只增改、不通过同步删除**，中枢直接拒绝针对受保护类型的 `delete` 操作。

### 5.4 墓碑保留与压缩（二期）

- 墓碑（`deleted_ids` / `hub_records` 中的 `delete` 记录）在中枢保留 **30 天**。
- 清理任务仅清除满足 `deleted_at < now - 30d` 的记录，并在清理前将 `hub_meta.compacted_seq` 推进至被清理记录的最大 `server_seq`（对于 30 天未上线的设备直接忽略其旧水位，不再阻断压缩）。
- 当超期离线设备重新上线携带 `sinceSeq < compacted_seq` 请求 `pull` 时，中枢返回 `FULL_RESYNC_REQUIRED`，客户端自动拉取 `/snapshot` 并对比本地 `sync_outbox` 做一次全量重对齐，保证不会漏掉已清理的删除墓碑。

---

## 6. 附件同步（二期，独立通道）

- **精准定位**：通过 Vite dev / Electron 打开的浏览器端已通过 Tier 2（`user-dir`）直接读写 `~/.cortix/attachments/`。因此二期附件同步的核心目标是：
  1. 将浏览器历史遗留在 **OPFS / IndexedDB / 自定义目录** 中的本地附件补传至中枢 `~/.cortix/attachments/`；
  2. 为后续无本地文件桥的终端（如移动端）提供拉取通道。
- **轻量清单与按需加载**：
  - 附件文件名自带时间戳与随机后缀且内容不可变（`Cache-Control: immutable`）。
  - `GET /__cortix_sync/attachments/manifest` 返回 `[{ name, size, sha256 }]`（中枢仅在文件上传或首次扫描缺少缓存时计算一次 `sha256` 并记录索引，不做每次同步全盘重算）；比对以 `(name, size)` 为主、`sha256` 为辅。
  - 浏览器端**不将中枢所有大 PDF 预拉入 OPFS/IDB**，继续保持现有的按需读取 `/attachments/<filename>`。
- **孤儿附件清理**：
  - 一、二期均**不自动物理删除**附件文件。
  - 二期在 Settings 提供「扫描并清理未引用附件」手动工具，扫描前必须同时检查所有未删除对象的 `plain_body` 与 `properties_json`（覆盖封面 `image` 与 `pdf` 属性），确认无任何 `attachments/<文件名>` 引用后再由用户确认删除。

---

## 7. 一次性迁移与首次对账（消除 2 条 vs 3 条分叉）

1. **统一采用 `version: 2` 快照格式与默认视图去重**：
   - 修复 `seedInitialData()` 中 `Tag`/`Page`/`Person`/`Book` 默认视图使用随机 ID 的问题（新库与已有库升级迁移对齐确定性映射）；首次 `sinceSeq = 0` 对账时，对同类型下相同 `(name, layout)` 且无自定义筛选/排序的默认视图自动合并去重，**杜绝双倍视图**。
2. **分叉数据安全合流**：
   - **Step 1**：从存有最新数据（3 条 YouTube 笔记）的端（IAB）触发首次同步，将全量数据推入中枢；
   - **Step 2**：在 Chrome 端连接中枢执行 `sinceSeq = 0` 对账：
     - 相同的种子对象通过 `content_hash` 等价判断静默对齐，不产生冲突副本；
     - 中枢多出的笔记（第 3 条 YouTube 笔记）自动拉取到 Chrome（2 → 3 条）；
     - Chrome 若有本地独有笔记或修改，正常保留/推送至中枢；
   - **Step 3**：桌面端（Electron 内独立 OPFS）按完全相同的 `sinceSeq = 0` 路径自动对齐。
3. **手动兜底（一期补齐）**：
   - 在 Settings 实现 **`Import JSON`**，支持导入 `version: 2` 及存量 `version: 1` 备份快照，作为任何极端情况下的本地恢复兜底。

---

## 8. 安全与边界

1. **监听与反跨站（防 CSRF / DNS Rebinding）**：
   - 一、二期中枢仅监听 `127.0.0.1`（Electron 端口 `45821` 与 Vite dev 端口 `5173`）；若通过本地 Tailscale 反代（`*.ts.net`）访问，需由白名单严格校验。
   - `/__cortix_sync/*` 服务端强制校验 `Host` 与 `Origin` 白名单，并对写请求强制校验 `Content-Type: application/json` 与自定义鉴权头，阻断第三方恶意网页的简单请求与跨域探测。
2. **配对 Token 机制（解决浏览器无法读本机文件问题）**：
   - 中枢启动时生成/读取 `~/.cortix/sync/.sync-token`（权限 `0600`）并在本地控制台/桌面端 Settings 展示一次性 6 位配对码（或一键“本机授权”确认，严格限制仅当请求的 `Origin` 为本机回环地址时才允许发起配对）。
   - 浏览器配对成功后将 `syncToken` 存入自身 `localStorage`，后续请求统一携带 `Authorization: Bearer <token>`。
3. **界面配置边界**：
   - `cortix:settings`（主题、字体、侧栏宽度、语言）保持各端独立，不进同步。

---

## 9. 修订后的分期实施计划

| 阶段 | 范围与交付物 | 验收标准 | 预估 |
|---|---|---|---|
| **一期：结构化同步闭环** | 1. 抽离共享 Node 中枢模块（`node:sqlite` + WAL + `busy_timeout=5000` + `BEGIN IMMEDIATE` + 无状态设计），同时接入 Vite 插件与 Electron `server.ts`<br>2. 补齐 `collection_views.updated_at`、新增 `sync_outbox` / `sync_record_meta` / `deleted_ids` / `sync_state`<br>3. Repo 写入埋点 + 修复级联 `updated_at` + 同步专用的防回环落库通道 + `object_relations` 本地派生重建<br>4. 实现 `push` / `pull` / `snapshot`、默认视图去重、内容等价合并、`serverNow` 钳制与完整保留属性的冲突副本<br>5. 补齐 `Import JSON`（兼容 `v1`/`v2`）、`Host`/`Origin` + 配对鉴权、Settings 同步面板 | 1. Vite dev 与 Electron 同时访问同一个 `cortix-hub.db` 无 `SQLITE_BUSY` 报错<br>2. IAB（3 条）与 Chrome（2 条）首次对账后均一致为 3 条，且**不产生**冗余视图与种子假冲突副本<br>3. 一端删对象后另一端同步删除且不复活；并发改同一对象正文/属性时自动生成无损冲突副本<br>4. 全量单测（含核心对账/冲突/墓碑单测）与 `tsc`/`vite build` 通过 | 3–4 天 |
| **二期：附件补传与运维** | 1. `GET /__cortix_sync/attachments/manifest`（`(name, size)` + 缓存 `sha256`）与 `PUT/GET` 附件补传，将浏览器 OPFS/IDB 历史附件迁移至 `~/.cortix/attachments/`<br>2. 中枢 30 天墓碑压缩与 `compacted_seq` / `FULL_RESYNC_REQUIRED` 机制<br>3. Settings「扫描并手动清理孤儿附件」（同时检索 `plain_body` 与 `properties_json`）<br>4. 同浏览器多标签页 `BroadcastChannel` 实时刷新联动 | 1. 浏览器内孤立 OPFS/IDB 附件全部自动回传至 `~/.cortix/attachments/`<br>2. 超过压缩水位的模拟旧设备触发全量快照对齐且不丢本地未推送修改<br>3. 孤儿扫描不误报 `Cover`/`PDF` 属性中引用的附件 | 1–2 天 |
| **三期：扩展能力（按需）** | 1. Tailscale `*.ts.net` 远程安全配对与设备管理页（`sync_devices` 踢出/查看状态）<br>2. Android 端（`apps/android`）接入 `v2` 协议与附件同步 | 手机端与桌面端/浏览器双向同步 | 按需 |

---

## 10. 评审决议汇总

| # | 原评审待确认点 | 定稿结论 |
|---|---|---|
| 1 | `properties_json` 整行 LWW | **采纳整行 LWW**；并发前先做内容等价判断，真正冲突时冲突副本完整保留败者 `properties` 与正文 |
| 2 | `updated_at` 时钟偏差 | 并发判定改用**中枢 `base_seq`**，并引入 `serverNow + 60s` 上限钳制防时间超前 |
| 3 | OPFS 首次对账迁移 | 修正默认视图随机 ID 去重与固定 ID 种子内容等价合并后走统一 `sinceSeq=0` 对账，并补 `Import JSON` 兜底 |
| 4 | 墓碑 30 天清理 | 清理时忽略超时未上线设备，同时引入 `compacted_seq` 安全阀强制超期设备触发 `FULL_RESYNC_REQUIRED` |
| 5 | 附件与对象删除时序 | 一、二期不做自动物理删附件；二期在 Settings 提供同时检查 `plain_body` 与 `properties_json` 的手动清理工具 |
| 6 | 桌面端 server 与 Vite 中间件复用 | **抽离共享 Node 中枢模块**，`node:sqlite` + WAL + `busy_timeout=5000` + 无进程内状态 |
| 7 | 导出格式与同步快照统一 | 统一升级为 **`version: 2`** 规范格式，向后兼容导入 `version: 1` |

---

## 11. 附录：关键文件索引

| 文件 | 说明 |
|---|---|
| `packages/db/src/schemaSql.ts` | 表结构定义（需补 `collection_views.updated_at` 及客户端同步 4 表） |
| `packages/db/src/sqlite-worker.ts` | OPFS → IndexedDB → Memory 三段式后端打开与重置逻辑 |
| `packages/db/src/migrations.ts` | 种子数据、系统类型、确定性默认视图、快照导出与后续 `v1`/`v2` 导入 |
| `packages/db/src/repositories/objectRepo.ts` | 对象 CRUD、删除清理引用及同步 outbox 埋点 |
| `packages/db/src/repositories/typeRepo.ts` | 类型与属性变更、级联 `updated_at` 与 outbox 埋点 |
| `packages/db/src/repositories/viewRepo.ts` | 视图 CRUD、`updated_at` 维护与 outbox 埋点 |
| `apps/web/src/lib/attachments.ts` | 附件三级后端与 `~/.cortix/attachments` 桥接 |
| `apps/web/src/components/settings/SettingsModal.tsx` | Export / Import JSON 与「同步」设置面板 |
| `apps/desktop/src/server.ts` | Electron 本机服务，挂载共享中枢中间件 |
| `apps/web/vite.config.ts` | Vite 插件入口，挂载同一共享中枢中间件 |
| `apps/android/app/src/main/java/com/cortix/android/data/CortixRepository.kt` | 三期移动端 `v2` 快照格式对齐参考 |
