import { describe, expect, it } from 'vitest';
import { BOOK_COVER_PROPERTY, withBookCoverProperty } from '../migrations';
import { getOperatorsForPropertyType } from '../queryBuilder';
import type { PropertySchema } from '@cortix/core';

const authorProp: PropertySchema<'relation'> = {
  id: 'prop_book_author',
  name: 'Author',
  type: 'relation',
  isVisibleInCard: true,
  config: { targetTypeId: 'type_person', allowMultiple: true },
};

describe('withBookCoverProperty', () => {
  it('prepends the Cover image property when missing (upgraded databases)', () => {
    const next = withBookCoverProperty([authorProp]);
    expect(next).toHaveLength(2);
    expect(next[0]).toEqual(BOOK_COVER_PROPERTY);
    expect(next[0]!.type).toBe('image');
    expect(next[0]!.name).toBe('Cover');
    expect(next[1]).toBe(authorProp);
  });

  it('returns the original array unchanged when Cover already exists (idempotent)', () => {
    const existing = [BOOK_COVER_PROPERTY, authorProp];
    expect(withBookCoverProperty(existing)).toBe(existing);
  });

  it('does not duplicate when a property with the cover id exists under another shape', () => {
    const existing: PropertySchema[] = [{ ...BOOK_COVER_PROPERTY, name: 'Cover (old)' }];
    expect(withBookCoverProperty(existing)).toBe(existing);
  });
});

describe('getOperatorsForPropertyType image', () => {
  it('only offers empty / not-empty filters for image properties', () => {
    expect(getOperatorsForPropertyType('image')).toEqual([
      { value: 'is_empty', label: 'Is empty' },
      { value: 'is_not_empty', label: 'Is not empty' },
    ]);
  });
});
