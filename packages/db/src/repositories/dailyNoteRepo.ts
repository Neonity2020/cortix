import { dbClient } from '../client';
import { DEFAULT_SPACE_ID } from '../migrations';
import { objectRepo } from './objectRepo';
import {
  DAILY_NOTE_DATE_PROP_ID,
  DAILY_NOTE_TYPE_ID,
  dailyNoteIdForDate,
  dateKeyFromDailyNoteId,
  getLocalDayRangeMs,
  isValidDateKey,
  type ObjectTypeSchema,
  type PropertyId,
  type PropertyValue,
  type SpaceObject,
} from '@cortix/core';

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

export function extractDailyNoteDateKey(obj: SpaceObject): string | null {
  const propVal = obj.properties[DAILY_NOTE_DATE_PROP_ID];
  if (typeof propVal === 'string') {
    const dayPart = propVal.slice(0, 10);
    if (isValidDateKey(dayPart)) return dayPart;
  }
  const fromId = dateKeyFromDailyNoteId(obj.id);
  if (fromId) return fromId;
  if (isValidDateKey(obj.title)) return obj.title;
  return null;
}

export const dailyNoteRepo = {
  async getDailyNoteByDate(dateKey: string): Promise<SpaceObject | null> {
    if (!isValidDateKey(dateKey)) return null;
    const id = dailyNoteIdForDate(dateKey);
    const byId = await objectRepo.getObjectById(id);
    if (byId && !byId.isArchived) return byId;

    const rows = await dbClient.query<SpaceObjectRow>(
      `SELECT * FROM space_objects
       WHERE type_id = ? AND is_archived = 0
         AND (json_extract(properties_json, '$.prop_daily_date') = ? OR title = ?)
       LIMIT 1`,
      [DAILY_NOTE_TYPE_ID, dateKey, dateKey],
    );
    return rows[0] ? rowToObject(rows[0]) : null;
  },

  async getOrCreateDailyNote(
    dateKey: string,
    schema: ObjectTypeSchema,
    initial?: {
      plainBody?: string;
      properties?: Record<PropertyId, PropertyValue>;
    },
  ): Promise<{ object: SpaceObject; created: boolean }> {
    const existing = await this.getDailyNoteByDate(dateKey);
    if (existing) {
      return { object: existing, created: false };
    }

    const id = dailyNoteIdForDate(dateKey);
    const created = await objectRepo.createObject(
      {
        id,
        spaceId: schema.spaceId || DEFAULT_SPACE_ID,
        typeId: DAILY_NOTE_TYPE_ID,
        title: dateKey,
        icon: schema.icon || 'Calendar',
        properties: {
          [DAILY_NOTE_DATE_PROP_ID]: dateKey,
          ...(initial?.properties ?? {}),
        },
        plainBody: initial?.plainBody ?? '',
      },
      schema,
    );
    return { object: created, created: true };
  },

  async listDailyNotes(limit = 60): Promise<SpaceObject[]> {
    const rows = await dbClient.query<SpaceObjectRow>(
      `SELECT * FROM space_objects
       WHERE type_id = ? AND is_archived = 0
       ORDER BY COALESCE(json_extract(properties_json, '$.prop_daily_date'), title) DESC, updated_at DESC
       LIMIT ?`,
      [DAILY_NOTE_TYPE_ID, limit],
    );
    return rows.map(rowToObject);
  },

  async listDailyNoteDateKeys(): Promise<string[]> {
    const rows = await dbClient.query<{
      id: string;
      title: string;
      date_prop: string | null;
      plain_body: string;
    }>(
      `SELECT id, title, json_extract(properties_json, '$.prop_daily_date') AS date_prop, plain_body
       FROM space_objects
       WHERE type_id = ? AND is_archived = 0`,
      [DAILY_NOTE_TYPE_ID],
    );

    const keys = new Set<string>();
    for (const row of rows) {
      const candidate =
        (typeof row.date_prop === 'string' && isValidDateKey(row.date_prop.slice(0, 10))
          ? row.date_prop.slice(0, 10)
          : null) ??
        dateKeyFromDailyNoteId(row.id) ??
        (isValidDateKey(row.title) ? row.title : null);
      if (candidate) keys.add(candidate);
    }
    return Array.from(keys).sort((a, b) => b.localeCompare(a));
  },

  async getActivityObjectsOnDate(
    dateKey: string,
    limit = 16,
  ): Promise<SpaceObject[]> {
    const range = getLocalDayRangeMs(dateKey);
    if (!range) return [];
    const rows = await dbClient.query<SpaceObjectRow>(
      `SELECT * FROM space_objects
       WHERE type_id != ? AND is_archived = 0
         AND ((created_at BETWEEN ? AND ?) OR (updated_at BETWEEN ? AND ?))
       ORDER BY updated_at DESC
       LIMIT ?`,
      [
        DAILY_NOTE_TYPE_ID,
        range.startMs,
        range.endMs,
        range.startMs,
        range.endMs,
        limit,
      ],
    );
    return rows.map(rowToObject);
  },
};
