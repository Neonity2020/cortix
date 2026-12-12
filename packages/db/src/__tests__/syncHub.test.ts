import { describe, expect, it } from 'vitest';
import {
  computeSyncContentHash as coreComputeSyncContentHash,
  type SyncCollectionViewRow,
  type SyncObjectTypeRow,
  type SyncSpaceObjectRow,
} from '@cortix/core';
import {
  CortixSyncHub,
  computeSyncContentHash as hubComputeSyncContentHash,
} from '../../../../apps/desktop/src/syncHub';

function makeType(id = 'type_youtube', updatedAt = 1000): SyncObjectTypeRow {
  return {
    id,
    space_id: 'space_default',
    name: 'YouTube',
    plural_name: 'YouTube',
    icon: 'Youtube',
    color: '#DC2626',
    description: 'Videos',
    properties_json: JSON.stringify([
      { id: 'prop_youtube_url', name: 'Video URL', type: 'url', config: {} },
    ]),
    is_system: 0,
    created_at: 1000,
    updated_at: updatedAt,
  };
}

function makeObject(
  id: string,
  overrides: Partial<SyncSpaceObjectRow> = {},
): SyncSpaceObjectRow {
  return {
    id,
    space_id: 'space_default',
    type_id: 'type_youtube',
    title: 'Sample Video',
    icon: 'Youtube',
    cover_image: null,
    properties_json: JSON.stringify({ prop_youtube_channel: '3Blue1Brown' }),
    plain_body: 'Initial notes',
    is_archived: 0,
    created_at: 1000,
    updated_at: 2000,
    ...overrides,
  };
}

function makeView(
  id: string,
  typeId = 'type_book',
  name = 'All',
  layout = 'table',
): SyncCollectionViewRow {
  return {
    id,
    type_id: typeId,
    name,
    layout,
    config_json: JSON.stringify({ filters: [], filterConjunction: 'and', sorts: [] }),
    updated_at: 1000,
  };
}

describe('CortixSyncHub', () => {
  it('keeps content hashes identical between @cortix/core and syncHub', () => {
    const obj = makeObject('obj_youtube_nn', {
      properties_json: JSON.stringify({ b: 2, a: 1 }),
    });
    expect(hubComputeSyncContentHash('space_objects', obj)).toBe(
      coreComputeSyncContentHash('space_objects', obj),
    );
  });

  it('merges IAB (3 notes) and Chrome (2 notes) cleanly with 0 seed conflicts and deduplicated default views', () => {
    const hub = new CortixSyncHub({ dbPath: ':memory:' });
    try {
      const iabType = makeType('type_youtube', 5000);
      const chromeType = makeType('type_youtube', 1000);

      const iabObj1 = makeObject('obj_youtube_nn', { updated_at: 5000 });
      const iabObj2 = makeObject('obj_youtube_inventing', {
        title: 'Inventing on Principle',
        updated_at: 5000,
      });
      const iabObj3 = makeObject('obj_youtube_vibe', {
        title: 'VibeEnglish Note',
        updated_at: 6000,
      });

      const chromeObj1 = makeObject('obj_youtube_nn', { updated_at: 1000 });
      const chromeObj2 = makeObject('obj_youtube_inventing', {
        title: 'Inventing on Principle',
        updated_at: 1000,
      });

      const iabView = makeView('view_iab_random_1', 'type_book', 'All', 'table');
      const chromeView = makeView('view_chrome_random_9', 'type_book', 'All', 'table');

      // IAB pushes first
      const iabPush = hub.push({
        deviceId: 'dev_iab',
        changes: [
          { tableName: 'object_types', recordId: iabType.id, op: 'upsert', payload: iabType, updatedAt: 5000, baseSeq: 0 },
          { tableName: 'space_objects', recordId: iabObj1.id, op: 'upsert', payload: iabObj1, updatedAt: 5000, baseSeq: 0 },
          { tableName: 'space_objects', recordId: iabObj2.id, op: 'upsert', payload: iabObj2, updatedAt: 5000, baseSeq: 0 },
          { tableName: 'space_objects', recordId: iabObj3.id, op: 'upsert', payload: iabObj3, updatedAt: 6000, baseSeq: 0 },
          { tableName: 'collection_views', recordId: iabView.id, op: 'upsert', payload: iabView, updatedAt: 5000, baseSeq: 0 },
        ],
      });
      expect(iabPush.conflicts).toHaveLength(0);
      expect(iabPush.rejected).toHaveLength(0);

      // Chrome reconciles with sinceSeq = 0
      const chromePush = hub.push({
        deviceId: 'dev_chrome',
        changes: [
          { tableName: 'object_types', recordId: chromeType.id, op: 'upsert', payload: chromeType, updatedAt: 1000, baseSeq: 0 },
          { tableName: 'space_objects', recordId: chromeObj1.id, op: 'upsert', payload: chromeObj1, updatedAt: 1000, baseSeq: 0 },
          { tableName: 'space_objects', recordId: chromeObj2.id, op: 'upsert', payload: chromeObj2, updatedAt: 1000, baseSeq: 0 },
          { tableName: 'collection_views', recordId: chromeView.id, op: 'upsert', payload: chromeView, updatedAt: 1000, baseSeq: 0 },
        ],
      });

      // Content-equivalence silent merge -> 0 conflicts on identical seed objects
      expect(chromePush.conflicts).toHaveLength(0);
      const dedupItem = chromePush.accepted.find((a) => a.recordId === chromeView.id);
      expect(dedupItem?.deduplicatedIntoId).toBe(iabView.id);

      const snapshot = hub.getSnapshot();
      expect(snapshot.objects).toHaveLength(3);
      expect(snapshot.views).toHaveLength(1);
      expect(snapshot.views[0]!.id).toBe(iabView.id);
    } finally {
      hub.close();
    }
  });

  it('propagates delete tombstones and creates lossless conflict copies on concurrent edits', () => {
    const hub = new CortixSyncHub({ dbPath: ':memory:' });
    try {
      const now = Date.now();
      const t = makeType('type_youtube', now);
      const o = makeObject('obj_yt_1', {
        title: 'Original Title',
        plain_body: 'Base body',
        properties_json: JSON.stringify({ prop_youtube_channel: 'Channel A' }),
        updated_at: now,
      });

      const p1 = hub.push({
        deviceId: 'dev_a',
        changes: [
          { tableName: 'object_types', recordId: t.id, op: 'upsert', payload: t, updatedAt: now, baseSeq: 0 },
          { tableName: 'space_objects', recordId: o.id, op: 'upsert', payload: o, updatedAt: now, baseSeq: 0 },
        ],
      });
      const baseSeq = p1.latestSeq;

      // Device A edits first
      const objA = makeObject('obj_yt_1', {
        title: 'Title A',
        plain_body: 'Body from A',
        properties_json: JSON.stringify({ prop_youtube_channel: 'Channel A-Edited' }),
        updated_at: now + 100,
      });
      hub.push({
        deviceId: 'dev_a',
        changes: [
          { tableName: 'space_objects', recordId: o.id, op: 'upsert', payload: objA, updatedAt: now + 100, baseSeq },
        ],
      });

      // Device B edits concurrently with stale baseSeq and earlier timestamp -> loses LWW
      const objB = makeObject('obj_yt_1', {
        title: 'Title B',
        plain_body: 'Body from B',
        properties_json: JSON.stringify({ prop_youtube_channel: 'Channel B-Important' }),
        updated_at: now + 50,
      });
      const pB = hub.push({
        deviceId: 'dev_b',
        changes: [
          { tableName: 'space_objects', recordId: o.id, op: 'upsert', payload: objB, updatedAt: now + 50, baseSeq },
        ],
      });

      expect(pB.conflicts).toHaveLength(1);
      expect(pB.conflicts[0]!.winner).toBe('hub');
      expect(pB.conflicts[0]!.conflictCopyId).toBeTruthy();

      const snap = hub.getSnapshot();
      expect(snap.objects).toHaveLength(2);
      const winnerObj = snap.objects.find((x) => x.id === 'obj_yt_1');
      const copyObj = snap.objects.find((x) => x.id === pB.conflicts[0]!.conflictCopyId);
      expect(winnerObj?.title).toBe('Title A');
      expect(copyObj?.title).toContain('冲突副本-');
      expect(copyObj?.title).toContain('Title B');
      expect(copyObj?.plain_body).toContain('Body from B');
      expect(copyObj?.properties_json).toContain('Channel B-Important');

      // Delete tombstone propagates to pull
      const delRes = hub.push({
        deviceId: 'dev_a',
        changes: [
          { tableName: 'space_objects', recordId: 'obj_yt_1', op: 'delete', payload: null, updatedAt: now + 500, baseSeq: pB.latestSeq },
        ],
      });
      expect(delRes.rejected).toHaveLength(0);

      const pullB = hub.pull(baseSeq, 'dev_b');
      const deletedEntry = pullB.changes.find((c) => c.recordId === 'obj_yt_1');
      expect(deletedEntry?.op).toBe('delete');
    } finally {
      hub.close();
    }
  });

  it('rejects deleting protected built-in types, clamps future timestamps, and enforces compacted_seq resync', () => {
    const hub = new CortixSyncHub({ dbPath: ':memory:' });
    try {
      const now = Date.now();
      const ytType = makeType('type_youtube', now);
      const obj = makeObject('obj_temp', { updated_at: now });

      // Far-future client timestamp (+10 days) is clamped to serverNow + 60s
      const p1 = hub.push({
        deviceId: 'dev_skew',
        changes: [
          { tableName: 'object_types', recordId: ytType.id, op: 'upsert', payload: ytType, updatedAt: now + 864_000_000, baseSeq: 0 },
          { tableName: 'space_objects', recordId: obj.id, op: 'upsert', payload: obj, updatedAt: now, baseSeq: 0 },
        ],
      });
      expect(p1.accepted[0]!.updatedAt).toBeLessThanOrEqual(p1.serverNow + 60_000);

      // Protected type deletion is rejected
      const delType = hub.push({
        deviceId: 'dev_skew',
        changes: [
          { tableName: 'object_types', recordId: 'type_youtube', op: 'delete', payload: null, updatedAt: now + 100, baseSeq: p1.latestSeq },
        ],
      });
      expect(delType.rejected).toEqual([
        { tableName: 'object_types', recordId: 'type_youtube', reason: 'PROTECTED_TYPE' },
      ]);

      // Delete obj and compact tombstones -> stale device gets FULL_RESYNC_REQUIRED
      const delObj = hub.push({
        deviceId: 'dev_skew',
        changes: [
          { tableName: 'space_objects', recordId: 'obj_temp', op: 'delete', payload: null, updatedAt: now - 40 * 86_400_000, baseSeq: p1.latestSeq },
        ],
      });
      expect(delObj.accepted).toHaveLength(1);

      const compacted = hub.compactTombstones(now + 1000);
      expect(compacted.removedCount).toBe(1);
      expect(compacted.compactedSeq).toBe(delObj.latestSeq);

      const stalePull = hub.pull(1, 'dev_old');
      expect(stalePull.fullResyncRequired).toBe(true);
      expect(stalePull.compactedSeq).toBe(delObj.latestSeq);
    } finally {
      hub.close();
    }
  });
});
