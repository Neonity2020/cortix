// Core data models for Cortix Phase 1 (Static Object Engine)

export type SpaceId = string;
export type ObjectTypeId = string;
export type PropertyId = string;
export type ObjectId = string;
export type OptionId = string;

export type PropertyType =
  | 'text'
  | 'url'
  | 'image'
  | 'pdf'
  | 'number'
  | 'date'
  | 'checkbox'
  | 'select'
  | 'multi_select'
  | 'relation';

export type SelectOptionColor =
  | 'gray'
  | 'red'
  | 'orange'
  | 'amber'
  | 'green'
  | 'blue'
  | 'purple'
  | 'pink';

export interface SelectOption {
  id: OptionId;
  label: string;
  color: SelectOptionColor;
}

export interface PropertyConfigMap {
  text: { placeholder?: string };
  url: { placeholder?: string };
  // Image value is a string: an `attachments/<filename>` relative link
  // (uploaded file) or an external http(s) image URL.
  image: Record<string, never>;
  // PDF value is a string: an `attachments/<filename>.pdf` relative link
  // (uploaded file) or an external http(s) URL.
  pdf: Record<string, never>;
  number: { format?: 'integer' | 'decimal' | 'currency'; precision?: number };
  date: { includeTime?: boolean };
  checkbox: Record<string, never>;
  select: { options: SelectOption[] };
  multi_select: { options: SelectOption[] };
  relation: {
    targetTypeId: ObjectTypeId;
    allowMultiple: boolean;
  };
}

export interface PropertySchema<T extends PropertyType = PropertyType> {
  id: PropertyId;
  name: string;
  type: T;
  icon?: string;
  required?: boolean;
  isVisibleInCard?: boolean;
  config: PropertyConfigMap[T];
}

export interface ObjectTypeSchema {
  id: ObjectTypeId;
  spaceId: SpaceId;
  name: string;
  pluralName: string;
  icon: string;
  color: string;
  description?: string;
  properties: PropertySchema[];
  isSystem?: boolean;
  createdAt: number;
  updatedAt: number;
}

export type PropertyValue =
  | string
  | number
  | boolean
  | string[]
  | null;

export interface SpaceObject {
  id: ObjectId;
  spaceId: SpaceId;
  typeId: ObjectTypeId;
  title: string;
  coverImage?: string;
  icon?: string;
  properties: Record<PropertyId, PropertyValue>;
  plainBody: string;
  isArchived: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ObjectSummary {
  id: ObjectId;
  typeId: ObjectTypeId;
  title: string;
  icon?: string;
}

export interface BacklinkReference {
  sourceObject: SpaceObject;
  sourceTypeId: ObjectTypeId;
  propertyId: PropertyId;
  propertyName: string;
}
