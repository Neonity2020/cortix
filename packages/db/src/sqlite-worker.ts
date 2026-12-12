/// <reference lib="webworker" />
import * as SQLite from 'wa-sqlite';
import SQLiteESMFactory from 'wa-sqlite/dist/wa-sqlite.mjs';
import SQLiteAsyncESMFactory from 'wa-sqlite/dist/wa-sqlite-async.mjs';
import wasmUrl from 'wa-sqlite/dist/wa-sqlite.wasm?url';
import wasmAsyncUrl from 'wa-sqlite/dist/wa-sqlite-async.wasm?url';
import { AccessHandlePoolVFS } from 'wa-sqlite/src/examples/AccessHandlePoolVFS.js';
import { IDBBatchAtomicVFS } from 'wa-sqlite/src/examples/IDBBatchAtomicVFS.js';
import type {
  DbWorkerRequest,
  DbWorkerResponse,
  PersistenceBackend,
  SqlStatement,
} from './client';

type SqliteApi = ReturnType<typeof SQLite.Factory>;

let sqlite3: SqliteApi | null = null;
let db: number | null = null;
let backend: PersistenceBackend = 'Memory';
let currentVfs: { close?: () => Promise<void> } | null = null;

// Single-file async queue so worker operations never interleave
let queue: Promise<void> = Promise.resolve();

function enqueue(task: () => Promise<void>): void {
  queue = queue.then(task, task);
}

async function openDatabase(schemaSql: string): Promise<{ backend: PersistenceBackend }> {
  if (sqlite3 && db !== null) {
    return { backend };
  }

  // 1. Try OPFS AccessHandlePoolVFS with synchronous wa-sqlite.mjs (fastest)
  if (typeof navigator !== 'undefined' && 'storage' in navigator && 'getDirectory' in navigator.storage) {
    try {
      const module = await SQLiteESMFactory({
        locateFile: () => wasmUrl,
      });
      const api = SQLite.Factory(module);
      const vfs = new AccessHandlePoolVFS('/cortix-opfs-v1');
      await vfs.isReady;
      api.vfs_register(vfs as unknown as SQLiteVFS, true);
      const handle = await api.open_v2(
        'cortix.db',
        SQLite.SQLITE_OPEN_READWRITE | SQLite.SQLITE_OPEN_CREATE,
      );
      await api.exec(handle, schemaSql);
      sqlite3 = api;
      db = handle;
      currentVfs = vfs;
      backend = 'OPFS';
      return { backend };
    } catch (err) {
      console.warn('[Cortix SQLite] OPFS unavailable, falling back to IndexedDB:', err);
    }
  }

  // 2. Fallback to IDBBatchAtomicVFS with async wa-sqlite-async.mjs
  try {
    const module = await SQLiteAsyncESMFactory({
      locateFile: () => wasmAsyncUrl,
    });
    const api = SQLite.Factory(module);
    const vfs = new IDBBatchAtomicVFS('cortix-idb-v1');
    api.vfs_register(vfs as unknown as SQLiteVFS, true);
    const handle = await api.open_v2(
      'cortix.db',
      SQLite.SQLITE_OPEN_READWRITE | SQLite.SQLITE_OPEN_CREATE,
    );
    await api.exec(handle, schemaSql);
    sqlite3 = api;
    db = handle;
    currentVfs = vfs;
    backend = 'IndexedDB';
    return { backend };
  } catch (err) {
    console.warn('[Cortix SQLite] IndexedDB VFS unavailable, falling back to Memory:', err);
  }

  // 3. Last-resort Memory fallback
  const module = await SQLiteESMFactory({
    locateFile: () => wasmUrl,
  });
  const api = SQLite.Factory(module);
  const handle = await api.open_v2(
    ':memory:',
    SQLite.SQLITE_OPEN_READWRITE | SQLite.SQLITE_OPEN_CREATE,
  );
  await api.exec(handle, schemaSql);
  sqlite3 = api;
  db = handle;
  currentVfs = null;
  backend = 'Memory';
  return { backend };
}

async function queryRows(
  sql: string,
  params: (string | number | null)[] = [],
): Promise<Record<string, unknown>[]> {
  if (!sqlite3 || db === null) throw new Error('Database not initialized');
  const results: Record<string, unknown>[] = [];
  for await (const stmt of sqlite3.statements(db, sql)) {
    if (params.length > 0) {
      sqlite3.bind_collection(stmt, params as SQLiteCompatibleType[]);
    }
    const cols = sqlite3.column_names(stmt);
    while ((await sqlite3.step(stmt)) === SQLite.SQLITE_ROW) {
      const row = sqlite3.row(stmt);
      const obj: Record<string, unknown> = {};
      for (let i = 0; i < cols.length; i++) {
        obj[cols[i]] = row[i];
      }
      results.push(obj);
    }
  }
  return results;
}

async function execSql(
  sql: string,
  params: (string | number | null)[] = [],
): Promise<void> {
  if (!sqlite3 || db === null) throw new Error('Database not initialized');
  for await (const stmt of sqlite3.statements(db, sql)) {
    if (params.length > 0) {
      sqlite3.bind_collection(stmt, params as SQLiteCompatibleType[]);
    }
    await sqlite3.step(stmt);
  }
}

async function runTransaction(statements: SqlStatement[]): Promise<void> {
  if (!sqlite3 || db === null) throw new Error('Database not initialized');
  await execSql('BEGIN IMMEDIATE');
  try {
    for (const item of statements) {
      await execSql(item.sql, item.params ?? []);
    }
    await execSql('COMMIT');
  } catch (err) {
    try {
      await execSql('ROLLBACK');
    } catch {
      // Ignore rollback errors if transaction already aborted
    }
    throw err;
  }
}

async function resetDb(schemaSql: string): Promise<{ backend: PersistenceBackend }> {
  if (sqlite3 && db !== null) {
    await execSql('PRAGMA foreign_keys = OFF');
    await execSql(`
      DROP TABLE IF EXISTS sync_outbox;
      DROP TABLE IF EXISTS sync_record_meta;
      DROP TABLE IF EXISTS deleted_ids;
      DROP TABLE IF EXISTS object_relations;
      DROP TABLE IF EXISTS collection_views;
      DROP TABLE IF EXISTS space_objects;
      DROP TABLE IF EXISTS object_types;
    `);
    await execSql('PRAGMA foreign_keys = ON');
    await sqlite3.exec(db, schemaSql);
    return { backend };
  }
  if (currentVfs?.close) {
    await currentVfs.close();
  }
  return openDatabase(schemaSql);
}

self.onmessage = (event: MessageEvent<DbWorkerRequest>) => {
  const req = event.data;
  enqueue(async () => {
    const response: DbWorkerResponse = { id: req.id, ok: true };
    try {
      switch (req.op) {
        case 'init': {
          const { schemaSql } = req.payload as { schemaSql: string };
          response.result = await openDatabase(schemaSql);
          break;
        }
        case 'exec': {
          const { sql, params } = req.payload as {
            sql: string;
            params?: (string | number | null)[];
          };
          await execSql(sql, params);
          response.result = null;
          break;
        }
        case 'query': {
          const { sql, params } = req.payload as {
            sql: string;
            params?: (string | number | null)[];
          };
          response.result = await queryRows(sql, params);
          break;
        }
        case 'transaction': {
          const { statements } = req.payload as { statements: SqlStatement[] };
          await runTransaction(statements);
          response.result = null;
          break;
        }
        case 'getBackendInfo': {
          response.result = { backend };
          break;
        }
        case 'reset': {
          const { schemaSql } = req.payload as { schemaSql: string };
          response.result = await resetDb(schemaSql);
          break;
        }
      }
    } catch (err) {
      response.ok = false;
      response.error = err instanceof Error ? err.message : String(err);
    }
    self.postMessage(response);
  });
};
