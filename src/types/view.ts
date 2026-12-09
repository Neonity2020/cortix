import type { ObjectTypeId, PropertyId } from './schema';

export type ViewLayout = 'table' | 'gallery';

export type FilterOperator =
  | 'eq'
  | 'neq'
  | 'contains'
  | 'not_contains'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'is_empty'
  | 'is_not_empty';

export type SystemPropertyKey = 'title' | 'createdAt' | 'updatedAt';

export interface FilterRule {
  id: string;
  propertyId: PropertyId | SystemPropertyKey;
  operator: FilterOperator;
  value?: unknown;
}

export interface SortRule {
  propertyId: PropertyId | SystemPropertyKey;
  direction: 'asc' | 'desc';
}

export interface ColumnStateItem {
  propertyId: string;
  visible: boolean;
  width: number;
}

export interface CollectionView {
  id: string;
  typeId: ObjectTypeId;
  name: string;
  layout: ViewLayout;
  filters: FilterRule[];
  filterConjunction: 'and' | 'or';
  sorts: SortRule[];
  columnState?: ColumnStateItem[];
}
