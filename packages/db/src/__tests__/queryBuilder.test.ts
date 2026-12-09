import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { buildObjectListQuery } from '../queryBuilder';
import { SCHEMA_SQL } from '../schemaSql';
import type { ObjectTypeSchema } from '@cortix/core';

const bookSchema: ObjectTypeSchema = {
  id: 'type_book',
  spaceId: 'space_default',
  name: 'Book',
  pluralName: 'Books',
  icon: 'BookOpen',
  color: '#D97706',
  createdAt: 1,
  updatedAt: 1,
  properties: [
    { id: 'prop_rating', name: 'Rating', type: 'number', config: { format: 'decimal', precision: 1 } },
    {
      id: 'prop_status',
      name: 'Status',
      type: 'select',
      config: {
        options: [
          { id: 'opt_want', label: 'Want', color: 'gray' },
          { id: 'opt_reading', label: 'Reading', color: 'amber' },
          { id: 'opt_done', label: 'Done', color: 'green' },
        ],
      },
    },
    { id: 'prop_pub', name: 'Published', type: 'date', config: {} },
    { id: 'prop_topics', name: 'Topics', type: 'multi_select', config: { options: [] } },
    { id: 'prop_fav', name: 'Favorite', type: 'checkbox', config: {} },
    { id: 'prop_notes', name: 'Notes', type: 'text', config: {} },
    { id: 'prop_url', name: 'Website', type: 'url', config: {} },
    {
      id: 'prop_author',
      name: 'Author',
      type: 'relation',
      config: { targetTypeId: 'type_person', allowMultiple: true },
    },
  ],
};

describe('buildObjectListQuery + SQLite execution', () => {
  it('rejects unsafe property IDs to prevent SQL injection', () => {
    const maliciousSchema: ObjectTypeSchema = {
      ...bookSchema,
      properties: [
        { id: "bad') OR 1=1--", name: 'Bad', type: 'text', config: {} },
      ],
    };
    expect(() =>
      buildObjectListQuery({
        typeId: 'type_book',
        schema: maliciousSchema,
        filters: [{ id: 'f1', propertyId: "bad') OR 1=1--", operator: 'eq', value: 'x' }],
      }),
    ).toThrow(/Unsafe property ID/);
  });

  it('executes SPEC Acceptance Criterion 2 filters (status = Reading AND rating >= 4) & sort (published DESC) on real SQLite', () => {
    const db = new DatabaseSync(':memory:');
    db.exec(SCHEMA_SQL);

    db.prepare(
      'INSERT INTO object_types (id, space_id, name, plural_name, icon, color, properties_json, is_system, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1, 1)',
    ).run(
      bookSchema.id,
      bookSchema.spaceId,
      bookSchema.name,
      bookSchema.pluralName,
      bookSchema.icon,
      bookSchema.color,
      JSON.stringify(bookSchema.properties),
    );

    const insertObj = db.prepare(
      'INSERT INTO space_objects (id, space_id, type_id, title, properties_json, plain_body, is_archived, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)',
    );

    insertObj.run(
      'b1',
      'space_default',
      'type_book',
      'Old High Rated Reading',
      JSON.stringify({ prop_status: 'opt_reading', prop_rating: 4.5, prop_pub: '2018-03-01', prop_topics: ['t1'], prop_url: 'https://capacities.io/' }),
      '',
      10,
      10,
    );
    insertObj.run(
      'b2',
      'space_default',
      'type_book',
      'New High Rated Reading',
      JSON.stringify({ prop_status: 'opt_reading', prop_rating: 4.0, prop_pub: '2024-06-15', prop_topics: ['t2'], prop_url: 'https://alpha.example.com/' }),
      '',
      11,
      11,
    );
    insertObj.run(
      'b3',
      'space_default',
      'type_book',
      'Low Rated Reading',
      JSON.stringify({ prop_status: 'opt_reading', prop_rating: 3.5, prop_pub: '2025-01-01' }),
      '',
      12,
      12,
    );
    insertObj.run(
      'b4',
      'space_default',
      'type_book',
      'Finished High Rated',
      JSON.stringify({ prop_status: 'opt_done', prop_rating: 5.0, prop_pub: '2025-02-01' }),
      '',
      13,
      13,
    );

    const { sql, params } = buildObjectListQuery({
      typeId: 'type_book',
      schema: bookSchema,
      filterConjunction: 'and',
      filters: [
        { id: 'f1', propertyId: 'prop_status', operator: 'eq', value: 'opt_reading' },
        { id: 'f2', propertyId: 'prop_rating', operator: 'gte', value: 4 },
      ],
      sorts: [{ propertyId: 'prop_pub', direction: 'desc' }],
    });

    const rows = db.prepare(sql).all(...params) as { id: string; title: string }[];
    expect(rows.map((r) => r.id)).toEqual(['b2', 'b1']);

    // Also verify multi_select contains
    const multiQuery = buildObjectListQuery({
      typeId: 'type_book',
      schema: bookSchema,
      filters: [{ id: 'f3', propertyId: 'prop_topics', operator: 'contains', value: 't1' }],
    });
    const multiRows = db.prepare(multiQuery.sql).all(...multiQuery.params) as { id: string }[];
    expect(multiRows.map((r) => r.id)).toEqual(['b1']);

    // Also verify url contains & sort
    const urlQuery = buildObjectListQuery({
      typeId: 'type_book',
      schema: bookSchema,
      filters: [{ id: 'f4', propertyId: 'prop_url', operator: 'contains', value: 'capacities' }],
      sorts: [{ propertyId: 'prop_url', direction: 'asc' }],
    });
    const urlRows = db.prepare(urlQuery.sql).all(...urlQuery.params) as { id: string }[];
    expect(urlRows.map((r) => r.id)).toEqual(['b1']);
  });

  it('handles 1,000 objects filtering and sorting cleanly under 50ms', () => {
    const db = new DatabaseSync(':memory:');
    db.exec(SCHEMA_SQL);
    db.prepare(
      'INSERT INTO object_types (id, space_id, name, plural_name, icon, color, properties_json, is_system, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1, 1)',
    ).run(
      bookSchema.id,
      bookSchema.spaceId,
      bookSchema.name,
      bookSchema.pluralName,
      bookSchema.icon,
      bookSchema.color,
      JSON.stringify(bookSchema.properties),
    );

    const insertObj = db.prepare(
      'INSERT INTO space_objects (id, space_id, type_id, title, properties_json, plain_body, is_archived, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)',
    );
    db.exec('BEGIN');
    for (let i = 0; i < 1000; i++) {
      const status = i % 3 === 0 ? 'opt_reading' : 'opt_done';
      const rating = ((i % 50) / 10) + 0.5;
      const year = 2010 + (i % 15);
      insertObj.run(
        `obj_${i}`,
        'space_default',
        'type_book',
        `Book ${i}`,
        JSON.stringify({
          prop_status: status,
          prop_rating: rating,
          prop_pub: `${year}-05-10`,
        }),
        '',
        1000 + i,
        1000 + i,
      );
    }
    db.exec('COMMIT');

    const { sql, params } = buildObjectListQuery({
      typeId: 'type_book',
      schema: bookSchema,
      filterConjunction: 'and',
      filters: [
        { id: 'f1', propertyId: 'prop_status', operator: 'eq', value: 'opt_reading' },
        { id: 'f2', propertyId: 'prop_rating', operator: 'gte', value: 4 },
      ],
      sorts: [{ propertyId: 'prop_pub', direction: 'desc' }],
    });

    const start = performance.now();
    const rows = db.prepare(sql).all(...params) as { id: string }[];
    const elapsed = performance.now() - start;

    expect(rows.length).toBeGreaterThan(50);
    expect(elapsed).toBeLessThan(50);
  });
});
