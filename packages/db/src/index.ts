// @cortix/db — SQLite persistence engine for Cortix.
// Runs wa-sqlite inside a Web Worker with OPFS → IndexedDB → Memory fallback.

export { dbClient } from './client';
export type {
  DbWorkerRequest,
  DbWorkerResponse,
  PersistenceBackend,
  SqlStatement,
} from './client';

export { SCHEMA_SQL } from './schemaSql';

export { buildObjectListQuery, getOperatorsForPropertyType } from './queryBuilder';
export type { BuildObjectQueryParams, BuiltSqlQuery } from './queryBuilder';

export {
  DEFAULT_SPACE_ID,
  exportWorkspaceSnapshot,
  importWorkspaceSnapshot,
  resetWorkspaceData,
  runMigrationsAndSeed,
  seedMockObjects,
} from './migrations';
export type { WorkspaceBackupSnapshot } from './migrations';

export {
  applyFullSnapshot,
  applyRemoteChanges,
  enqueueAllLocalRecordsForInitialSync,
  getLastPulledSeq,
  getOrCreateDeviceId,
  getPendingOutboxCount,
  getSyncStateValue,
  listPendingOutbox,
  markPushResult,
  resetLocalCacheForResync,
  setSyncStateValue,
  subscribeLocalMutations,
} from './syncClient';

export { objectRepo } from './repositories/objectRepo';
export type { QueryObjectsParams } from './repositories/objectRepo';
export { dailyNoteRepo, extractDailyNoteDateKey } from './repositories/dailyNoteRepo';
export { typeRepo } from './repositories/typeRepo';
export { viewRepo } from './repositories/viewRepo';
