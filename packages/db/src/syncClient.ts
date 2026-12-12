import { dbClient, type SqlStatement } from './client';
import {
  computeSyncContentHash,
  generateId,
  type ObjectTypeSchema,
  type PropertySchema,
  type PropertyValue,
  type SyncAcceptedItem,
  type SyncChangeInput,
  type SyncCollectionViewRow,
  type SyncConflictItem,
  type SyncDeletedIdRow,
  type SyncLogEntry,
  type SyncObjectTypeRow,
  type SyncRowPayload,
  type SyncSnapshotPayload,
  type SyncSpaceObjectRow,
  type SyncTableName,
} from '@cortix/core';

const mutationListeners = new Set<() => void>();

export function subscribeLocalMutations(listener: () => void): () => void {
  mutationListeners.add(listener);
  return () => {
    mutationListeners.delete(listener);
  };
}

export function notifyLocalMutation(): void {
  for (const listener of mutationListeners) {
    listener();
  }
}

export function buildOutboxUpsertStmt(
  tableName: SyncTableName,
  recordId: string,
  payload: SyncRowPayload,
  updatedAt: number,
): SqlStatement[] {
  return [
    {
      sql: `INSERT INTO sync_outbox (table_name, record_id, op, payload, updated_at, base_seq)
            VALUES (
              ?, ?, 'upsert', ?, ?,
              COALESCE((SELECT server_seq FROM sync_record_meta WHERE table_name = ? AND record_id = ?), 0)
            )
            ON CONFLICT(table_name, record_id) DO UPDATE SET
              op = excluded.op,
              payload = excluded.payload,
              updated_at = excluded.updated_at`,
      params: [
        tableName,
        recordId,
        JSON.stringify(payload),
        updatedAt,
        tableName,
        recordId,
      ],
    },
    {
      sql: 'DELETE FROM deleted_ids WHERE table_name = ? AND record_id = ?',
      params: [tableName, recordId],
    },
  ];
}

export function buildOutboxDeleteStmt(
  tableName: SyncTableName,
  recordId: string,
  deletedAt: number,
): SqlStatement[] {
  return [
    {
      sql: `INSERT INTO sync_outbox (table_name, record_id, op, payload, updated_at, base_seq)
            VALUES (
              ?, ?, 'delete', NULL, ?,
              COALESCE((SELECT server_seq FROM sync_record_meta WHERE table_name = ? AND record_id = ?), 0)
            )
            ON CONFLICT(table_name, record_id) DO UPDATE SET
              op = excluded.op,
              payload = NULL,
              updated_at = excluded.updated_at`,
      params: [tableName, recordId, deletedAt, tableName, recordId],
    },
    {
      sql: `INSERT INTO deleted_ids (table_name, record_id, deleted_at)
            VALUES (?, ?, ?)
            ON CONFLICT(table_name, record_id) DO UPDATE SET deleted_at = excluded.deleted_at`,
      params: [tableName, recordId, deletedAt],
    },
  ];
}

export async function getSyncStateValue(key: string): Promise<string | null> {
  const rows = await dbClient.query<{ value: string }>(
    'SELECT value FROM sync_state WHERE key = ?',
    [key],
  );
  return rows[0]?.value ?? null;
}

export async function setSyncStateValue(key: string, value: string): Promise<void> {
  await dbClient.exec(
    `INSERT INTO sync_state (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [key, value],
  );
}

export async function getOrCreateDeviceId(): Promise<string> {
  const existing = await getSyncStateValue('deviceId');
  if (existing) return existing;
  const generated = generateId('dev');
  await setSyncStateValue('deviceId', generated);
  return generated;
}

export async function getLastPulledSeq(): Promise<number> {
  const raw = await getSyncStateValue('lastPulledSeq');
  const parsed = Number(raw ?? 0);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

export async function getPendingOutboxCount(): Promise<number> {
  const rows = await dbClient.query<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM sync_outbox');
  return Number(rows[0]?.cnt ?? 0);
}

interface OutboxRow {
  table_name: SyncTableName;
  record_id: string;
  op: 'upsert' | 'delete';
  payload: string | null;
  updated_at: number;
  base_seq: number;
}

export async function listPendingOutbox(): Promise<SyncChangeInput[]> {
  const rows = await dbClient.query<OutboxRow>(
    `SELECT table_name, record_id, op, payload, updated_at, base_seq
     FROM sync_outbox
     ORDER BY CASE table_name
       WHEN 'object_types' THEN 0
       WHEN 'space_objects' THEN 1
       ELSE 2
     END ASC, updated_at ASC`,
  );

  return rows.map((row) => ({
    tableName: row.table_name,
    recordId: row.record_id,
    op: row.op,
    payload: row.payload ? (JSON.parse(row.payload) as SyncRowPayload) : null,
    updatedAt: Number(row.updated_at),
    baseSeq: Number(row.base_seq),
  }));
}

/**
 * Ensures every existing local record is queued in `sync_outbox` before an
 * initial `sinceSeq = 0` reconciliation (without overwriting newer outbox edits).
 */
export async function enqueueAllLocalRecordsForInitialSync(): Promise<void> {
  const [types, objects, views, tombstones] = await Promise.all([
    dbClient.query<SyncObjectTypeRow>('SELECT * FROM object_types'),
    dbClient.query<SyncSpaceObjectRow>('SELECT * FROM space_objects'),
    dbClient.query<SyncCollectionViewRow>('SELECT * FROM collection_views'),
    dbClient.query<SyncDeletedIdRow>('SELECT * FROM deleted_ids'),
  ]);

  const statements: SqlStatement[] = [];

  for (const t of types) {
    statements.push({
      sql: `INSERT OR IGNORE INTO sync_outbox (table_name, record_id, op, payload, updated_at, base_seq)
            VALUES (
              'object_types', ?, 'upsert', ?, ?,
              COALESCE((SELECT server_seq FROM sync_record_meta WHERE table_name = 'object_types' AND record_id = ?), 0)
            )`,
      params: [t.id, JSON.stringify(t), Number(t.updated_at), t.id],
    });
  }

  for (const o of objects) {
    statements.push({
      sql: `INSERT OR IGNORE INTO sync_outbox (table_name, record_id, op, payload, updated_at, base_seq)
            VALUES (
              'space_objects', ?, 'upsert', ?, ?,
              COALESCE((SELECT server_seq FROM sync_record_meta WHERE table_name = 'space_objects' AND record_id = ?), 0)
            )`,
      params: [o.id, JSON.stringify(o), Number(o.updated_at), o.id],
    });
  }

  for (const v of views) {
    statements.push({
      sql: `INSERT OR IGNORE INTO sync_outbox (table_name, record_id, op, payload, updated_at, base_seq)
            VALUES (
              'collection_views', ?, 'upsert', ?, ?,
              COALESCE((SELECT server_seq FROM sync_record_meta WHERE table_name = 'collection_views' AND record_id = ?), 0)
            )`,
      params: [v.id, JSON.stringify(v), Number(v.updated_at || 0), v.id],
    });
  }

  for (const d of tombstones) {
    statements.push({
      sql: `INSERT OR IGNORE INTO sync_outbox (table_name, record_id, op, payload, updated_at, base_seq)
            VALUES (
              ?, ?, 'delete', NULL, ?,
              COALESCE((SELECT server_seq FROM sync_record_meta WHERE table_name = ? AND record_id = ?), 0)
            )`,
      params: [d.table_name, d.record_id, Number(d.deleted_at), d.table_name, d.record_id],
    });
  }

  if (statements.length > 0) {
    await dbClient.transaction(statements);
  }
}

export async function markPushResult(
  accepted: SyncAcceptedItem[],
  conflicts: SyncConflictItem[],
  pushedUpdatedAtByKey: Map<string, number>,
): Promise<void> {
  const statements: SqlStatement[] = [];

  for (const item of accepted) {
    const key = `${item.tableName}:${item.recordId}`;
    const pushedTs = pushedUpdatedAtByKey.get(key) ?? item.updatedAt;
    statements.push({
      sql: 'DELETE FROM sync_outbox WHERE table_name = ? AND record_id = ? AND updated_at <= ?',
      params: [item.tableName, item.recordId, pushedTs],
    });
    statements.push({
      sql: `INSERT INTO sync_record_meta (table_name, record_id, server_seq, content_hash, updated_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(table_name, record_id) DO UPDATE SET
              server_seq = excluded.server_seq,
              content_hash = excluded.content_hash,
              updated_at = excluded.updated_at`,
      params: [
        item.tableName,
        item.recordId,
        item.serverSeq,
        item.contentHash,
        item.updatedAt,
      ],
    });

    if (item.deduplicatedIntoId && item.tableName === 'collection_views') {
      statements.push({
        sql: 'DELETE FROM collection_views WHERE id = ?',
        params: [item.recordId],
      });
    }
  }

  for (const conflict of conflicts) {
    if (conflict.winner === 'hub') {
      const key = `${conflict.tableName}:${conflict.recordId}`;
      const pushedTs = pushedUpdatedAtByKey.get(key) ?? Number.MAX_SAFE_INTEGER;
      statements.push({
        sql: 'DELETE FROM sync_outbox WHERE table_name = ? AND record_id = ? AND updated_at <= ?',
        params: [conflict.tableName, conflict.recordId, pushedTs],
      });
    }
  }

  if (statements.length > 0) {
    await dbClient.transaction(statements);
  }
}

function buildRelationRebuildStatements(
  objectRows: SyncSpaceObjectRow[],
  typesById: Map<string, ObjectTypeSchema>,
): SqlStatement[] {
  const statements: SqlStatement[] = [];
  for (const obj of objectRows) {
    statements.push({
      sql: 'DELETE FROM object_relations WHERE source_object_id = ?',
      params: [obj.id],
    });
    const schema = typesById.get(obj.type_id);
    if (!schema) continue;
    let props: Record<string, PropertyValue> = {};
    try {
      props = JSON.parse(obj.properties_json) as Record<string, PropertyValue>;
    } catch {
      props = {};
    }
    for (const prop of schema.properties) {
      if (prop.type !== 'relation') continue;
      const raw = props[prop.id];
      if (!Array.isArray(raw)) continue;
      const uniqueTargets = Array.from(new Set(raw.filter(Boolean)));
      for (const targetId of uniqueTargets) {
        statements.push({
          sql: `INSERT OR IGNORE INTO object_relations (source_object_id, property_id, target_object_id)
                SELECT ?, ?, ?
                WHERE EXISTS (SELECT 1 FROM space_objects WHERE id = ?)`,
          params: [obj.id, prop.id, targetId, targetId],
        });
      }
    }
  }
  return statements;
}

function upsertObjectTypeStmt(row: SyncObjectTypeRow): SqlStatement {
  return {
    sql: `INSERT INTO object_types
            (id, space_id, name, plural_name, icon, color, description, properties_json, is_system, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            space_id = excluded.space_id,
            name = excluded.name,
            plural_name = excluded.plural_name,
            icon = excluded.icon,
            color = excluded.color,
            description = excluded.description,
            properties_json = excluded.properties_json,
            is_system = excluded.is_system,
            updated_at = excluded.updated_at`,
    params: [
      row.id,
      row.space_id,
      row.name,
      row.plural_name,
      row.icon,
      row.color,
      row.description ?? null,
      row.properties_json,
      row.is_system ? 1 : 0,
      Number(row.created_at),
      Number(row.updated_at),
    ],
  };
}

function upsertSpaceObjectStmt(row: SyncSpaceObjectRow): SqlStatement {
  return {
    sql: `INSERT INTO space_objects
            (id, space_id, type_id, title, icon, cover_image, properties_json, plain_body, is_archived, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            space_id = excluded.space_id,
            type_id = excluded.type_id,
            title = excluded.title,
            icon = excluded.icon,
            cover_image = excluded.cover_image,
            properties_json = excluded.properties_json,
            plain_body = excluded.plain_body,
            is_archived = excluded.is_archived,
            updated_at = excluded.updated_at`,
    params: [
      row.id,
      row.space_id,
      row.type_id,
      row.title,
      row.icon ?? null,
      row.cover_image ?? null,
      row.properties_json,
      row.plain_body,
      row.is_archived ? 1 : 0,
      Number(row.created_at),
      Number(row.updated_at),
    ],
  };
}

function upsertCollectionViewStmt(row: SyncCollectionViewRow): SqlStatement {
  return {
    sql: `INSERT INTO collection_views
            (id, type_id, name, layout, config_json, updated_at)
          VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            type_id = excluded.type_id,
            name = excluded.name,
            layout = excluded.layout,
            config_json = excluded.config_json,
            updated_at = excluded.updated_at`,
    params: [
      row.id,
      row.type_id,
      row.name,
      row.layout,
      row.config_json,
      Number(row.updated_at ?? 0),
    ],
  };
}

/**
 * Applies pulled incremental changes inside a single transaction WITHOUT writing
 * to `sync_outbox` (prevents pull -> outbox -> push echo loops).
 */
export async function applyRemoteChanges(
  changes: SyncLogEntry[],
  latestSeq: number,
): Promise<{ appliedCount: number }> {
  const [outboxRows, existingTypeRows] = await Promise.all([
    dbClient.query<{ table_name: SyncTableName; record_id: string }>(
      'SELECT table_name, record_id FROM sync_outbox',
    ),
    dbClient.query<SyncObjectTypeRow>('SELECT * FROM object_types'),
  ]);

  const pendingOutboxKeys = new Set(
    outboxRows.map((r) => `${r.table_name}:${r.record_id}`),
  );

  const typesById = new Map<string, ObjectTypeSchema>();
  for (const t of existingTypeRows) {
    let props: PropertySchema[] = [];
    try {
      props = JSON.parse(t.properties_json) as PropertySchema[];
    } catch {
      props = [];
    }
    typesById.set(t.id, {
      id: t.id,
      spaceId: t.space_id,
      name: t.name,
      pluralName: t.plural_name,
      icon: t.icon,
      color: t.color,
      description: t.description ?? undefined,
      properties: props,
      isSystem: t.is_system === 1,
      createdAt: Number(t.created_at),
      updatedAt: Number(t.updated_at),
    });
  }

  const typeUpserts: SyncLogEntry[] = [];
  const objectUpserts: SyncLogEntry[] = [];
  const viewUpserts: SyncLogEntry[] = [];
  const viewDeletes: SyncLogEntry[] = [];
  const objectDeletes: SyncLogEntry[] = [];
  const typeDeletes: SyncLogEntry[] = [];

  for (const entry of changes) {
    const key = `${entry.tableName}:${entry.recordId}`;
    if (pendingOutboxKeys.has(key)) continue;

    if (entry.op === 'upsert' && entry.payload) {
      if (entry.tableName === 'object_types') {
        const row = entry.payload as SyncObjectTypeRow;
        let props: PropertySchema[] = [];
        try {
          props = JSON.parse(row.properties_json) as PropertySchema[];
        } catch {
          props = [];
        }
        typesById.set(row.id, {
          id: row.id,
          spaceId: row.space_id,
          name: row.name,
          pluralName: row.plural_name,
          icon: row.icon,
          color: row.color,
          description: row.description ?? undefined,
          properties: props,
          isSystem: row.is_system === 1,
          createdAt: Number(row.created_at),
          updatedAt: Number(row.updated_at),
        });
        typeUpserts.push(entry);
      } else if (entry.tableName === 'space_objects') {
        objectUpserts.push(entry);
      } else if (entry.tableName === 'collection_views') {
        viewUpserts.push(entry);
      }
    } else if (entry.op === 'delete') {
      if (entry.tableName === 'collection_views') viewDeletes.push(entry);
      else if (entry.tableName === 'space_objects') objectDeletes.push(entry);
      else if (entry.tableName === 'object_types') typeDeletes.push(entry);
    }
  }

  const statements: SqlStatement[] = [];
  let appliedCount = 0;

  // 1. Upserts in topological order: object_types -> space_objects -> collection_views
  for (const entry of typeUpserts) {
    const row = entry.payload as SyncObjectTypeRow;
    statements.push(upsertObjectTypeStmt(row));
    statements.push({
      sql: "DELETE FROM deleted_ids WHERE table_name = 'object_types' AND record_id = ?",
      params: [row.id],
    });
    statements.push({
      sql: `INSERT INTO sync_record_meta (table_name, record_id, server_seq, content_hash, updated_at)
            VALUES ('object_types', ?, ?, ?, ?)
            ON CONFLICT(table_name, record_id) DO UPDATE SET
              server_seq = excluded.server_seq, content_hash = excluded.content_hash, updated_at = excluded.updated_at`,
      params: [
        row.id,
        entry.seq,
        computeSyncContentHash('object_types', row),
        entry.updatedAt,
      ],
    });
    appliedCount += 1;
  }

  const upsertedObjectRows: SyncSpaceObjectRow[] = [];
  for (const entry of objectUpserts) {
    const row = entry.payload as SyncSpaceObjectRow;
    upsertedObjectRows.push(row);
    statements.push(upsertSpaceObjectStmt(row));
    statements.push({
      sql: "DELETE FROM deleted_ids WHERE table_name = 'space_objects' AND record_id = ?",
      params: [row.id],
    });
    statements.push({
      sql: `INSERT INTO sync_record_meta (table_name, record_id, server_seq, content_hash, updated_at)
            VALUES ('space_objects', ?, ?, ?, ?)
            ON CONFLICT(table_name, record_id) DO UPDATE SET
              server_seq = excluded.server_seq, content_hash = excluded.content_hash, updated_at = excluded.updated_at`,
      params: [
        row.id,
        entry.seq,
        computeSyncContentHash('space_objects', row),
        entry.updatedAt,
      ],
    });
    appliedCount += 1;
  }

  for (const entry of viewUpserts) {
    const row = entry.payload as SyncCollectionViewRow;
    statements.push(upsertCollectionViewStmt(row));
    statements.push({
      sql: "DELETE FROM deleted_ids WHERE table_name = 'collection_views' AND record_id = ?",
      params: [row.id],
    });
    statements.push({
      sql: `INSERT INTO sync_record_meta (table_name, record_id, server_seq, content_hash, updated_at)
            VALUES ('collection_views', ?, ?, ?, ?)
            ON CONFLICT(table_name, record_id) DO UPDATE SET
              server_seq = excluded.server_seq, content_hash = excluded.content_hash, updated_at = excluded.updated_at`,
      params: [
        row.id,
        entry.seq,
        computeSyncContentHash('collection_views', row),
        entry.updatedAt,
      ],
    });
    appliedCount += 1;
  }

  // 2. Rebuild derived object_relations for upserted objects
  if (upsertedObjectRows.length > 0) {
    statements.push(...buildRelationRebuildStatements(upsertedObjectRows, typesById));
  }

  // 3. Deletes in reverse FK order: collection_views -> space_objects -> object_types
  for (const entry of [...viewDeletes, ...objectDeletes, ...typeDeletes]) {
    if (entry.tableName === 'collection_views') {
      statements.push({
        sql: 'DELETE FROM collection_views WHERE id = ?',
        params: [entry.recordId],
      });
    } else if (entry.tableName === 'space_objects') {
      statements.push({
        sql: 'DELETE FROM object_relations WHERE source_object_id = ? OR target_object_id = ?',
        params: [entry.recordId, entry.recordId],
      });
      statements.push({
        sql: 'DELETE FROM space_objects WHERE id = ?',
        params: [entry.recordId],
      });
    } else if (entry.tableName === 'object_types') {
      statements.push({
        sql: 'DELETE FROM object_types WHERE id = ?',
        params: [entry.recordId],
      });
    }

    statements.push({
      sql: `INSERT INTO deleted_ids (table_name, record_id, deleted_at)
            VALUES (?, ?, ?)
            ON CONFLICT(table_name, record_id) DO UPDATE SET deleted_at = excluded.deleted_at`,
      params: [entry.tableName, entry.recordId, entry.updatedAt],
    });
    statements.push({
      sql: `INSERT INTO sync_record_meta (table_name, record_id, server_seq, content_hash, updated_at)
            VALUES (?, ?, ?, 'deleted', ?)
            ON CONFLICT(table_name, record_id) DO UPDATE SET
              server_seq = excluded.server_seq, content_hash = 'deleted', updated_at = excluded.updated_at`,
      params: [entry.tableName, entry.recordId, entry.seq, entry.updatedAt],
    });
    appliedCount += 1;
  }

  statements.push({
    sql: `INSERT INTO sync_state (key, value) VALUES ('lastPulledSeq', ?)
          ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    params: [String(latestSeq)],
  });

  await dbClient.transaction(statements);
  return { appliedCount };
}

/**
 * Applies a full `version: 2` hub snapshot (used on `FULL_RESYNC_REQUIRED` or
 * after resetting local cache). Preserves any pending un-pushed local edits in `sync_outbox`.
 */
export async function applyFullSnapshot(snapshot: SyncSnapshotPayload): Promise<void> {
  const outboxRows = await dbClient.query<{ table_name: SyncTableName; record_id: string }>(
    'SELECT table_name, record_id FROM sync_outbox',
  );
  const pendingOutboxKeys = new Set(
    outboxRows.map((r) => `${r.table_name}:${r.record_id}`),
  );

  const statements: SqlStatement[] = [
    { sql: 'DELETE FROM object_relations' },
    { sql: 'DELETE FROM sync_record_meta' },
    { sql: 'DELETE FROM deleted_ids' },
  ];

  // Clear local rows unless queued in sync_outbox
  const existingViews = await dbClient.query<{ id: string }>('SELECT id FROM collection_views');
  for (const v of existingViews) {
    if (!pendingOutboxKeys.has(`collection_views:${v.id}`)) {
      statements.push({ sql: 'DELETE FROM collection_views WHERE id = ?', params: [v.id] });
    }
  }
  const existingObjs = await dbClient.query<{ id: string }>('SELECT id FROM space_objects');
  for (const o of existingObjs) {
    if (!pendingOutboxKeys.has(`space_objects:${o.id}`)) {
      statements.push({ sql: 'DELETE FROM space_objects WHERE id = ?', params: [o.id] });
    }
  }
  const existingTypes = await dbClient.query<{ id: string }>('SELECT id FROM object_types');
  for (const t of existingTypes) {
    if (!pendingOutboxKeys.has(`object_types:${t.id}`)) {
      statements.push({ sql: 'DELETE FROM object_types WHERE id = ?', params: [t.id] });
    }
  }

  const typesById = new Map<string, ObjectTypeSchema>();
  for (const t of snapshot.objectTypes) {
    let props: PropertySchema[] = [];
    try {
      props = JSON.parse(t.properties_json) as PropertySchema[];
    } catch {
      props = [];
    }
    typesById.set(t.id, {
      id: t.id,
      spaceId: t.space_id,
      name: t.name,
      pluralName: t.plural_name,
      icon: t.icon,
      color: t.color,
      description: t.description ?? undefined,
      properties: props,
      isSystem: t.is_system === 1,
      createdAt: Number(t.created_at),
      updatedAt: Number(t.updated_at),
    });

    if (!pendingOutboxKeys.has(`object_types:${t.id}`)) {
      statements.push(upsertObjectTypeStmt(t));
      statements.push({
        sql: `INSERT INTO sync_record_meta (table_name, record_id, server_seq, content_hash, updated_at)
              VALUES ('object_types', ?, ?, ?, ?)`,
        params: [
          t.id,
          snapshot.latestSeq,
          computeSyncContentHash('object_types', t),
          Number(t.updated_at),
        ],
      });
    }
  }

  const appliedObjectRows: SyncSpaceObjectRow[] = [];
  for (const o of snapshot.objects) {
    if (!pendingOutboxKeys.has(`space_objects:${o.id}`)) {
      appliedObjectRows.push(o);
      statements.push(upsertSpaceObjectStmt(o));
      statements.push({
        sql: `INSERT INTO sync_record_meta (table_name, record_id, server_seq, content_hash, updated_at)
              VALUES ('space_objects', ?, ?, ?, ?)`,
        params: [
          o.id,
          snapshot.latestSeq,
          computeSyncContentHash('space_objects', o),
          Number(o.updated_at),
        ],
      });
    }
  }

  for (const v of snapshot.views) {
    if (!pendingOutboxKeys.has(`collection_views:${v.id}`)) {
      statements.push(upsertCollectionViewStmt(v));
      statements.push({
        sql: `INSERT INTO sync_record_meta (table_name, record_id, server_seq, content_hash, updated_at)
              VALUES ('collection_views', ?, ?, ?, ?)`,
        params: [
          v.id,
          snapshot.latestSeq,
          computeSyncContentHash('collection_views', v),
          Number(v.updated_at ?? 0),
        ],
      });
    }
  }

  for (const d of snapshot.deletedIds ?? []) {
    statements.push({
      sql: `INSERT OR IGNORE INTO deleted_ids (table_name, record_id, deleted_at) VALUES (?, ?, ?)`,
      params: [d.table_name, d.record_id, Number(d.deleted_at)],
    });
  }

  statements.push(...buildRelationRebuildStatements(appliedObjectRows, typesById));

  statements.push({
    sql: `INSERT INTO sync_state (key, value) VALUES ('lastPulledSeq', ?)
          ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    params: [String(snapshot.latestSeq)],
  });

  await dbClient.transaction(statements);
}

/**
 * Clears local database tables and resets sync watermark to 0 so the next
 * sync re-pulls the authoritative workspace cleanly from the hub, without
 * deleting `deviceId` or `syncToken`.
 */
export async function resetLocalCacheForResync(): Promise<void> {
  await dbClient.transaction([
    { sql: 'DELETE FROM object_relations' },
    { sql: 'DELETE FROM collection_views' },
    { sql: 'DELETE FROM space_objects' },
    { sql: 'DELETE FROM object_types' },
    { sql: 'DELETE FROM sync_outbox' },
    { sql: 'DELETE FROM sync_record_meta' },
    { sql: 'DELETE FROM deleted_ids' },
    {
      sql: `INSERT INTO sync_state (key, value) VALUES ('lastPulledSeq', '0')
            ON CONFLICT(key) DO UPDATE SET value = '0'`,
    },
  ]);
}
