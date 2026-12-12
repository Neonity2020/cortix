import { create } from 'zustand';
import {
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
} from '@cortix/db';
import type {
  SyncPullResponse,
  SyncPushResponse,
  SyncSnapshotPayload,
  SyncStatusResponse,
} from '@cortix/core';
import { useSchemaStore } from './useSchemaStore';
import { useWorkspaceStore } from './useWorkspaceStore';

export type SyncConnectionStatus =
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'offline'
  | 'unpaired'
  | 'error';

const SYNC_TOKEN_STORAGE_KEY = 'cortix:sync-token';

function readStoredToken(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(SYNC_TOKEN_STORAGE_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

function writeStoredToken(token: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (token) {
      window.localStorage.setItem(SYNC_TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(SYNC_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

interface SyncState {
  status: SyncConnectionStatus;
  hubAvailable: boolean;
  hubDisplayDir: string | null;
  paired: boolean;
  deviceId: string | null;
  lastSyncedAt: number | null;
  lastPulledSeq: number;
  pendingCount: number;
  lastConflictCount: number;
  lastError: string | null;

  initSync: () => () => void;
  refreshLocalMetrics: () => Promise<void>;
  syncNow: () => Promise<void>;
  pairWithToken: (token: string) => Promise<boolean>;
  resyncFromHub: () => Promise<void>;
}

let inFlightPromise: Promise<void> | null = null;
let queuedTrailingSync = false;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;

async function resolveToken(): Promise<string> {
  const fromStorage = readStoredToken();
  if (fromStorage) return fromStorage;
  const fromDb = await getSyncStateValue('syncToken');
  if (fromDb) {
    writeStoredToken(fromDb);
    return fromDb;
  }
  return '';
}

export const useSyncStore = create<SyncState>((set, get) => ({
  status: 'idle',
  hubAvailable: false,
  hubDisplayDir: null,
  paired: false,
  deviceId: null,
  lastSyncedAt: null,
  lastPulledSeq: 0,
  pendingCount: 0,
  lastConflictCount: 0,
  lastError: null,

  async refreshLocalMetrics() {
    try {
      const [deviceId, lastPulledSeq, pendingCount, lastSyncRaw] = await Promise.all([
        getOrCreateDeviceId(),
        getLastPulledSeq(),
        getPendingOutboxCount(),
        getSyncStateValue('lastSyncAt'),
      ]);
      const lastSyncedAt = lastSyncRaw ? Number(lastSyncRaw) : null;
      set({
        deviceId,
        lastPulledSeq,
        pendingCount,
        lastSyncedAt: lastSyncedAt && Number.isFinite(lastSyncedAt) ? lastSyncedAt : null,
      });
    } catch {
      // Ignore if DB not initialized yet
    }
  },

  initSync() {
    void get().refreshLocalMetrics().then(() => get().syncNow());

    const scheduleDebouncedSync = () => {
      void get().refreshLocalMetrics();
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        void get().syncNow();
      }, 500);
    };

    const unsubMutations = subscribeLocalMutations(scheduleDebouncedSync);

    const onFocusOrOnline = () => {
      void get().syncNow();
    };
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void get().syncNow();
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('focus', onFocusOrOnline);
      window.addEventListener('online', onFocusOrOnline);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility);
    }

    return () => {
      unsubMutations();
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', onFocusOrOnline);
        window.removeEventListener('online', onFocusOrOnline);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  },

  async syncNow() {
    if (inFlightPromise) {
      queuedTrailingSync = true;
      return inFlightPromise;
    }

    const run = async () => {
      set({ status: 'syncing', lastError: null });
      try {
        let token = await resolveToken();
        const headersFor = (tok: string): Record<string, string> =>
          tok ? { Authorization: `Bearer ${tok}` } : {};

        let statusRes: Response;
        try {
          statusRes = await fetch('/__cortix_sync/status', {
            method: 'GET',
            headers: headersFor(token),
            cache: 'no-store',
          });
        } catch {
          await get().refreshLocalMetrics();
          set({ status: 'offline', hubAvailable: false });
          return;
        }

        if (!statusRes.ok) {
          await get().refreshLocalMetrics();
          set({ status: 'offline', hubAvailable: false });
          return;
        }

        const statusData = (await statusRes.json()) as SyncStatusResponse;
        if (!statusData.available) {
          await get().refreshLocalMetrics();
          set({ status: 'offline', hubAvailable: false });
          return;
        }

        if (!statusData.paired) {
          // Try seamless loopback auto-pairing on localhost/127.0.0.1
          try {
            const pairRes = await fetch('/__cortix_sync/pair', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Cortix-Sync-Client': '1',
              },
              body: JSON.stringify(token ? { token } : {}),
            });
            if (pairRes.ok) {
              const pairData = (await pairRes.json()) as { token?: string; paired?: boolean };
              if (pairData.token) {
                token = pairData.token;
                writeStoredToken(token);
                await setSyncStateValue('syncToken', token);
              }
            } else {
              await get().refreshLocalMetrics();
              set({
                status: 'unpaired',
                hubAvailable: true,
                hubDisplayDir: statusData.displayDir,
                paired: false,
              });
              return;
            }
          } catch {
            await get().refreshLocalMetrics();
            set({
              status: 'unpaired',
              hubAvailable: true,
              hubDisplayDir: statusData.displayDir,
              paired: false,
            });
            return;
          }
        }

        const deviceId = await getOrCreateDeviceId();
        let lastPulledSeq = await getLastPulledSeq();

        if (lastPulledSeq === 0) {
          await enqueueAllLocalRecordsForInitialSync();
        }

        const pending = await listPendingOutbox();
        let conflictCount = 0;
        let createdConflictCopies = false;

        if (pending.length > 0) {
          const pushedAtMap = new Map<string, number>();
          for (const item of pending) {
            pushedAtMap.set(`${item.tableName}:${item.recordId}`, item.updatedAt);
          }

          const pushRes = await fetch('/__cortix_sync/push', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              deviceId,
              changes: pending,
            }),
          });

          if (pushRes.status === 401) {
            writeStoredToken('');
            await setSyncStateValue('syncToken', '');
            set({ status: 'unpaired', hubAvailable: true, paired: false });
            return;
          }
          if (!pushRes.ok) {
            throw new Error(`Sync push failed (${pushRes.status})`);
          }

          const pushData = (await pushRes.json()) as SyncPushResponse;
          conflictCount = pushData.conflicts.length;
          createdConflictCopies = pushData.conflicts.some((c) => Boolean(c.conflictCopyId));
          await markPushResult(pushData.accepted, pushData.conflicts, pushedAtMap);
        }

        lastPulledSeq = await getLastPulledSeq();
        const pullRes = await fetch(
          `/__cortix_sync/pull?sinceSeq=${lastPulledSeq}&deviceId=${encodeURIComponent(deviceId)}`,
          {
            method: 'GET',
            headers: { Authorization: `Bearer ${token}` },
            cache: 'no-store',
          },
        );

        let shouldReloadUi = createdConflictCopies;

        if (pullRes.status === 410) {
          const snapRes = await fetch('/__cortix_sync/snapshot', {
            method: 'GET',
            headers: { Authorization: `Bearer ${token}` },
            cache: 'no-store',
          });
          if (!snapRes.ok) {
            throw new Error(`Sync snapshot failed (${snapRes.status})`);
          }
          const snapshot = (await snapRes.json()) as SyncSnapshotPayload;
          await applyFullSnapshot(snapshot);
          shouldReloadUi = true;
        } else if (pullRes.status === 401) {
          writeStoredToken('');
          await setSyncStateValue('syncToken', '');
          set({ status: 'unpaired', hubAvailable: true, paired: false });
          return;
        } else if (!pullRes.ok) {
          throw new Error(`Sync pull failed (${pullRes.status})`);
        } else {
          const pullData = (await pullRes.json()) as SyncPullResponse;
          const { appliedCount } = await applyRemoteChanges(
            pullData.changes,
            pullData.latestSeq,
          );
          if (appliedCount > 0) {
            shouldReloadUi = true;
          }
        }

        const now = Date.now();
        await setSyncStateValue('lastSyncAt', String(now));
        await get().refreshLocalMetrics();

        if (shouldReloadUi) {
          await useSchemaStore.getState().reloadAll();
          useWorkspaceStore.getState().bumpDataVersion();
        }

        set({
          status: 'synced',
          hubAvailable: true,
          hubDisplayDir: statusData.displayDir,
          paired: true,
          lastSyncedAt: now,
          lastConflictCount: conflictCount,
          lastError: null,
        });
      } catch (err) {
        await get().refreshLocalMetrics();
        set({
          status: 'error',
          lastError: err instanceof Error ? err.message : String(err),
        });
      }
    };

    inFlightPromise = run().finally(() => {
      inFlightPromise = null;
      if (queuedTrailingSync) {
        queuedTrailingSync = false;
        void get().syncNow();
      }
    });

    return inFlightPromise;
  },

  async pairWithToken(rawToken: string) {
    const trimmed = rawToken.trim();
    if (!trimmed) return false;
    try {
      const res = await fetch('/__cortix_sync/pair', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Cortix-Sync-Client': '1',
        },
        body: JSON.stringify({ token: trimmed }),
      });
      if (!res.ok) {
        set({ lastError: 'Invalid pairing token' });
        return false;
      }
      const data = (await res.json()) as { token?: string };
      const finalToken = data.token || trimmed;
      writeStoredToken(finalToken);
      await setSyncStateValue('syncToken', finalToken);
      await get().syncNow();
      return true;
    } catch (err) {
      set({ lastError: err instanceof Error ? err.message : String(err) });
      return false;
    }
  },

  async resyncFromHub() {
    await resetLocalCacheForResync();
    await get().refreshLocalMetrics();
    await get().syncNow();
    await useSchemaStore.getState().reloadAll();
    useWorkspaceStore.getState().bumpDataVersion();
  },
}));
