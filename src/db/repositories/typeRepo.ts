import { dbClient, type SqlStatement } from '@/db/client';
import { coercePropertyValue } from '@/lib/validation';
import { generateId } from '@/lib/utils';
import type {
  ObjectTypeId,
  ObjectTypeSchema,
  PropertyId,
  PropertySchema,
  PropertyValue,
} from '@/types/schema';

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
  properties_json: string;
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
        sql: 'INSERT INTO collection_views (id, type_id, name, layout, config_json) VALUES (?, ?, ?, ?, ?)',
        params: [allViewId, schema.id, 'All', 'table', defaultViewConfig],
      },
      {
        sql: 'INSERT INTO collection_views (id, type_id, name, layout, config_json) VALUES (?, ?, ?, ?, ?)',
        params: [cardsViewId, schema.id, 'Cards', 'gallery', defaultViewConfig],
      },
    ]);

    return schema;
  },

  async updateType(schema: ObjectTypeSchema): Promise<ObjectTypeSchema> {
    const updated: ObjectTypeSchema = {
      ...schema,
      updatedAt: Date.now(),
    };
    await dbClient.exec(
      `UPDATE object_types
       SET name = ?, plural_name = ?, icon = ?, color = ?, description = ?, properties_json = ?, updated_at = ?
       WHERE id = ?`,
      [
        updated.name,
        updated.pluralName,
        updated.icon,
        updated.color,
        updated.description ?? null,
        JSON.stringify(updated.properties),
        updated.updatedAt,
        updated.id,
      ],
    );
    return updated;
  },

  async deleteType(typeId: ObjectTypeId): Promise<void> {
    const existing = await this.getTypeById(typeId);
    if (!existing) return;
    if (existing.isSystem) {
      throw new Error('System object types cannot be deleted');
    }
    await dbClient.exec('DELETE FROM object_types WHERE id = ?', [typeId]);
  },

  async removePropertyFromType(
    schema: ObjectTypeSchema,
    propertyId: PropertyId,
  ): Promise<ObjectTypeSchema> {
    const updated: ObjectTypeSchema = {
      ...schema,
      properties: schema.properties.filter((p) => p.id !== propertyId),
      updatedAt: Date.now(),
    };

    const rows = await dbClient.query<ObjectPropsRow>(
      'SELECT id, properties_json FROM space_objects WHERE type_id = ?',
      [schema.id],
    );

    const statements: SqlStatement[] = [
      {
        sql: 'UPDATE object_types SET properties_json = ?, updated_at = ? WHERE id = ?',
        params: [JSON.stringify(updated.properties), updated.updatedAt, updated.id],
      },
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
        statements.push({
          sql: 'UPDATE space_objects SET properties_json = ? WHERE id = ?',
          params: [JSON.stringify(props), row.id],
        });
      }
    }

    await dbClient.transaction(statements);
    return updated;
  },

  async convertPropertyType(
    schema: ObjectTypeSchema,
    oldProp: PropertySchema,
    newProp: PropertySchema,
  ): Promise<ObjectTypeSchema> {
    const updated: ObjectTypeSchema = {
      ...schema,
      properties: schema.properties.map((p) => (p.id === newProp.id ? newProp : p)),
      updatedAt: Date.now(),
    };

    const rows = await dbClient.query<ObjectPropsRow>(
      'SELECT id, properties_json FROM space_objects WHERE type_id = ?',
      [schema.id],
    );

    const statements: SqlStatement[] = [
      {
        sql: 'UPDATE object_types SET properties_json = ?, updated_at = ? WHERE id = ?',
        params: [JSON.stringify(updated.properties), updated.updatedAt, updated.id],
      },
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
        statements.push({
          sql: 'UPDATE space_objects SET properties_json = ? WHERE id = ?',
          params: [JSON.stringify(props), row.id],
        });
      }
    }

    await dbClient.transaction(statements);
    return updated;
  },
};
