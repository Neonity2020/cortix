import { describe, expect, it } from 'vitest';
import {
  buildConflictCopyTitle,
  canonicalizeJson,
  computeSyncContentHash,
  isDefaultEmptyView,
  type SyncCollectionViewRow,
  type SyncSpaceObjectRow,
} from '../sync';

describe('sync helpers', () => {
  it('canonicalizes nested JSON deterministically regardless of key order', () => {
    const a = { b: 1, a: { z: true, m: [3, { y: 'hi', x: 2 }] }, skip: undefined };
    const b = { a: { m: [3, { x: 2, y: 'hi' }], z: true }, b: 1 };
    expect(canonicalizeJson(a)).toBe(canonicalizeJson(b));
    expect(canonicalizeJson(a)).toBe('{"a":{"m":[3,{"x":2,"y":"hi"}],"z":true},"b":1}');
  });

  it('computes identical content hashes across differing timestamps and property key order', () => {
    const objA: SyncSpaceObjectRow = {
      id: 'obj_book_systems',
      space_id: 'space_default',
      type_id: 'type_book',
      title: 'Thinking in Systems',
      icon: '📚',
      cover_image: null,
      properties_json: JSON.stringify({ prop_b: 2, prop_a: 'one' }),
      plain_body: 'Notes',
      is_archived: 0,
      created_at: 1000,
      updated_at: 2000,
    };
    const objB: SyncSpaceObjectRow = {
      ...objA,
      properties_json: JSON.stringify({ prop_a: 'one', prop_b: 2 }),
      created_at: 999999,
      updated_at: 888888,
    };

    expect(computeSyncContentHash('space_objects', objA)).toBe(
      computeSyncContentHash('space_objects', objB),
    );

    const modified: SyncSpaceObjectRow = {
      ...objB,
      plain_body: 'Modified notes',
    };
    expect(computeSyncContentHash('space_objects', modified)).not.toBe(
      computeSyncContentHash('space_objects', objA),
    );
  });

  it('detects default empty views vs customized views', () => {
    const emptyView: SyncCollectionViewRow = {
      id: 'v1',
      type_id: 'type_book',
      name: 'All',
      layout: 'table',
      config_json: JSON.stringify({ filters: [], filterConjunction: 'and', sorts: [] }),
      updated_at: 1,
    };
    expect(isDefaultEmptyView(emptyView)).toBe(true);

    const filteredView: SyncCollectionViewRow = {
      ...emptyView,
      config_json: JSON.stringify({
        filters: [{ id: 'f1', propertyId: 'title', operator: 'contains', value: 'sys' }],
        filterConjunction: 'and',
        sorts: [],
      }),
    };
    expect(isDefaultEmptyView(filteredView)).toBe(false);

    const sizedView: SyncCollectionViewRow = {
      ...emptyView,
      config_json: JSON.stringify({
        filters: [],
        sorts: [],
        columnState: [{ propertyId: 'title', visible: true, width: 300 }],
      }),
    };
    expect(isDefaultEmptyView(sizedView)).toBe(false);
  });

  it('formats conflict copy titles with local YYYYMMDD-HHmm timestamp', () => {
    const ts = new Date(2026, 11, 12, 5, 7, 0, 0).getTime();
    expect(buildConflictCopyTitle('My Video Note', ts)).toBe('冲突副本-20261212-0507-My Video Note');
    expect(buildConflictCopyTitle('   ', ts)).toBe('冲突副本-20261212-0507-Untitled');
  });
});
