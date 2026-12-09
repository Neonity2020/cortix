import { dbClient } from '@/db/client';
import { generateId } from '@/lib/utils';
import type { ObjectTypeId } from '@/types/schema';
import type { CollectionView, ViewLayout } from '@/types/view';

interface ViewRow {
  id: string;
  type_id: string;
  name: string;
  layout: string;
  config_json: string;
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
      'SELECT id, type_id, name, layout, config_json FROM collection_views WHERE type_id = ? ORDER BY rowid ASC',
      [typeId],
    );
    return rows.map(rowToView);
  },

  async createView(
    input: Omit<CollectionView, 'id'> & { id?: string },
  ): Promise<CollectionView> {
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

    await dbClient.exec(
      'INSERT INTO collection_views (id, type_id, name, layout, config_json) VALUES (?, ?, ?, ?, ?)',
      [view.id, view.typeId, view.name, view.layout, configJson],
    );
    return view;
  },

  async updateView(view: CollectionView): Promise<CollectionView> {
    const configJson = JSON.stringify({
      filters: view.filters,
      filterConjunction: view.filterConjunction,
      sorts: view.sorts,
      columnState: view.columnState,
    });

    await dbClient.exec(
      'UPDATE collection_views SET name = ?, layout = ?, config_json = ? WHERE id = ?',
      [view.name, view.layout, configJson, view.id],
    );
    return view;
  },

  async deleteView(viewId: string): Promise<void> {
    await dbClient.exec('DELETE FROM collection_views WHERE id = ?', [viewId]);
  },
};
