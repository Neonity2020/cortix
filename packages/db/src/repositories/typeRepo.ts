import { dbClient, type SqlStatement } from '../client';
import {
  buildOutboxDeleteStmt,
  buildOutboxUpsertStmt,
  notifyLocalMutation,
} from '../syncClient';
import {
  coercePropertyValue,
  generateId,
  type SyncCollectionViewRow,
  type SyncObjectTypeRow,
  type SyncSpaceObjectRow,
} from '@cortix/core';
import type {
  ObjectTypeId,
  ObjectTypeSchema,
  PropertyId,
  PropertySchema,
  PropertyValue,
} from '@cortix/core';

interface ObjectTypeRow {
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

interface CountRow {
  type_id: string;
  cnt: number;
}

interface ObjectPropsRow {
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

function typeToSyncRow(schema: ObjectTypeSchema): SyncObjectTypeRow {
  return {
    id: schema.id,
    space_id: schema.spaceId,
    name: schema.name,
    plural_name: schema.pluralName,
    icon: schema.icon,
    color: schema.color,
    description: schema.description ?? null,
    properties_json: JSON.stringify(schema.properties),
    is_system: schema.isSystem ? 1 : 0,
    created_at: schema.createdAt,
    updated_at: schema.updatedAt,
  };
}

function rowToType(row: ObjectTypeRow): ObjectTypeSchema {
  let properties: PropertySchema[] = [];
  try {
    properties = JSON.parse(row.properties_json) as PropertySchema[];
  } catch {
    properties = [];
  }
  return {
    id: row.id,
    spaceId: row.space_id,
    name: row.name,
    pluralName: row.plural_name,
    icon: row.icon,
    color: row.color,
    description: row.description ?? undefined,
    properties,
    isSystem: row.is_system === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const typeRepo = {
  async listTypes(): Promise<ObjectTypeSchema[]> {
    const rows = await dbClient.query<ObjectTypeRow>(
      'SELECT * FROM object_types ORDER BY is_system ASC, created_at ASC',
    );
    return rows.map(rowToType);
  },

  async getTypeById(id: ObjectTypeId): Promise<ObjectTypeSchema | null> {
    const rows = await dbClient.query<ObjectTypeRow>(
      'SELECT * FROM object_types WHERE id = ?',
      [id],
    );
    return rows[0] ? rowToType(rows[0]) : null;
  },

  async getObjectCountsByType(): Promise<Record<ObjectTypeId, number>> {
    const rows = await dbClient.query<CountRow>(
      'SELECT type_id, COUNT(*) AS cnt FROM space_objects WHERE is_archived = 0 GROUP BY type_id',
    );
    const counts: Record<ObjectTypeId, number> = {};
    for (const row of rows) {
      counts[row.type_id] = Number(row.cnt);
    }
    return counts;
  },

  async createType(
    input: Omit<ObjectTypeSchema, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  ): Promise<ObjectTypeSchema> {
    const now = Date.now();
    const schema: ObjectTypeSchema = {
      ...input,
      id: input.id ?? generateId('type'),
      createdAt: now,
      updatedAt: now,
    };

    const allViewId = generateId('view');
    const cardsViewId = generateId('view');
    const defaultViewConfig = JSON.stringify({
      filters: [],
      filterConjunction: 'and',
      sorts: [],
    });

    const allViewRow: SyncCollectionViewRow = {
      id: allViewId,
      type_id: schema.id,
      name: 'All',
      layout: 'table',
      config_json: defaultViewConfig,
      updated_at: now,
    };
    const cardsViewRow: SyncCollectionViewRow = {
      id: cardsViewId,
      type_id: schema.id,
      name: 'Cards',
      layout: 'gallery',
      config_json: defaultViewConfig,
      updated_at: now,
    };

    await dbClient.transaction([
      {
        sql: `INSERT INTO object_types
          (id, space_id, name, plural_name, icon, color, description, properties_json, is_system, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          schema.id,
          schema.spaceId,
          schema.name,
          schema.pluralName,
          schema.icon,
          schema.color,
          schema.description ?? null,
          JSON.stringify(schema.properties),
          schema.isSystem ? 1 : 0,
          schema.createdAt,
          schema.updatedAt,
        ],
      },
      {
        sql: 'INSERT INTO collection_views (id, type_id, name, layout, config_json, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        params: [allViewId, schema.id, 'All', 'table', defaultViewConfig, now],
      },
      {
        sql: 'INSERT INTO collection_views (id, type_id, name, layout, config_json, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        params: [cardsViewId, schema.id, 'Cards', 'gallery', defaultViewConfig, now],
      },
      ...buildOutboxUpsertStmt('object_types', schema.id, typeToSyncRow(schema), now),
      ...buildOutboxUpsertStmt('collection_views', allViewId, allViewRow, now),
      ...buildOutboxUpsertStmt('collection_views', cardsViewId, cardsViewRow, now),
    ]);

    notifyLocalMutation();
    return schema;
  },

  async updateType(schema: ObjectTypeSchema): Promise<ObjectTypeSchema> {
    const updated: ObjectTypeSchema = {
      ...schema,
      updatedAt: Date.now(),
    };
    await dbClient.transaction([
      {
        sql: `UPDATE object_types
         SET name = ?, plural_name = ?, icon = ?, color = ?, description = ?, properties_json = ?, updated_at = ?
         WHERE id = ?`,
        params: [
          updated.name,
          updated.pluralName,
          updated.icon,
          updated.color,
          updated.description ?? null,
          JSON.stringify(updated.properties),
          updated.updatedAt,
          updated.id,
        ],
      },
      ...buildOutboxUpsertStmt(
        'object_types',
        updated.id,
        typeToSyncRow(updated),
        updated.updatedAt,
      ),
    ]);
    notifyLocalMutation();
    return updated;
  },

  async deleteType(typeId: ObjectTypeId): Promise<void> {
    const existing = await this.getTypeById(typeId);
    if (!existing) return;
    if (existing.isSystem) {
      throw new Error('System object types cannot be deleted');
    }

    const deletedAt = Date.now();
    const [childObjs, childViews] = await Promise.all([
      dbClient.query<{ id: string }>('SELECT id FROM space_objects WHERE type_id = ?', [typeId]),
      dbClient.query<{ id: string }>('SELECT id FROM collection_views WHERE type_id = ?', [typeId]),
    ]);

    const statements: SqlStatement[] = [];
    for (const v of childViews) {
      statements.push(...buildOutboxDeleteStmt('collection_views', v.id, deletedAt));
    }
    for (const o of childObjs) {
      statements.push(...buildOutboxDeleteStmt('space_objects', o.id, deletedAt));
    }
    statements.push({ sql: 'DELETE FROM object_types WHERE id = ?', params: [typeId] });
    statements.push(...buildOutboxDeleteStmt('object_types', typeId, deletedAt));

    await dbClient.transaction(statements);
    notifyLocalMutation();
  },

  async removePropertyFromType(
    schema: ObjectTypeSchema,
    propertyId: PropertyId,
  ): Promise<ObjectTypeSchema> {
    const now = Date.now();
    const updated: ObjectTypeSchema = {
      ...schema,
      properties: schema.properties.filter((p) => p.id !== propertyId),
      updatedAt: now,
    };

    const rows = await dbClient.query<ObjectPropsRow>(
      'SELECT * FROM space_objects WHERE type_id = ?',
      [schema.id],
    );

    const statements: SqlStatement[] = [
      {
        sql: 'UPDATE object_types SET properties_json = ?, updated_at = ? WHERE id = ?',
        params: [JSON.stringify(updated.properties), updated.updatedAt, updated.id],
      },
      ...buildOutboxUpsertStmt('object_types', updated.id, typeToSyncRow(updated), now),
      {
        sql: 'DELETE FROM object_relations WHERE property_id = ? AND source_object_id IN (SELECT id FROM space_objects WHERE type_id = ?)',
        params: [propertyId, schema.id],
      },
    ];

    for (const row of rows) {
      let props: Record<string, PropertyValue> = {};
      try {
        props = JSON.parse(row.properties_json) as Record<string, PropertyValue>;
      } catch {
        props = {};
      }
      if (propertyId in props) {
        delete props[propertyId];
        const nextPropsJson = JSON.stringify(props);
        const syncRow: SyncSpaceObjectRow = {
          id: row.id,
          space_id: row.space_id,
          type_id: row.type_id,
          title: row.title,
          icon: row.icon ?? null,
          cover_image: row.cover_image ?? null,
          properties_json: nextPropsJson,
          plain_body: row.plain_body,
          is_archived: row.is_archived,
          created_at: row.created_at,
          updated_at: now,
        };
        statements.push({
          sql: 'UPDATE space_objects SET properties_json = ?, updated_at = ? WHERE id = ?',
          params: [nextPropsJson, now, row.id],
        });
        statements.push(...buildOutboxUpsertStmt('space_objects', row.id, syncRow, now));
      }
    }

    await dbClient.transaction(statements);
    notifyLocalMutation();
    return updated;
  },

  async convertPropertyType(
    schema: ObjectTypeSchema,
    oldProp: PropertySchema,
    newProp: PropertySchema,
  ): Promise<ObjectTypeSchema> {
    const now = Date.now();
    const updated: ObjectTypeSchema = {
      ...schema,
      properties: schema.properties.map((p) => (p.id === newProp.id ? newProp : p)),
      updatedAt: now,
    };

    const rows = await dbClient.query<ObjectPropsRow>(
      'SELECT * FROM space_objects WHERE type_id = ?',
      [schema.id],
    );

    const statements: SqlStatement[] = [
      {
        sql: 'UPDATE object_types SET properties_json = ?, updated_at = ? WHERE id = ?',
        params: [JSON.stringify(updated.properties), updated.updatedAt, updated.id],
      },
      ...buildOutboxUpsertStmt('object_types', updated.id, typeToSyncRow(updated), now),
    ];

    const relationInvalidated =
      oldProp.type === 'relation' &&
      (newProp.type !== 'relation' ||
        (oldProp.config as { targetTypeId: string }).targetTypeId !==
          (newProp.config as { targetTypeId: string }).targetTypeId);

    if (relationInvalidated) {
      statements.push({
        sql: 'DELETE FROM object_relations WHERE property_id = ? AND source_object_id IN (SELECT id FROM space_objects WHERE type_id = ?)',
        params: [newProp.id, schema.id],
      });
    }

    for (const row of rows) {
      let props: Record<string, PropertyValue> = {};
      try {
        props = JSON.parse(row.properties_json) as Record<string, PropertyValue>;
      } catch {
        props = {};
      }
      if (newProp.id in props) {
        const coerced = coercePropertyValue(props[newProp.id], oldProp, newProp);
        if (coerced === null) {
          delete props[newProp.id];
        } else {
          props[newProp.id] = coerced;
        }
        const nextPropsJson = JSON.stringify(props);
        const syncRow: SyncSpaceObjectRow = {
          id: row.id,
          space_id: row.space_id,
          type_id: row.type_id,
          title: row.title,
          icon: row.icon ?? null,
          cover_image: row.cover_image ?? null,
          properties_json: nextPropsJson,
          plain_body: row.plain_body,
          is_archived: row.is_archived,
          created_at: row.created_at,
          updated_at: now,
        };
        statements.push({
          sql: 'UPDATE space_objects SET properties_json = ?, updated_at = ? WHERE id = ?',
          params: [nextPropsJson, now, row.id],
        });
        statements.push(...buildOutboxUpsertStmt('space_objects', row.id, syncRow, now));
      }
    }

    await dbClient.transaction(statements);
    notifyLocalMutation();
    return updated;
  },
};
