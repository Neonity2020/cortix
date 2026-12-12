import { describe, expect, it } from 'vitest';
import {
  BOOK_COVER_PROPERTY,
  BOOK_PDF_PROPERTY,
  withBookPdfProperty,
} from '../migrations';
import { buildObjectListQuery, getOperatorsForPropertyType } from '../queryBuilder';
import type { ObjectTypeSchema, PropertySchema } from '@cortix/core';

const authorProp: PropertySchema<'relation'> = {
  id: 'prop_book_author',
  name: 'Author',
  type: 'relation',
  isVisibleInCard: true,
  config: { targetTypeId: 'type_person', allowMultiple: true },
};

describe('withBookPdfProperty', () => {
  it('inserts the PDF property right after Cover when Cover exists', () => {
    const next = withBookPdfProperty([BOOK_COVER_PROPERTY, authorProp]);
    expect(next).toHaveLength(3);
    expect(next[0]).toBe(BOOK_COVER_PROPERTY);
    expect(next[1]).toEqual(BOOK_PDF_PROPERTY);
    expect(next[1]!.type).toBe('pdf');
    expect(next[1]!.name).toBe('PDF');
    expect(next[2]).toBe(authorProp);
  });

  it('prepends the PDF property when Cover is absent', () => {
    const next = withBookPdfProperty([authorProp]);
    expect(next).toHaveLength(2);
    expect(next[0]).toEqual(BOOK_PDF_PROPERTY);
    expect(next[1]).toBe(authorProp);
  });

  it('returns the original array unchanged when PDF already exists (idempotent)', () => {
    const existing = [BOOK_COVER_PROPERTY, BOOK_PDF_PROPERTY, authorProp];
    expect(withBookPdfProperty(existing)).toBe(existing);
  });

  it('does not duplicate when a property with the pdf id exists under another shape', () => {
    const existing: PropertySchema[] = [
      BOOK_COVER_PROPERTY,
      { ...BOOK_PDF_PROPERTY, name: 'Book PDF' },
      authorProp,
    ];
    expect(withBookPdfProperty(existing)).toBe(existing);
  });
});

describe('getOperatorsForPropertyType pdf', () => {
  it('only offers empty / not-empty filters for pdf properties', () => {
    expect(getOperatorsForPropertyType('pdf')).toEqual([
      { value: 'is_empty', label: 'Is empty' },
      { value: 'is_not_empty', label: 'Is not empty' },
    ]);
  });
});

describe('buildObjectListQuery pdf', () => {
  const schema: ObjectTypeSchema = {
    id: 'type_book',
    spaceId: 'space_default',
    name: 'Book',
    pluralName: 'Books',
    icon: 'BookOpen',
    color: '#D97706',
    properties: [BOOK_COVER_PROPERTY, BOOK_PDF_PROPERTY, authorProp],
    createdAt: 1,
    updatedAt: 1,
  };

  it('builds SQL filters and sorts for pdf properties', () => {
    const notEmptyQuery = buildObjectListQuery({
      typeId: 'type_book',
      schema,
      filters: [{ id: 'f1', propertyId: BOOK_PDF_PROPERTY.id, operator: 'is_not_empty', value: '' }],
      sorts: [{ propertyId: BOOK_PDF_PROPERTY.id, direction: 'asc' }],
    });
    expect(notEmptyQuery.sql).toContain(`json_extract(o.properties_json, '$."prop_book_pdf"') IS NOT NULL`);
    expect(notEmptyQuery.sql).toContain(
      `LOWER(CAST(json_extract(o.properties_json, '$."prop_book_pdf"') AS TEXT)) ASC`,
    );

    const emptyQuery = buildObjectListQuery({
      typeId: 'type_book',
      schema,
      filters: [{ id: 'f2', propertyId: BOOK_PDF_PROPERTY.id, operator: 'is_empty', value: '' }],
    });
    expect(emptyQuery.sql).toContain(`json_extract(o.properties_json, '$."prop_book_pdf"') IS NULL`);
  });
});
