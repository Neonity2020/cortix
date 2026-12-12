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

export interface SyncDeletedIdRow {
  table_name: SyncTableName;
  record_id: string;
  deleted_at: number;
}

export interface SyncSnapshotPayload {
  version: 2;
  exportedAt: string;
  latestSeq: number;
  objectTypes: SyncObjectTypeRow[];
  objects: SyncSpaceObjectRow[];
  views: SyncCollectionViewRow[];
  deletedIds?: SyncDeletedIdRow[];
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

export const PROTECTED_BUILTIN_TYPE_IDS = new Set([
  'type_tag',
  'type_daily_note',
  'type_page',
  'type_person',
  'type_book',
  'type_youtube',
]);

/**
 * Deterministically serializes JSON values with sorted object keys so
 * structurally identical JSON payloads yield identical strings.
 */
export function canonicalizeJson(value: unknown): string {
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

/**
 * Computes a deterministic synchronous hash over business fields of a sync row,
 * ignoring `created_at`/`updated_at` and normalizing JSON key order.
 */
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

/**
 * Returns true when a collection view has default empty filters, sorts, and no custom columnState.
 */
export function isDefaultEmptyView(view: Pick<SyncCollectionViewRow, 'config_json'>): boolean {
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

/**
 * Formats a conflict copy title (`冲突副本-YYYYMMDD-HHmm-<原标题>`).
 */
export function buildConflictCopyTitle(originalTitle: string, timestampMs: number): string {
  const d = new Date(timestampMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  const clean = originalTitle.trim() || 'Untitled';
  return `冲突副本-${stamp}-${clean}`;
}
