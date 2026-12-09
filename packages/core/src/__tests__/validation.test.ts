import { describe, expect, it } from 'vitest';
import { formatUrlDisplay, normalizeUrl } from '../utils';
import { coercePropertyValue, validatePropertyValue } from '../validation';
import type { PropertySchema } from '../types/schema';

describe('validatePropertyValue', () => {
  it('validates all 7 property types accurately', () => {
    const textProp: PropertySchema<'text'> = {
      id: 'p_text',
      name: 'Notes',
      type: 'text',
      config: {},
    };
    expect(validatePropertyValue('hello', textProp)).toEqual({
      success: true,
      value: 'hello',
    });
    expect(validatePropertyValue('', textProp)).toEqual({
      success: true,
      value: null,
    });

    const numProp: PropertySchema<'number'> = {
      id: 'p_num',
      name: 'Rating',
      type: 'number',
      config: { format: 'decimal', precision: 1 },
    };
    expect(validatePropertyValue(4.5, numProp)).toEqual({
      success: true,
      value: 4.5,
    });
    expect(validatePropertyValue('bad' as unknown as number, numProp).success).toBe(false);

    const dateProp: PropertySchema<'date'> = {
      id: 'p_date',
      name: 'Published',
      type: 'date',
      config: {},
    };
    expect(validatePropertyValue('2026-12-09', dateProp)).toEqual({
      success: true,
      value: '2026-12-09',
    });

    const boolProp: PropertySchema<'checkbox'> = {
      id: 'p_bool',
      name: 'Done',
      type: 'checkbox',
      config: {},
    };
    expect(validatePropertyValue(true, boolProp)).toEqual({
      success: true,
      value: true,
    });

    const selectProp: PropertySchema<'select'> = {
      id: 'p_sel',
      name: 'Status',
      type: 'select',
      config: { options: [{ id: 'opt_1', label: 'Reading', color: 'amber' }] },
    };
    expect(validatePropertyValue('opt_1', selectProp)).toEqual({
      success: true,
      value: 'opt_1',
    });

    const multiProp: PropertySchema<'multi_select'> = {
      id: 'p_multi',
      name: 'Topics',
      type: 'multi_select',
      config: { options: [] },
    };
    expect(validatePropertyValue(['opt_1', 'opt_1', 'opt_2'], multiProp)).toEqual({
      success: true,
      value: ['opt_1', 'opt_2'],
    });

    const singleRelProp: PropertySchema<'relation'> = {
      id: 'p_rel',
      name: 'Author',
      type: 'relation',
      config: { targetTypeId: 'type_person', allowMultiple: false },
    };
    expect(validatePropertyValue(['obj_1', 'obj_2'], singleRelProp)).toEqual({
      success: true,
      value: ['obj_1'],
    });
  });
});

describe('coercePropertyValue', () => {
  const textProp: PropertySchema<'text'> = {
    id: 'p1',
    name: 'Field',
    type: 'text',
    config: {},
  };
  const numProp: PropertySchema<'number'> = {
    id: 'p1',
    name: 'Field',
    type: 'number',
    config: {},
  };
  const selectProp: PropertySchema<'select'> = {
    id: 'p1',
    name: 'Field',
    type: 'select',
    config: { options: [] },
  };
  const multiProp: PropertySchema<'multi_select'> = {
    id: 'p1',
    name: 'Field',
    type: 'multi_select',
    config: { options: [] },
  };

  it('safely converts numeric strings to numbers and resets invalid strings to null', () => {
    expect(coercePropertyValue('42.5', textProp, numProp)).toBe(42.5);
    expect(coercePropertyValue('not-a-number', textProp, numProp)).toBeNull();
  });

  it('converts between select and multi_select without data loss on first item', () => {
    expect(coercePropertyValue('opt_a', selectProp, multiProp)).toEqual(['opt_a']);
    expect(coercePropertyValue(['opt_a', 'opt_b'], multiProp, selectProp)).toBe('opt_a');
  });

  it('resets incompatible relation values to null when switching types', () => {
    const relProp: PropertySchema<'relation'> = {
      id: 'p1',
      name: 'Field',
      type: 'relation',
      config: { targetTypeId: 'type_person', allowMultiple: true },
    };
    expect(coercePropertyValue('hello', textProp, relProp)).toBeNull();
  });

  it('normalizes and validates url properties and rejects unsafe schemes', () => {
    expect(normalizeUrl('capacities.io')).toBe('https://capacities.io/');
    expect(normalizeUrl('http://localhost:5173/docs')).toBe('http://localhost:5173/docs');
    expect(normalizeUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeUrl('not a url')).toBeNull();
    expect(formatUrlDisplay('https://capacities.io/')).toBe('capacities.io');

    const urlProp: PropertySchema<'url'> = {
      id: 'p_url',
      name: 'Website',
      type: 'url',
      config: {},
    };
    expect(validatePropertyValue('capacities.io', urlProp)).toEqual({
      success: true,
      value: 'https://capacities.io/',
    });
    expect(validatePropertyValue('', urlProp)).toEqual({
      success: true,
      value: null,
    });
    expect(validatePropertyValue('javascript:alert(1)', urlProp).success).toBe(false);
    expect(coercePropertyValue('capacities.io', textProp, urlProp)).toBe(
      'https://capacities.io/',
    );
    expect(coercePropertyValue('javascript:alert(1)', textProp, urlProp)).toBeNull();
  });
});
