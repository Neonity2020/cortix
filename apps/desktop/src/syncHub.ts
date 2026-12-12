import { randomBytes, timingSafeEqual } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type SyncTableName = 'object_types' | 'space_objects' | 'collection_views';
export type SyncOp = 'upsert' | 'delete';

export interface SyncObjectTypeRow {
  id: string;
  space_id: string;
  name: string;
  plural_name: string;
  icon: string;
  color: string;
  description: string | null;
  properties_json: string;
  is_system: number;
  created_at: number;
  updated_at: number;
}

export interface SyncSpaceObjectRow {
  id: string;
  space_id: string;
  type_id: string;
  title: string;
  icon: string | null;
  cover_image: string | null;
  properties_json: string;
  plain_body: string;
  is_archived: number;
  created_at: number;
  updated_at: number;
}

export interface SyncCollectionViewRow {
  id: string;
  type_id: string;
  name: string;
  layout: string;
  config_json: string;
  updated_at: number;
}

export type SyncRowPayload =
  | SyncObjectTypeRow
  | SyncSpaceObjectRow
  | SyncCollectionViewRow;

export interface SyncChangeInput {
  tableName: SyncTableName;
  recordId: string;
  op: SyncOp;
  payload: SyncRowPayload | null;
  updatedAt: number;
  baseSeq: number;
}

export interface SyncLogEntry {
  seq: number;
  tableName: SyncTableName;
  recordId: string;
  op: SyncOp;
  payload: SyncRowPayload | null;
  updatedAt: number;
  deviceId: string;
}

export interface SyncPushRequest {
  deviceId: string;
  deviceName?: string;
  changes: SyncChangeInput[];
}

export interface SyncAcceptedItem {
  tableName: SyncTableName;
  recordId: string;
  serverSeq: number;
  updatedAt: number;
  contentHash: string;
  deduplicatedIntoId?: string;
}

export interface SyncConflictItem {
  tableName: SyncTableName;
  recordId: string;
  winner: 'client' | 'hub';
  serverSeq: number;
  conflictCopyId?: string;
}

export interface SyncRejectedItem {
  tableName: SyncTableName;
  recordId: string;
  reason: string;
}

export interface SyncPushResponse {
  latestSeq: number;
  serverNow: number;
  accepted: SyncAcceptedItem[];
  conflicts: SyncConflictItem[];
  rejected: SyncRejectedItem[];
}

export interface SyncPullResponse {
  fullResyncRequired?: boolean;
  compactedSeq?: number;
  latestSeq: number;
  serverNow: number;
  changes: SyncLogEntry[];
}

export interface SyncSnapshotPayload {
  version: 2;
  exportedAt: string;
  latestSeq: number;
  objectTypes: SyncObjectTypeRow[];
  objects: SyncSpaceObjectRow[];
  views: SyncCollectionViewRow[];
  deletedIds: Array<{ table_name: SyncTableName; record_id: string; deleted_at: number }>;
}

export interface SyncStatusResponse {
  available: boolean;
  latestSeq: number;
  compactedSeq: number;
  serverNow: number;
  displayDir: string;
  requiresPairing: boolean;
  paired: boolean;
}

const VALID_TABLES = new Set<SyncTableName>([
  'object_types',
  'space_objects',
  'collection_views',
]);

const PROTECTED_BUILTIN_TYPE_IDS = new Set([
  'type_tag',
  'type_daily_note',
  'type_page',
  'type_person',
  'type_book',
  'type_youtube',
]);

const CLOCK_SKEW_CLAMP_MS = 60_000;
const MAX_JSON_BYTES = 16 * 1024 * 1024;

function formatDisplayPath(fullPath: string): string {
  const home = os.homedir();
  if (fullPath === home || fullPath.startsWith(`${home}${path.sep}`)) {
    return `~${fullPath.slice(home.length)}`;
  }
  return fullPath;
}

export function resolveSyncDirectory(): {
  dir: string;
  displayDir: string;
  dbPath: string;
  tokenPath: string;
} {
  const home = os.homedir();
  const envDir = process.env.CORTIX_SYNC_DIR?.trim();
  const dir = path.resolve(envDir || path.join(home, '.cortix', 'sync'));
  return {
    dir,
    displayDir: formatDisplayPath(dir),
    dbPath: path.join(dir, 'cortix-hub.db'),
    tokenPath: path.join(dir, '.sync-token'),
  };
}

export function loadOrCreateSyncToken(tokenPath: string): string {
  fs.mkdirSync(path.dirname(tokenPath), { recursive: true });
  try {
    if (fs.existsSync(tokenPath)) {
      const existing = fs.readFileSync(tokenPath, 'utf-8').trim();
      if (existing.length >= 32) {
        return existing;
      }
    }
  } catch {
    // Regenerate below if unreadable
  }
  const token = randomBytes(32).toString('hex');
  fs.writeFileSync(tokenPath, `${token}\n`, { encoding: 'utf-8', mode: 0o600 });
  try {
    fs.chmodSync(tokenPath, 0o600);
  } catch {
    // Ignore on platforms where chmod is a no-op
  }
  return token;
}

function canonicalizeJson(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeJson(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  const entries: string[] = [];
  for (const key of keys) {
    if (obj[key] === undefined) continue;
    entries.push(`${JSON.stringify(key)}:${canonicalizeJson(obj[key])}`);
  }
  return `{${entries.join(',')}}`;
}

function safeParseJsonString(raw: string | null | undefined, fallback: unknown): unknown {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

function dualFnv1aHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + ((i + 1) & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function computeSyncContentHash(
  tableName: SyncTableName,
  payload: SyncRowPayload | null,
): string {
  if (!payload) return 'deleted';
  if (tableName === 'object_types') {
    const row = payload as SyncObjectTypeRow;
    return dualFnv1aHex(
      canonicalizeJson({
        id: row.id,
        space_id: row.space_id,
        name: row.name,
        plural_name: row.plural_name,
        icon: row.icon,
        color: row.color,
        description: row.description ?? null,
        properties: safeParseJsonString(row.properties_json, []),
        is_system: row.is_system ? 1 : 0,
      }),
    );
  }
  if (tableName === 'space_objects') {
    const row = payload as SyncSpaceObjectRow;
    return dualFnv1aHex(
      canonicalizeJson({
        id: row.id,
        space_id: row.space_id,
        type_id: row.type_id,
        title: row.title,
        icon: row.icon ?? null,
        cover_image: row.cover_image ?? null,
        properties: safeParseJsonString(row.properties_json, {}),
        plain_body: row.plain_body,
        is_archived: row.is_archived ? 1 : 0,
      }),
    );
  }
  const row = payload as SyncCollectionViewRow;
  return dualFnv1aHex(
    canonicalizeJson({
      id: row.id,
      type_id: row.type_id,
      name: row.name,
      layout: row.layout,
      config: safeParseJsonString(row.config_json, {}),
    }),
  );
}

function isDefaultEmptyView(view: Pick<SyncCollectionViewRow, 'config_json'>): boolean {
  const parsed = safeParseJsonString(view.config_json, {}) as {
    filters?: unknown[];
    sorts?: unknown[];
    columnState?: unknown[];
  };
  if (!parsed || typeof parsed !== 'object') return true;
  const hasFilters = Array.isArray(parsed.filters) && parsed.filters.length > 0;
  const hasSorts = Array.isArray(parsed.sorts) && parsed.sorts.length > 0;
  const hasColumnState = Array.isArray(parsed.columnState) && parsed.columnState.length > 0;
  return !hasFilters && !hasSorts && !hasColumnState;
}

function buildConflictCopyTitle(originalTitle: string, timestampMs: number): string {
  const d = new Date(timestampMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  const clean = originalTitle.trim() || 'Untitled';
  return `冲突副本-${stamp}-${clean}`;
}

interface HubRecordRow {
  table_name: SyncTableName;
  record_id: string;
  op: SyncOp;
  payload: string | null;
  content_hash: string | null;
  updated_at: number;
  deleted_at: number | null;
  server_seq: number;
  device_id: string;
}

interface ChangeLogRow {
  seq: number;
  table_name: SyncTableName;
  record_id: string;
  op: SyncOp;
  payload: string | null;
  updated_at: number;
  device_id: string;
}

const HUB_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS hub_records (
    table_name   TEXT NOT NULL,
    record_id    TEXT NOT NULL,
    op           TEXT NOT NULL,
    payload      TEXT,
    content_hash TEXT,
    updated_at   INTEGER NOT NULL,
    deleted_at   INTEGER,
    server_seq   INTEGER NOT NULL,
    device_id    TEXT NOT NULL,
    PRIMARY KEY (table_name, record_id)
  );

  CREATE TABLE IF NOT EXISTS change_log (
    seq          INTEGER PRIMARY KEY AUTOINCREMENT,
    table_name   TEXT NOT NULL,
    record_id    TEXT NOT NULL,
    op           TEXT NOT NULL,
    payload      TEXT,
    updated_at   INTEGER NOT NULL,
    device_id    TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_change_log_table_rec
    ON change_log(table_name, record_id, seq);

  CREATE TABLE IF NOT EXISTS sync_devices (
    device_id       TEXT PRIMARY KEY,
    device_name     TEXT,
    last_pulled_seq INTEGER NOT NULL DEFAULT 0,
    last_seen_at    INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS hub_meta (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  INSERT OR IGNORE INTO hub_meta (key, value) VALUES ('compacted_seq', '0');
`;

export class CortixSyncHub {
  readonly dbPath: string;
  readonly displayDir: string;
  private db: DatabaseSync;

  constructor(options?: { dbPath?: string; displayDir?: string }) {
    const resolved = resolveSyncDirectory();
    this.dbPath = options?.dbPath ?? resolved.dbPath;
    this.displayDir = options?.displayDir ?? resolved.displayDir;

    if (this.dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
    }

    this.db = new DatabaseSync(this.dbPath, { timeout: 5000 });
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA synchronous = NORMAL;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec(HUB_SCHEMA_SQL);
  }

  close(): void {
    this.db.close();
  }

  private runInImmediateTx<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore rollback error if tx already aborted
      }
      throw err;
    }
  }

  private getLatestSeq(): number {
    const row = this.db
      .prepare('SELECT COALESCE(MAX(seq), 0) AS latest FROM change_log')
      .get() as { latest: number } | undefined;
    return Number(row?.latest ?? 0);
  }

  private getCompactedSeq(): number {
    const row = this.db
      .prepare("SELECT value FROM hub_meta WHERE key = 'compacted_seq'")
      .get() as { value: string } | undefined;
    const parsed = Number(row?.value ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  private appendChangeAndUpsertHub(params: {
    tableName: SyncTableName;
    recordId: string;
    op: SyncOp;
    payload: SyncRowPayload | null;
    contentHash: string;
    updatedAt: number;
    deletedAt: number | null;
    deviceId: string;
  }): number {
    const payloadJson = params.payload ? JSON.stringify(params.payload) : null;
    const insertRes = this.db
      .prepare(
        `INSERT INTO change_log (table_name, record_id, op, payload, updated_at, device_id)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        params.tableName,
        params.recordId,
        params.op,
        payloadJson,
        params.updatedAt,
        params.deviceId,
      );
    const seq = Number(insertRes.lastInsertRowid);

    this.db
      .prepare(
        `INSERT INTO hub_records
          (table_name, record_id, op, payload, content_hash, updated_at, deleted_at, server_seq, device_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(table_name, record_id) DO UPDATE SET
           op = excluded.op,
           payload = excluded.payload,
           content_hash = excluded.content_hash,
           updated_at = excluded.updated_at,
           deleted_at = excluded.deleted_at,
           server_seq = excluded.server_seq,
           device_id = excluded.device_id`,
      )
      .run(
        params.tableName,
        params.recordId,
        params.op,
        payloadJson,
        params.contentHash,
        params.updatedAt,
        params.deletedAt,
        seq,
        params.deviceId,
      );

    return seq;
  }

  private createConflictCopy(
    loserRow: SyncSpaceObjectRow,
    loserDeviceId: string,
    serverNow: number,
  ): string {
    const conflictId = `obj_conflict_${randomBytes(6).toString('hex')}`;
    const conflictTitle = buildConflictCopyTitle(loserRow.title, serverNow);
    const bodyPrefix = `> [同步冲突保留] 来源设备 \`${loserDeviceId}\`（${new Date(serverNow).toISOString()}）\n\n`;
    const nextBody = loserRow.plain_body.startsWith('> [同步冲突保留]')
      ? loserRow.plain_body
      : `${bodyPrefix}${loserRow.plain_body}`;

    const copyRow: SyncSpaceObjectRow = {
      ...loserRow,
      id: conflictId,
      title: conflictTitle,
      is_archived: 0,
      plain_body: nextBody,
      created_at: serverNow,
      updated_at: serverNow,
    };

    const contentHash = computeSyncContentHash('space_objects', copyRow);
    this.appendChangeAndUpsertHub({
      tableName: 'space_objects',
      recordId: conflictId,
      op: 'upsert',
      payload: copyRow,
      contentHash,
      updatedAt: serverNow,
      deletedAt: null,
      deviceId: loserDeviceId,
    });

    return conflictId;
  }

  private findCanonicalDefaultViewId(view: SyncCollectionViewRow): string | null {
    if (!isDefaultEmptyView(view)) return null;
    const rows = this.db
      .prepare(
        `SELECT record_id, payload FROM hub_records
         WHERE table_name = 'collection_views' AND op = 'upsert'`,
      )
      .all() as unknown as Array<{ record_id: string; payload: string | null }>;

    for (const row of rows) {
      if (!row.payload || row.record_id === view.id) continue;
      const existing = safeParseJsonString(row.payload, null) as SyncCollectionViewRow | null;
      if (!existing) continue;
      if (
        existing.type_id === view.type_id &&
        existing.name === view.name &&
        existing.layout === view.layout &&
        isDefaultEmptyView(existing)
      ) {
        return row.record_id;
      }
    }
    return null;
  }

  getStatus(paired: boolean): SyncStatusResponse {
    return {
      available: true,
      latestSeq: this.getLatestSeq(),
      compactedSeq: this.getCompactedSeq(),
      serverNow: Date.now(),
      displayDir: this.displayDir,
      requiresPairing: true,
      paired,
    };
  }

  push(req: SyncPushRequest): SyncPushResponse {
    const deviceId = req.deviceId?.trim();
    if (!deviceId) {
      throw new Error('deviceId is required');
    }

    const serverNow = Date.now();
    const accepted: SyncAcceptedItem[] = [];
    const conflicts: SyncConflictItem[] = [];
    const rejected: SyncRejectedItem[] = [];

    this.runInImmediateTx(() => {
      this.db
        .prepare(
          `INSERT INTO sync_devices (device_id, device_name, last_pulled_seq, last_seen_at)
           VALUES (?, ?, 0, ?)
           ON CONFLICT(device_id) DO UPDATE SET
             device_name = COALESCE(excluded.device_name, sync_devices.device_name),
             last_seen_at = excluded.last_seen_at`,
        )
        .run(deviceId, req.deviceName ?? null, serverNow);

      for (const change of req.changes ?? []) {
        if (!VALID_TABLES.has(change.tableName) || !change.recordId) {
          rejected.push({
            tableName: change.tableName,
            recordId: change.recordId ?? '',
            reason: 'INVALID_RECORD',
          });
          continue;
        }

        if (change.op === 'upsert' && !change.payload) {
          rejected.push({
            tableName: change.tableName,
            recordId: change.recordId,
            reason: 'MISSING_PAYLOAD',
          });
          continue;
        }

        // Protect built-in & system object types from deletion
        if (change.tableName === 'object_types' && change.op === 'delete') {
          const existingType = this.db
            .prepare(
              `SELECT payload FROM hub_records WHERE table_name = 'object_types' AND record_id = ?`,
            )
            .get(change.recordId) as { payload: string | null } | undefined;
          const parsedExisting = existingType?.payload
            ? (safeParseJsonString(existingType.payload, null) as SyncObjectTypeRow | null)
            : null;
          if (
            PROTECTED_BUILTIN_TYPE_IDS.has(change.recordId) ||
            parsedExisting?.is_system === 1
          ) {
            rejected.push({
              tableName: change.tableName,
              recordId: change.recordId,
              reason: 'PROTECTED_TYPE',
            });
            continue;
          }
        }

        const effectiveUpdatedAt = Math.min(
          Number.isFinite(change.updatedAt) ? change.updatedAt : serverNow,
          serverNow + CLOCK_SKEW_CLAMP_MS,
        );
        const incomingPayload = change.op === 'upsert' ? change.payload : null;
        const incomingHash = computeSyncContentHash(change.tableName, incomingPayload);

        const existing = this.db
          .prepare(
            `SELECT * FROM hub_records WHERE table_name = ? AND record_id = ?`,
          )
          .get(change.tableName, change.recordId) as HubRecordRow | undefined;

        // Deduplicate random-ID default empty views across devices on first push
        if (
          !existing &&
          change.tableName === 'collection_views' &&
          change.op === 'upsert' &&
          incomingPayload
        ) {
          const canonicalViewId = this.findCanonicalDefaultViewId(
            incomingPayload as SyncCollectionViewRow,
          );
          if (canonicalViewId) {
            const seq = this.appendChangeAndUpsertHub({
              tableName: 'collection_views',
              recordId: change.recordId,
              op: 'delete',
              payload: null,
              contentHash: 'deleted',
              updatedAt: serverNow,
              deletedAt: serverNow,
              deviceId,
            });
            accepted.push({
              tableName: change.tableName,
              recordId: change.recordId,
              serverSeq: seq,
              updatedAt: serverNow,
              contentHash: 'deleted',
              deduplicatedIntoId: canonicalViewId,
            });
            continue;
          }
        }

        // Non-concurrent write
        if (!existing || change.baseSeq >= existing.server_seq) {
          if (
            existing &&
            existing.op === change.op &&
            existing.content_hash === incomingHash
          ) {
            accepted.push({
              tableName: change.tableName,
              recordId: change.recordId,
              serverSeq: existing.server_seq,
              updatedAt: existing.updated_at,
              contentHash: existing.content_hash ?? incomingHash,
            });
            continue;
          }

          const seq = this.appendChangeAndUpsertHub({
            tableName: change.tableName,
            recordId: change.recordId,
            op: change.op,
            payload: incomingPayload,
            contentHash: incomingHash,
            updatedAt: effectiveUpdatedAt,
            deletedAt: change.op === 'delete' ? serverNow : null,
            deviceId,
          });
          accepted.push({
            tableName: change.tableName,
            recordId: change.recordId,
            serverSeq: seq,
            updatedAt: effectiveUpdatedAt,
            contentHash: incomingHash,
          });
          continue;
        }

        // Concurrent write: content-equivalence silent merge
        if (existing.op === change.op && existing.content_hash === incomingHash) {
          accepted.push({
            tableName: change.tableName,
            recordId: change.recordId,
            serverSeq: existing.server_seq,
            updatedAt: existing.updated_at,
            contentHash: existing.content_hash ?? incomingHash,
          });
          continue;
        }

        // True conflict: LWW using clamped updated_at, tie-broken by deviceId
        const clientWins =
          effectiveUpdatedAt > existing.updated_at ||
          (effectiveUpdatedAt === existing.updated_at && deviceId > existing.device_id);

        if (clientWins) {
          let conflictCopyId: string | undefined;
          if (
            change.tableName === 'space_objects' &&
            existing.op === 'upsert' &&
            existing.payload
          ) {
            const loser = safeParseJsonString(
              existing.payload,
              null,
            ) as SyncSpaceObjectRow | null;
            if (loser) {
              conflictCopyId = this.createConflictCopy(loser, existing.device_id, serverNow);
            }
          }

          const seq = this.appendChangeAndUpsertHub({
            tableName: change.tableName,
            recordId: change.recordId,
            op: change.op,
            payload: incomingPayload,
            contentHash: incomingHash,
            updatedAt: effectiveUpdatedAt,
            deletedAt: change.op === 'delete' ? serverNow : null,
            deviceId,
          });
          accepted.push({
            tableName: change.tableName,
            recordId: change.recordId,
            serverSeq: seq,
            updatedAt: effectiveUpdatedAt,
            contentHash: incomingHash,
          });
          conflicts.push({
            tableName: change.tableName,
            recordId: change.recordId,
            winner: 'client',
            serverSeq: seq,
            ...(conflictCopyId ? { conflictCopyId } : {}),
          });
        } else {
          let conflictCopyId: string | undefined;
          if (
            change.tableName === 'space_objects' &&
            change.op === 'upsert' &&
            incomingPayload
          ) {
            conflictCopyId = this.createConflictCopy(
              incomingPayload as SyncSpaceObjectRow,
              deviceId,
              serverNow,
            );
          }

          conflicts.push({
            tableName: change.tableName,
            recordId: change.recordId,
            winner: 'hub',
            serverSeq: existing.server_seq,
            ...(conflictCopyId ? { conflictCopyId } : {}),
          });
        }
      }
    });

    return {
      latestSeq: this.getLatestSeq(),
      serverNow,
      accepted,
      conflicts,
      rejected,
    };
  }

  pull(sinceSeq: number, deviceId?: string, deviceName?: string): SyncPullResponse {
    const serverNow = Date.now();
    const latestSeq = this.getLatestSeq();
    const compactedSeq = this.getCompactedSeq();

    if (sinceSeq > 0 && sinceSeq < compactedSeq) {
      return {
        fullResyncRequired: true,
        compactedSeq,
        latestSeq,
        serverNow,
        changes: [],
      };
    }

    const rows = this.db
      .prepare(
        `SELECT seq, table_name, record_id, op, payload, updated_at, device_id
         FROM change_log
         WHERE seq > ?
         ORDER BY seq ASC`,
      )
      .all(sinceSeq) as unknown as ChangeLogRow[];

    const latestByKey = new Map<string, SyncLogEntry>();
    for (const row of rows) {
      const key = `${row.table_name}:${row.record_id}`;
      if (latestByKey.has(key)) {
        latestByKey.delete(key);
      }
      latestByKey.set(key, {
        seq: Number(row.seq),
        tableName: row.table_name,
        recordId: row.record_id,
        op: row.op,
        payload: row.payload
          ? (safeParseJsonString(row.payload, null) as SyncRowPayload | null)
          : null,
        updatedAt: Number(row.updated_at),
        deviceId: row.device_id,
      });
    }

    if (deviceId?.trim()) {
      this.runInImmediateTx(() => {
        this.db
          .prepare(
            `INSERT INTO sync_devices (device_id, device_name, last_pulled_seq, last_seen_at)
             VALUES (?, ?, ?, ?)
             ON CONFLICT(device_id) DO UPDATE SET
               device_name = COALESCE(excluded.device_name, sync_devices.device_name),
               last_pulled_seq = excluded.last_pulled_seq,
               last_seen_at = excluded.last_seen_at`,
          )
          .run(deviceId.trim(), deviceName ?? null, latestSeq, serverNow);
      });
    }

    return {
      latestSeq,
      serverNow,
      changes: Array.from(latestByKey.values()),
    };
  }

  getSnapshot(): SyncSnapshotPayload {
    const latestSeq = this.getLatestSeq();
    const rows = this.db
      .prepare(`SELECT * FROM hub_records ORDER BY server_seq ASC`)
      .all() as unknown as HubRecordRow[];

    const objectTypes: SyncObjectTypeRow[] = [];
    const objects: SyncSpaceObjectRow[] = [];
    const views: SyncCollectionViewRow[] = [];
    const deletedIds: Array<{ table_name: SyncTableName; record_id: string; deleted_at: number }> =
      [];

    for (const row of rows) {
      if (row.op === 'delete') {
        deletedIds.push({
          table_name: row.table_name,
          record_id: row.record_id,
          deleted_at: Number(row.deleted_at ?? row.updated_at),
        });
        continue;
      }
      if (!row.payload) continue;
      const parsed = safeParseJsonString(row.payload, null);
      if (!parsed) continue;
      if (row.table_name === 'object_types') {
        objectTypes.push(parsed as SyncObjectTypeRow);
      } else if (row.table_name === 'space_objects') {
        objects.push(parsed as SyncSpaceObjectRow);
      } else if (row.table_name === 'collection_views') {
        views.push(parsed as SyncCollectionViewRow);
      }
    }

    return {
      version: 2,
      exportedAt: new Date().toISOString(),
      latestSeq,
      objectTypes,
      objects,
      views,
      deletedIds,
    };
  }

  /**
   * Compacts tombstones older than `cutoffMs` and advances `compacted_seq` so
   * stale offline devices receive `FULL_RESYNC_REQUIRED` instead of resurrecting deletes.
   */
  compactTombstones(cutoffMs: number): { compactedSeq: number; removedCount: number } {
    return this.runInImmediateTx(() => {
      const stale = this.db
        .prepare(
          `SELECT table_name, record_id, server_seq
           FROM hub_records
           WHERE op = 'delete' AND COALESCE(deleted_at, updated_at) < ?`,
        )
        .all(cutoffMs) as unknown as Array<{
          table_name: SyncTableName;
          record_id: string;
          server_seq: number;
        }>;

      if (stale.length === 0) {
        return { compactedSeq: this.getCompactedSeq(), removedCount: 0 };
      }

      let maxSeq = this.getCompactedSeq();
      for (const item of stale) {
        if (item.server_seq > maxSeq) maxSeq = item.server_seq;
        this.db
          .prepare(`DELETE FROM hub_records WHERE table_name = ? AND record_id = ?`)
          .run(item.table_name, item.record_id);
        this.db
          .prepare(`DELETE FROM change_log WHERE table_name = ? AND record_id = ? AND seq <= ?`)
          .run(item.table_name, item.record_id, item.server_seq);
      }

      this.db
        .prepare(
          `INSERT INTO hub_meta (key, value) VALUES ('compacted_seq', ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        )
        .run(String(maxSeq));

      return { compactedSeq: maxSeq, removedCount: stale.length };
    });
  }
}

// ---------------------------------------------------------------------------
// Shared HTTP / Connect Middleware Handler (Vite dev/preview & Electron server)
// ---------------------------------------------------------------------------

export interface SyncReadableReqLike {
  url?: string;
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  on(event: 'data', cb: (chunk: Uint8Array) => void): void;
  on(event: 'end', cb: () => void): void;
  on(event: 'error', cb: (err: Error) => void): void;
}

export interface SyncWritableResLike {
  statusCode: number;
  writableEnded?: boolean;
  setHeader(name: string, value: string | number): void;
  end(chunk?: string | Uint8Array): void;
}

function readHeader(
  headers: Record<string, string | string[] | undefined>,
  key: string,
): string {
  const val = headers[key];
  return (Array.isArray(val) ? val[0] : val ?? '').trim();
}

function extractHostname(hostOrAuthority: string): string {
  const raw = hostOrAuthority.trim().toLowerCase();
  if (!raw) return '';
  if (raw.startsWith('[')) {
    const end = raw.indexOf(']');
    return end > 0 ? raw.slice(1, end) : raw;
  }
  const colonIdx = raw.indexOf(':');
  return colonIdx >= 0 ? raw.slice(0, colonIdx) : raw;
}

function isLoopbackHostname(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
}

function isAllowedHostname(hostname: string): boolean {
  return isLoopbackHostname(hostname) || hostname.endsWith('.ts.net');
}

function safeTokenEquals(a: string, b: string): boolean {
  if (!a || !b) return false;
  const enc = new TextEncoder();
  const bufA = enc.encode(a);
  const bufB = enc.encode(b);
  if (bufA.byteLength !== bufB.byteLength) return false;
  return timingSafeEqual(bufA, bufB);
}

function readJsonBody<T>(req: SyncReadableReqLike): Promise<T> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let total = 0;
    let settled = false;

    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.byteLength;
      if (total > MAX_JSON_BYTES) {
        settled = true;
        reject(new Error('PAYLOAD_TOO_LARGE'));
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const merged = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
      }
      const text = new TextDecoder().decode(merged);
      try {
        resolve((text ? JSON.parse(text) : {}) as T);
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function sendSyncJson(res: SyncWritableResLike, statusCode: number, body: unknown): void {
  if (res.writableEnded) return;
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export interface SyncHubHandler {
  middleware(req: SyncReadableReqLike, res: SyncWritableResLike, next: () => void): Promise<void>;
  close(): void;
}

export function createSyncHubHandler(options?: {
  dbPath?: string;
  tokenPath?: string;
  displayDir?: string;
}): SyncHubHandler {
  const resolved = resolveSyncDirectory();
  const tokenPath = options?.tokenPath ?? resolved.tokenPath;
  const hub = new CortixSyncHub({
    dbPath: options?.dbPath ?? resolved.dbPath,
    displayDir: options?.displayDir ?? resolved.displayDir,
  });
  const syncToken = loadOrCreateSyncToken(tokenPath);

  const middleware = async (
    req: SyncReadableReqLike,
    res: SyncWritableResLike,
    next: () => void,
  ): Promise<void> => {
    const rawUrl = req.url ?? '/';
    const pathname = rawUrl.split('?')[0] ?? '/';
    if (!pathname.startsWith('/__cortix_sync/')) {
      next();
      return;
    }

    const method = (req.method ?? 'GET').toUpperCase();
    const hostHeader = readHeader(req.headers, 'host');
    const hostname = extractHostname(hostHeader);
    if (!hostname || !isAllowedHostname(hostname)) {
      sendSyncJson(res, 403, { error: 'Forbidden host' });
      return;
    }

    const originHeader = readHeader(req.headers, 'origin');
    let originHostname = '';
    if (originHeader) {
      try {
        originHostname = new URL(originHeader).hostname.toLowerCase();
      } catch {
        sendSyncJson(res, 403, { error: 'Invalid origin' });
        return;
      }
      if (!isAllowedHostname(originHostname)) {
        sendSyncJson(res, 403, { error: 'Forbidden origin' });
        return;
      }
    }

    if (method === 'POST') {
      const contentType = readHeader(req.headers, 'content-type')
        .split(';')[0]
        ?.trim()
        .toLowerCase();
      if (contentType !== 'application/json') {
        sendSyncJson(res, 415, { error: 'Expected application/json' });
        return;
      }
    }

    const authHeader = readHeader(req.headers, 'authorization');
    const bearer = authHeader.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : '';
    const isAuthorized = safeTokenEquals(bearer, syncToken);

    try {
      if (pathname === '/__cortix_sync/status' && method === 'GET') {
        sendSyncJson(res, 200, hub.getStatus(isAuthorized));
        return;
      }

      if (pathname === '/__cortix_sync/pair' && method === 'POST') {
        const body = await readJsonBody<{ token?: string }>(req);
        const isLoopbackRequest =
          isLoopbackHostname(hostname) &&
          (!originHostname || isLoopbackHostname(originHostname));
        const hasSyncClientHeader = readHeader(req.headers, 'x-cortix-sync-client') === '1';

        if (isLoopbackRequest && hasSyncClientHeader) {
          sendSyncJson(res, 200, { token: syncToken, paired: true });
          return;
        }

        if (typeof body.token === 'string' && safeTokenEquals(body.token.trim(), syncToken)) {
          sendSyncJson(res, 200, { token: syncToken, paired: true });
          return;
        }

        sendSyncJson(res, 401, { error: 'Invalid pairing token' });
        return;
      }

      if (!isAuthorized) {
        sendSyncJson(res, 401, { error: 'Sync pairing required' });
        return;
      }

      if (pathname === '/__cortix_sync/push' && method === 'POST') {
        const body = await readJsonBody<SyncPushRequest>(req);
        const result = hub.push(body);
        sendSyncJson(res, 200, result);
        return;
      }

      if (pathname === '/__cortix_sync/pull' && method === 'GET') {
        const parsed = new URL(rawUrl, 'http://127.0.0.1');
        const sinceRaw = Number(parsed.searchParams.get('sinceSeq') ?? '0');
        const sinceSeq = Number.isFinite(sinceRaw) && sinceRaw >= 0 ? Math.floor(sinceRaw) : 0;
        const deviceId = parsed.searchParams.get('deviceId') ?? undefined;
        const deviceName = parsed.searchParams.get('deviceName') ?? undefined;
        const result = hub.pull(sinceSeq, deviceId, deviceName);
        if (result.fullResyncRequired) {
          sendSyncJson(res, 410, {
            code: 'FULL_RESYNC_REQUIRED',
            compactedSeq: result.compactedSeq,
            latestSeq: result.latestSeq,
            serverNow: result.serverNow,
          });
          return;
        }
        sendSyncJson(res, 200, result);
        return;
      }

      if (pathname === '/__cortix_sync/snapshot' && method === 'GET') {
        sendSyncJson(res, 200, hub.getSnapshot());
        return;
      }

      sendSyncJson(res, 404, { error: 'Unknown sync endpoint' });
    } catch (err) {
      if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
        sendSyncJson(res, 413, { error: 'Payload too large' });
        return;
      }
      if (err instanceof Error && err.message === 'INVALID_JSON') {
        sendSyncJson(res, 400, { error: 'Invalid JSON body' });
        return;
      }
      sendSyncJson(res, 500, {
        error: err instanceof Error ? err.message : 'Sync hub internal error',
      });
    }
  };

  return {
    middleware,
    close() {
      hub.close();
    },
  };
}
