import { dbClient } from '../client';
import {
  buildOutboxDeleteStmt,
  buildOutboxUpsertStmt,
  notifyLocalMutation,
} from '../syncClient';
import {
  generateId,
  type CollectionView,
  type ObjectTypeId,
  type SyncCollectionViewRow,
  type ViewLayout,
} from '@cortix/core';

interface ViewRow {
  id: string;
  type_id: string;
  name: string;
  layout: string;
  config_json: string;
  updated_at?: number;
}

interface ViewConfigPayload {
  filters?: CollectionView['filters'];
  filterConjunction?: CollectionView['filterConjunction'];
  sorts?: CollectionView['sorts'];
  columnState?: CollectionView['columnState'];
}

function rowToView(row: ViewRow): CollectionView {
  let config: ViewConfigPayload = {};
  try {
    config = JSON.parse(row.config_json) as ViewConfigPayload;
  } catch {
    config = {};
  }
  return {
    id: row.id,
    typeId: row.type_id,
    name: row.name,
    layout: (row.layout === 'gallery' ? 'gallery' : 'table') as ViewLayout,
    filters: Array.isArray(config.filters) ? config.filters : [],
    filterConjunction: config.filterConjunction === 'or' ? 'or' : 'and',
    sorts: Array.isArray(config.sorts) ? config.sorts : [],
    columnState: Array.isArray(config.columnState) ? config.columnState : undefined,
  };
}

export const viewRepo = {
  async listViewsByType(typeId: ObjectTypeId): Promise<CollectionView[]> {
    const rows = await dbClient.query<ViewRow>(
      'SELECT id, type_id, name, layout, config_json, updated_at FROM collection_views WHERE type_id = ? ORDER BY rowid ASC',
      [typeId],
    );
    return rows.map(rowToView);
  },

  async createView(
    input: Omit<CollectionView, 'id'> & { id?: string },
  ): Promise<CollectionView> {
    const now = Date.now();
    const view: CollectionView = {
      id: input.id ?? generateId('view'),
      typeId: input.typeId,
      name: input.name,
      layout: input.layout,
      filters: input.filters ?? [],
      filterConjunction: input.filterConjunction ?? 'and',
      sorts: input.sorts ?? [],
      columnState: input.columnState,
    };

    const configJson = JSON.stringify({
      filters: view.filters,
      filterConjunction: view.filterConjunction,
      sorts: view.sorts,
      columnState: view.columnState,
    });

    const syncRow: SyncCollectionViewRow = {
      id: view.id,
      type_id: view.typeId,
      name: view.name,
      layout: view.layout,
      config_json: configJson,
      updated_at: now,
    };

    await dbClient.transaction([
      {
        sql: 'INSERT INTO collection_views (id, type_id, name, layout, config_json, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        params: [view.id, view.typeId, view.name, view.layout, configJson, now],
      },
      ...buildOutboxUpsertStmt('collection_views', view.id, syncRow, now),
    ]);
    notifyLocalMutation();
    return view;
  },

  async updateView(view: CollectionView): Promise<CollectionView> {
    const now = Date.now();
    const configJson = JSON.stringify({
      filters: view.filters,
      filterConjunction: view.filterConjunction,
      sorts: view.sorts,
      columnState: view.columnState,
    });

    const syncRow: SyncCollectionViewRow = {
      id: view.id,
      type_id: view.typeId,
      name: view.name,
      layout: view.layout,
      config_json: configJson,
      updated_at: now,
    };

    await dbClient.transaction([
      {
        sql: 'UPDATE collection_views SET name = ?, layout = ?, config_json = ?, updated_at = ? WHERE id = ?',
        params: [view.name, view.layout, configJson, now, view.id],
      },
      ...buildOutboxUpsertStmt('collection_views', view.id, syncRow, now),
    ]);
    notifyLocalMutation();
    return view;
  },

  async deleteView(viewId: string): Promise<void> {
    const now = Date.now();
    await dbClient.transaction([
      { sql: 'DELETE FROM collection_views WHERE id = ?', params: [viewId] },
      ...buildOutboxDeleteStmt('collection_views', viewId, now),
    ]);
    notifyLocalMutation();
  },
};
