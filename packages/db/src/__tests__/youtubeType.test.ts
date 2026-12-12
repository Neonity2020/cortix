import { describe, expect, it } from 'vitest';
import {
  YOUTUBE_CHANNEL_PROP_ID,
  YOUTUBE_DURATION_PROP_ID,
  YOUTUBE_FAVORITE_PROP_ID,
  YOUTUBE_PUBLISHED_PROP_ID,
  YOUTUBE_STATUS_PROP_ID,
  YOUTUBE_TAGS_PROP_ID,
  YOUTUBE_TYPE_ID,
  YOUTUBE_URL_PROP_ID,
} from '@cortix/core';
import { buildYouTubeTypeSchema } from '../migrations';
import { buildObjectListQuery } from '../queryBuilder';

describe('buildYouTubeTypeSchema', () => {
  it('constructs the built-in YouTube type schema with expected properties', () => {
    const schema = buildYouTubeTypeSchema(1000);
    expect(schema.id).toBe(YOUTUBE_TYPE_ID);
    expect(schema.name).toBe('YouTube');
    expect(schema.pluralName).toBe('YouTube');
    expect(schema.icon).toBe('Youtube');
    expect(schema.color).toBe('#DC2626');
    expect(schema.isSystem).toBe(false);

    const byId = new Map(schema.properties.map((p) => [p.id, p]));
    expect(byId.get(YOUTUBE_URL_PROP_ID)?.type).toBe('url');
    expect(byId.get(YOUTUBE_URL_PROP_ID)?.isVisibleInCard).toBe(false);
    expect(byId.get(YOUTUBE_CHANNEL_PROP_ID)?.type).toBe('text');
    expect(byId.get(YOUTUBE_STATUS_PROP_ID)?.type).toBe('select');
    expect(byId.get(YOUTUBE_DURATION_PROP_ID)?.type).toBe('text');
    expect(byId.get(YOUTUBE_PUBLISHED_PROP_ID)?.type).toBe('date');
    expect(byId.get(YOUTUBE_TAGS_PROP_ID)?.type).toBe('relation');
    expect(byId.get(YOUTUBE_FAVORITE_PROP_ID)?.type).toBe('checkbox');
  });

  it('builds SQL filters and sorts on YouTube status and channel properties', () => {
    const schema = buildYouTubeTypeSchema(1000);
    const built = buildObjectListQuery({
      typeId: YOUTUBE_TYPE_ID,
      schema,
      filters: [
        {
          id: 'flt_status',
          propertyId: YOUTUBE_STATUS_PROP_ID,
          operator: 'eq',
          value: 'opt_yt_watched',
        },
        {
          id: 'flt_channel',
          propertyId: YOUTUBE_CHANNEL_PROP_ID,
          operator: 'contains',
          value: '3blue',
        },
      ],
      sorts: [{ propertyId: YOUTUBE_CHANNEL_PROP_ID, direction: 'asc' }],
    });

    expect(built.sql).toContain('o.type_id = ?');
    expect(built.sql).toContain(`json_extract(o.properties_json, '$."${YOUTUBE_STATUS_PROP_ID}"') = ?`);
    expect(built.sql).toContain(
      `LOWER(COALESCE(CAST(json_extract(o.properties_json, '$."${YOUTUBE_CHANNEL_PROP_ID}"') AS TEXT), '')) LIKE ?`,
    );
    expect(built.sql).toContain(
      `LOWER(CAST(json_extract(o.properties_json, '$."${YOUTUBE_CHANNEL_PROP_ID}"') AS TEXT)) ASC`,
    );
    expect(built.params).toEqual([YOUTUBE_TYPE_ID, 'opt_yt_watched', '%3blue%']);
  });
});
