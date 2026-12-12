import type { ObjectTypeSchema, PropertySchema, PropertyType } from '@cortix/core';
import type { FilterOperator, FilterRule, SortRule } from '@cortix/core';

const SAFE_PROPERTY_ID_RE = /^[a-zA-Z0-9_-]+$/;

export interface BuildObjectQueryParams {
  typeId: string;
  schema: ObjectTypeSchema;
  filters?: FilterRule[];
  filterConjunction?: 'and' | 'or';
  sorts?: SortRule[];
  search?: string;
  includeArchived?: boolean;
}

export interface BuiltSqlQuery {
  sql: string;
  params: (string | number)[];
}

function assertSafePropertyId(propertyId: string): string {
  if (!SAFE_PROPERTY_ID_RE.test(propertyId)) {
    throw new Error(`Unsafe property ID in query: "${propertyId}"`);
  }
  return propertyId;
}

function jsonPathFor(propertyId: string): string {
  assertSafePropertyId(propertyId);
  return `$."${propertyId}"`;
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

function buildFilterClause(
  rule: FilterRule,
  schema: ObjectTypeSchema,
  params: (string | number)[],
): string | null {
  const { propertyId, operator, value } = rule;

  if (propertyId === 'title') {
    return buildTextClause('o.title', operator, value, params);
  }
  if (propertyId === 'createdAt') {
    return buildNumericClause('o.created_at', operator, value, params);
  }
  if (propertyId === 'updatedAt') {
    return buildNumericClause('o.updated_at', operator, value, params);
  }

  const propSchema = schema.properties.find((p) => p.id === propertyId);
  if (!propSchema) return null;

  const jsonPath = jsonPathFor(propSchema.id);
  const extractExpr = `json_extract(o.properties_json, '${jsonPath}')`;

  switch (propSchema.type) {
    case 'text':
    case 'url':
    case 'image':
    case 'pdf':
      return buildTextClause(extractExpr, operator, value, params);
    case 'number':
      return buildNumericClause(extractExpr, operator, value, params);
    case 'date':
      return buildDateClause(extractExpr, operator, value, params);
    case 'checkbox':
      return buildCheckboxClause(extractExpr, operator, value, params);
    case 'select':
      return buildSelectClause(extractExpr, operator, value, params);
    case 'multi_select':
    case 'relation':
      return buildArrayClause(jsonPath, extractExpr, operator, value, params);
  }
}

function buildTextClause(
  expr: string,
  operator: FilterOperator,
  value: unknown,
  params: (string | number)[],
): string | null {
  switch (operator) {
    case 'is_empty':
      return `(${expr} IS NULL OR TRIM(CAST(${expr} AS TEXT)) = '')`;
    case 'is_not_empty':
      return `(${expr} IS NOT NULL AND TRIM(CAST(${expr} AS TEXT)) != '')`;
    case 'eq': {
      const str = String(value ?? '');
      params.push(str.toLowerCase());
      return `LOWER(COALESCE(CAST(${expr} AS TEXT), '')) = ?`;
    }
    case 'neq': {
      const str = String(value ?? '');
      params.push(str.toLowerCase());
      return `LOWER(COALESCE(CAST(${expr} AS TEXT), '')) != ?`;
    }
    case 'contains': {
      const str = String(value ?? '').trim();
      if (!str) return null;
      params.push(`%${escapeLikePattern(str.toLowerCase())}%`);
      return `LOWER(COALESCE(CAST(${expr} AS TEXT), '')) LIKE ? ESCAPE '\\'`;
    }
    case 'not_contains': {
      const str = String(value ?? '').trim();
      if (!str) return null;
      params.push(`%${escapeLikePattern(str.toLowerCase())}%`);
      return `LOWER(COALESCE(CAST(${expr} AS TEXT), '')) NOT LIKE ? ESCAPE '\\'`;
    }
    default:
      return null;
  }
}

function buildNumericClause(
  expr: string,
  operator: FilterOperator,
  value: unknown,
  params: (string | number)[],
): string | null {
  if (operator === 'is_empty') {
    return `(${expr} IS NULL OR ${expr} = '')`;
  }
  if (operator === 'is_not_empty') {
    return `(${expr} IS NOT NULL AND ${expr} != '')`;
  }
  if (value === undefined || value === null || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;

  const numExpr = `CAST(${expr} AS REAL)`;
  const nonNull = `${expr} IS NOT NULL AND ${expr} != ''`;

  switch (operator) {
    case 'eq':
      params.push(num);
      return `(${nonNull} AND ${numExpr} = ?)`;
    case 'neq':
      params.push(num);
      return `(${expr} IS NULL OR ${numExpr} != ?)`;
    case 'gt':
      params.push(num);
      return `(${nonNull} AND ${numExpr} > ?)`;
    case 'gte':
      params.push(num);
      return `(${nonNull} AND ${numExpr} >= ?)`;
    case 'lt':
      params.push(num);
      return `(${nonNull} AND ${numExpr} < ?)`;
    case 'lte':
      params.push(num);
      return `(${nonNull} AND ${numExpr} <= ?)`;
    default:
      return null;
  }
}

function buildDateClause(
  expr: string,
  operator: FilterOperator,
  value: unknown,
  params: (string | number)[],
): string | null {
  if (operator === 'is_empty') {
    return `(${expr} IS NULL OR ${expr} = '')`;
  }
  if (operator === 'is_not_empty') {
    return `(${expr} IS NOT NULL AND ${expr} != '')`;
  }
  const str = String(value ?? '').trim();
  if (!str) return null;
  const datePrefix = str.slice(0, 10);
  const datePartExpr = `SUBSTR(CAST(${expr} AS TEXT), 1, 10)`;
  const nonNull = `${expr} IS NOT NULL AND ${expr} != ''`;

  switch (operator) {
    case 'eq':
      params.push(datePrefix);
      return `(${nonNull} AND ${datePartExpr} = ?)`;
    case 'neq':
      params.push(datePrefix);
      return `(${expr} IS NULL OR ${datePartExpr} != ?)`;
    case 'gt':
      params.push(datePrefix);
      return `(${nonNull} AND ${datePartExpr} > ?)`;
    case 'gte':
      params.push(datePrefix);
      return `(${nonNull} AND ${datePartExpr} >= ?)`;
    case 'lt':
      params.push(datePrefix);
      return `(${nonNull} AND ${datePartExpr} < ?)`;
    case 'lte':
      params.push(datePrefix);
      return `(${nonNull} AND ${datePartExpr} <= ?)`;
    default:
      return null;
  }
}

function buildCheckboxClause(
  expr: string,
  operator: FilterOperator,
  value: unknown,
  params: (string | number)[],
): string | null {
  if (operator === 'is_empty') {
    return `(${expr} IS NULL OR ${expr} = 0)`;
  }
  if (operator === 'is_not_empty') {
    return `(${expr} = 1)`;
  }
  const boolVal = value === true || value === 'true' || value === 1 ? 1 : 0;
  if (operator === 'eq') {
    params.push(boolVal);
    return `COALESCE(${expr}, 0) = ?`;
  }
  if (operator === 'neq') {
    params.push(boolVal);
    return `COALESCE(${expr}, 0) != ?`;
  }
  return null;
}

function buildSelectClause(
  expr: string,
  operator: FilterOperator,
  value: unknown,
  params: (string | number)[],
): string | null {
  if (operator === 'is_empty') {
    return `(${expr} IS NULL OR ${expr} = '')`;
  }
  if (operator === 'is_not_empty') {
    return `(${expr} IS NOT NULL AND ${expr} != '')`;
  }
  const optionId = String(value ?? '').trim();
  if (!optionId) return null;

  if (operator === 'eq' || operator === 'contains') {
    params.push(optionId);
    return `${expr} = ?`;
  }
  if (operator === 'neq' || operator === 'not_contains') {
    params.push(optionId);
    return `(${expr} IS NULL OR ${expr} != ?)`;
  }
  return null;
}

function buildArrayClause(
  jsonPath: string,
  extractExpr: string,
  operator: FilterOperator,
  value: unknown,
  params: (string | number)[],
): string | null {
  if (operator === 'is_empty') {
    return `(${extractExpr} IS NULL OR json_array_length(o.properties_json, '${jsonPath}') = 0)`;
  }
  if (operator === 'is_not_empty') {
    return `(${extractExpr} IS NOT NULL AND json_array_length(o.properties_json, '${jsonPath}') > 0)`;
  }

  const values = Array.isArray(value)
    ? value.map(String).filter(Boolean)
    : value
      ? [String(value)]
      : [];
  if (values.length === 0) return null;

  if (operator === 'contains' || operator === 'eq') {
    const placeholders = values.map(() => '?').join(', ');
    params.push(...values);
    return `EXISTS (SELECT 1 FROM json_each(o.properties_json, '${jsonPath}') WHERE json_each.value IN (${placeholders}))`;
  }
  if (operator === 'not_contains' || operator === 'neq') {
    const placeholders = values.map(() => '?').join(', ');
    params.push(...values);
    return `NOT EXISTS (SELECT 1 FROM json_each(o.properties_json, '${jsonPath}') WHERE json_each.value IN (${placeholders}))`;
  }
  return null;
}

function buildSortExpr(rule: SortRule, schema: ObjectTypeSchema): string | null {
  const dir = rule.direction === 'asc' ? 'ASC' : 'DESC';

  if (rule.propertyId === 'title') {
    return `LOWER(o.title) ${dir}`;
  }
  if (rule.propertyId === 'createdAt') {
    return `o.created_at ${dir}`;
  }
  if (rule.propertyId === 'updatedAt') {
    return `o.updated_at ${dir}`;
  }

  const prop: PropertySchema | undefined = schema.properties.find(
    (p) => p.id === rule.propertyId,
  );
  if (!prop) return null;

  const jsonPath = jsonPathFor(prop.id);
  const expr = `json_extract(o.properties_json, '${jsonPath}')`;

  // Always keep NULL / empty values last regardless of ASC/DESC
  const emptyLast = `CASE WHEN ${expr} IS NULL OR ${expr} = '' THEN 1 ELSE 0 END ASC`;

  switch (prop.type) {
    case 'number':
      return `${emptyLast}, CAST(${expr} AS REAL) ${dir}`;
    case 'checkbox':
      return `COALESCE(${expr}, 0) ${dir}`;
    case 'text':
    case 'url':
    case 'image':
    case 'pdf':
      return `${emptyLast}, LOWER(CAST(${expr} AS TEXT)) ${dir}`;
    case 'date':
    case 'select':
      return `${emptyLast}, CAST(${expr} AS TEXT) ${dir}`;
    case 'multi_select':
    case 'relation':
      return `COALESCE(json_array_length(o.properties_json, '${jsonPath}'), 0) ${dir}`;
  }
}

export function getOperatorsForPropertyType(
  type: PropertyType | 'title' | 'createdAt' | 'updatedAt',
): { value: FilterOperator; label: string }[] {
  switch (type) {
    case 'title':
    case 'text':
    case 'url':
      return [
        { value: 'contains', label: 'Contains' },
        { value: 'not_contains', label: 'Does not contain' },
        { value: 'eq', label: 'Equals' },
        { value: 'neq', label: 'Not equals' },
        { value: 'is_empty', label: 'Is empty' },
        { value: 'is_not_empty', label: 'Is not empty' },
      ];
    case 'number':
    case 'createdAt':
    case 'updatedAt':
      return [
        { value: 'eq', label: '=' },
        { value: 'neq', label: '!=' },
        { value: 'gt', label: '>' },
        { value: 'gte', label: '>=' },
        { value: 'lt', label: '<' },
        { value: 'lte', label: '<=' },
        { value: 'is_empty', label: 'Is empty' },
        { value: 'is_not_empty', label: 'Is not empty' },
      ];
    case 'date':
      return [
        { value: 'eq', label: 'Is' },
        { value: 'neq', label: 'Is not' },
        { value: 'gt', label: 'After' },
        { value: 'gte', label: 'On or after' },
        { value: 'lt', label: 'Before' },
        { value: 'lte', label: 'On or before' },
        { value: 'is_empty', label: 'Is empty' },
        { value: 'is_not_empty', label: 'Is not empty' },
      ];
    case 'checkbox':
      return [
        { value: 'eq', label: 'Is' },
        { value: 'neq', label: 'Is not' },
      ];
    case 'select':
      return [
        { value: 'eq', label: 'Is' },
        { value: 'neq', label: 'Is not' },
        { value: 'is_empty', label: 'Is empty' },
        { value: 'is_not_empty', label: 'Is not empty' },
      ];
    case 'multi_select':
    case 'relation':
      return [
        { value: 'contains', label: 'Contains' },
        { value: 'not_contains', label: 'Does not contain' },
        { value: 'is_empty', label: 'Is empty' },
        { value: 'is_not_empty', label: 'Is not empty' },
      ];
    case 'image':
    case 'pdf':
      return [
        { value: 'is_empty', label: 'Is empty' },
        { value: 'is_not_empty', label: 'Is not empty' },
      ];
  }
}

export function buildObjectListQuery({
  typeId,
  schema,
  filters = [],
  filterConjunction = 'and',
  sorts = [],
  search = '',
  includeArchived = false,
}: BuildObjectQueryParams): BuiltSqlQuery {
  const params: (string | number)[] = [typeId];
  const baseWhere: string[] = ['o.type_id = ?'];

  if (!includeArchived) {
    baseWhere.push('o.is_archived = 0');
  }

  const trimmedSearch = search.trim();
  if (trimmedSearch) {
    params.push(`%${escapeLikePattern(trimmedSearch.toLowerCase())}%`);
    baseWhere.push(`LOWER(o.title) LIKE ? ESCAPE '\\'`);
  }

  const filterClauses: string[] = [];
  for (const rule of filters) {
    const clause = buildFilterClause(rule, schema, params);
    if (clause) {
      filterClauses.push(clause);
    }
  }

  if (filterClauses.length > 0) {
    const joiner = filterConjunction === 'or' ? ' OR ' : ' AND ';
    baseWhere.push(`(${filterClauses.join(joiner)})`);
  }

  const orderClauses: string[] = [];
  for (const sort of sorts) {
    const expr = buildSortExpr(sort, schema);
    if (expr) {
      orderClauses.push(expr);
    }
  }
  orderClauses.push('o.created_at DESC', 'o.id DESC');

  const sql = `
    SELECT
      o.id,
      o.space_id,
      o.type_id,
      o.title,
      o.icon,
      o.cover_image,
      o.properties_json,
      o.plain_body,
      o.is_archived,
      o.created_at,
      o.updated_at
    FROM space_objects o
    WHERE ${baseWhere.join(' AND ')}
    ORDER BY ${orderClauses.join(', ')}
  `;

  return { sql, params };
}
