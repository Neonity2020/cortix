import { dbClient, type SqlStatement } from '@/db/client';
import { buildObjectListQuery } from '@/db/queryBuilder';
import { generateId } from '@/lib/utils';
import { validatePropertyValue } from '@/lib/validation';
import type {
  BacklinkReference,
  ObjectId,
  ObjectSummary,
  ObjectTypeId,
  ObjectTypeSchema,
  PropertyId,
  PropertyValue,
  SpaceObject,
} from '@/types/schema';
import type { FilterRule, SortRule } from '@/types/view';

interface SpaceObjectRow {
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

interface BacklinkRow extends SpaceObjectRow {
  property_id: string;
}

interface SummaryRow {
  id: string;
  type_id: string;
  title: string;
  icon: string | null;
}

function rowToObject(row: SpaceObjectRow): SpaceObject {
  let properties: Record<PropertyId, PropertyValue> = {};
  try {
    properties = JSON.parse(row.properties_json) as Record<PropertyId, PropertyValue>;
  } catch {
    properties = {};
  }
  return {
    id: row.id,
    spaceId: row.space_id,
    typeId: row.type_id,
    title: row.title,
    icon: row.icon ?? undefined,
    coverImage: row.cover_image ?? undefined,
    properties,
    plainBody: row.plain_body,
    isArchived: row.is_archived === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function collectRelationStatements(
  sourceObjectId: ObjectId,
  schema: ObjectTypeSchema | undefined,
  properties: Record<PropertyId, PropertyValue>,
): SqlStatement[] {
  if (!schema) return [];
  const relationProps = schema.properties.filter((p) => p.type === 'relation');
  if (relationProps.length === 0) return [];

  const statements: SqlStatement[] = [];
  for (const prop of relationProps) {
    statements.push({
      sql: 'DELETE FROM object_relations WHERE source_object_id = ? AND property_id = ?',
      params: [sourceObjectId, prop.id],
    });
    const raw = properties[prop.id];
    if (Array.isArray(raw)) {
      const uniqueTargets = Array.from(new Set(raw.filter(Boolean)));
      for (const targetId of uniqueTargets) {
        statements.push({
          sql: 'INSERT OR IGNORE INTO object_relations (source_object_id, property_id, target_object_id) VALUES (?, ?, ?)',
          params: [sourceObjectId, prop.id, targetId],
        });
      }
    }
  }
  return statements;
}

export interface QueryObjectsParams {
  typeId: ObjectTypeId;
  schema: ObjectTypeSchema;
  filters?: FilterRule[];
  filterConjunction?: 'and' | 'or';
  sorts?: SortRule[];
  search?: string;
  includeArchived?: boolean;
}

export const objectRepo = {
  async queryObjects(
    params: QueryObjectsParams,
  ): Promise<{ objects: SpaceObject[]; durationMs: number }> {
    const start = performance.now();
    const { sql, params: sqlParams } = buildObjectListQuery(params);
    const rows = await dbClient.query<SpaceObjectRow>(sql, sqlParams);
    const objects = rows.map(rowToObject);
    const durationMs = Math.round((performance.now() - start) * 100) / 100;
    return { objects, durationMs };
  },

  async getObjectById(id: ObjectId): Promise<SpaceObject | null> {
    const rows = await dbClient.query<SpaceObjectRow>(
      'SELECT * FROM space_objects WHERE id = ?',
      [id],
    );
    return rows[0] ? rowToObject(rows[0]) : null;
  },

  async createObject(
    input: {
      id?: ObjectId;
      spaceId: string;
      typeId: ObjectTypeId;
      title: string;
      icon?: string;
      coverImage?: string;
      properties?: Record<PropertyId, PropertyValue>;
      plainBody?: string;
    },
    schema?: ObjectTypeSchema,
  ): Promise<SpaceObject> {
    const now = Date.now();
    const obj: SpaceObject = {
      id: input.id ?? generateId('obj'),
      spaceId: input.spaceId,
      typeId: input.typeId,
      title: input.title,
      icon: input.icon ?? schema?.icon,
      coverImage: input.coverImage,
      properties: input.properties ?? {},
      plainBody: input.plainBody ?? '',
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    };

    const statements: SqlStatement[] = [
      {
        sql: `INSERT INTO space_objects
          (id, space_id, type_id, title, icon, cover_image, properties_json, plain_body, is_archived, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
        params: [
          obj.id,
          obj.spaceId,
          obj.typeId,
          obj.title,
          obj.icon ?? null,
          obj.coverImage ?? null,
          JSON.stringify(obj.properties),
          obj.plainBody,
          obj.createdAt,
          obj.updatedAt,
        ],
      },
      ...collectRelationStatements(obj.id, schema, obj.properties),
    ];

    await dbClient.transaction(statements);
    return obj;
  },

  async updateObject(
    obj: SpaceObject,
    schema?: ObjectTypeSchema,
  ): Promise<SpaceObject> {
    const updated: SpaceObject = {
      ...obj,
      updatedAt: Date.now(),
    };

    const statements: SqlStatement[] = [
      {
        sql: `UPDATE space_objects
          SET title = ?, icon = ?, cover_image = ?, properties_json = ?, plain_body = ?, is_archived = ?, updated_at = ?
          WHERE id = ?`,
        params: [
          updated.title,
          updated.icon ?? null,
          updated.coverImage ?? null,
          JSON.stringify(updated.properties),
          updated.plainBody,
          updated.isArchived ? 1 : 0,
          updated.updatedAt,
          updated.id,
        ],
      },
      ...collectRelationStatements(updated.id, schema, updated.properties),
    ];

    await dbClient.transaction(statements);
    return updated;
  },

  async updateObjectTitle(objectId: ObjectId, title: string): Promise<number> {
    const updatedAt = Date.now();
    await dbClient.exec(
      'UPDATE space_objects SET title = ?, updated_at = ? WHERE id = ?',
      [title, updatedAt, objectId],
    );
    return updatedAt;
  },

  async updateObjectProperty(
    objectId: ObjectId,
    propertyId: PropertyId,
    rawValue: PropertyValue,
    schema: ObjectTypeSchema,
  ): Promise<SpaceObject> {
    const existing = await this.getObjectById(objectId);
    if (!existing) {
      throw new Error(`Object not found: ${objectId}`);
    }

    const propSchema = schema.properties.find((p) => p.id === propertyId);
    if (!propSchema) {
      throw new Error(`Property not found in schema: ${propertyId}`);
    }

    const validated = validatePropertyValue(rawValue, propSchema);
    if (!validated.success) {
      throw new Error(validated.error);
    }

    const nextProps = { ...existing.properties };
    if (
      validated.value === null ||
      (Array.isArray(validated.value) && validated.value.length === 0)
    ) {
      delete nextProps[propertyId];
    } else {
      nextProps[propertyId] = validated.value;
    }

    const updatedAt = Date.now();
    const statements: SqlStatement[] = [
      {
        sql: 'UPDATE space_objects SET properties_json = ?, updated_at = ? WHERE id = ?',
        params: [JSON.stringify(nextProps), updatedAt, objectId],
      },
    ];

    if (propSchema.type === 'relation') {
      statements.push({
        sql: 'DELETE FROM object_relations WHERE source_object_id = ? AND property_id = ?',
        params: [objectId, propertyId],
      });
      if (Array.isArray(validated.value)) {
        for (const targetId of validated.value) {
          statements.push({
            sql: 'INSERT OR IGNORE INTO object_relations (source_object_id, property_id, target_object_id) VALUES (?, ?, ?)',
            params: [objectId, propertyId, targetId],
          });
        }
      }
    }

    await dbClient.transaction(statements);

    return {
      ...existing,
      properties: nextProps,
      updatedAt,
    };
  },

  async deleteObject(objectId: ObjectId): Promise<void> {
    // Also clean dangling target references inside any source object's properties_json
    const incomingRows = await dbClient.query<{
      source_object_id: string;
      property_id: string;
      properties_json: string;
    }>(
      `SELECT r.source_object_id, r.property_id, o.properties_json
       FROM object_relations r
       JOIN space_objects o ON o.id = r.source_object_id
       WHERE r.target_object_id = ?`,
      [objectId],
    );

    const statements: SqlStatement[] = [];
    const bySource = new Map<string, { props: Record<string, PropertyValue>; propIds: string[] }>();

    for (const row of incomingRows) {
      let entry = bySource.get(row.source_object_id);
      if (!entry) {
        let props: Record<string, PropertyValue> = {};
        try {
          props = JSON.parse(row.properties_json) as Record<string, PropertyValue>;
        } catch {
          props = {};
        }
        entry = { props, propIds: [] };
        bySource.set(row.source_object_id, entry);
      }
      entry.propIds.push(row.property_id);
    }

    for (const [sourceId, entry] of bySource.entries()) {
      for (const propId of entry.propIds) {
        const val = entry.props[propId];
        if (Array.isArray(val)) {
          const filtered = val.filter((id) => id !== objectId);
          if (filtered.length > 0) {
            entry.props[propId] = filtered;
          } else {
            delete entry.props[propId];
          }
        }
      }
      statements.push({
        sql: 'UPDATE space_objects SET properties_json = ? WHERE id = ?',
        params: [JSON.stringify(entry.props), sourceId],
      });
    }

    statements.push({
      sql: 'DELETE FROM space_objects WHERE id = ?',
      params: [objectId],
    });

    await dbClient.transaction(statements);
  },

  async getReferencedBy(
    targetObjectId: ObjectId,
    typesById: Record<ObjectTypeId, ObjectTypeSchema>,
  ): Promise<BacklinkReference[]> {
    const rows = await dbClient.query<BacklinkRow>(
      `SELECT o.*, r.property_id
       FROM object_relations r
       JOIN space_objects o ON o.id = r.source_object_id
       WHERE r.target_object_id = ? AND o.is_archived = 0
       ORDER BY o.updated_at DESC`,
      [targetObjectId],
    );

    return rows.map((row) => {
      const sourceObj = rowToObject(row);
      const sourceType = typesById[sourceObj.typeId];
      const prop = sourceType?.properties.find((p) => p.id === row.property_id);
      return {
        sourceObject: sourceObj,
        sourceTypeId: sourceObj.typeId,
        propertyId: row.property_id,
        propertyName: prop?.name ?? row.property_id,
      };
    });
  },

  async searchByType(
    typeId: ObjectTypeId,
    query: string,
    limit = 40,
  ): Promise<ObjectSummary[]> {
    const trimmed = query.trim().toLowerCase();
    const rows = trimmed
      ? await dbClient.query<SummaryRow>(
          `SELECT id, type_id, title, icon FROM space_objects
           WHERE type_id = ? AND is_archived = 0 AND LOWER(title) LIKE ?
           ORDER BY updated_at DESC LIMIT ?`,
          [typeId, `%${trimmed}%`, limit],
        )
      : await dbClient.query<SummaryRow>(
          `SELECT id, type_id, title, icon FROM space_objects
           WHERE type_id = ? AND is_archived = 0
           ORDER BY updated_at DESC LIMIT ?`,
          [typeId, limit],
        );

    return rows.map((r) => ({
      id: r.id,
      typeId: r.type_id,
      title: r.title,
      icon: r.icon ?? undefined,
    }));
  },

  async getAllSummaries(): Promise<ObjectSummary[]> {
    const rows = await dbClient.query<SummaryRow>(
      'SELECT id, type_id, title, icon FROM space_objects WHERE is_archived = 0',
    );
    return rows.map((r) => ({
      id: r.id,
      typeId: r.type_id,
      title: r.title,
      icon: r.icon ?? undefined,
    }));
  },
};
