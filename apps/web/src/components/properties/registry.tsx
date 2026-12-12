import type {
  ObjectId,
  ObjectTypeId,
  PropertySchema,
  PropertyValue,
} from '@cortix/core';
import { CheckboxCell } from './CheckboxCell';
import { DateCell } from './DateCell';
import { ImageCell } from './ImageCell';
import { NumberCell } from './NumberCell';
import { PdfCell } from './PdfCell';
import { RelationCell } from './RelationCell';
import { SelectCell } from './SelectCell';
import { TextCell } from './TextCell';
import { UrlCell } from './UrlCell';

export interface PropertyRendererProps {
  typeId: ObjectTypeId;
  property: PropertySchema;
  value: PropertyValue | undefined;
  mode: 'cell' | 'field';
  readOnly?: boolean;
  onChange: (nextValue: PropertyValue) => void;
  onOpenObject?: (objectId: ObjectId) => void;
}

export function PropertyRenderer({
  typeId,
  property,
  value,
  mode,
  readOnly = false,
  onChange,
  onOpenObject,
}: PropertyRendererProps) {
  switch (property.type) {
    case 'text':
      return (
        <TextCell
          property={property as PropertySchema<'text'>}
          value={value}
          mode={mode}
          readOnly={readOnly}
          onChange={onChange}
        />
      );
    case 'url':
      return (
        <UrlCell
          property={property as PropertySchema<'url'>}
          value={value}
          mode={mode}
          readOnly={readOnly}
          onChange={onChange}
        />
      );
    case 'image':
      return (
        <ImageCell
          property={property as PropertySchema<'image'>}
          value={value}
          mode={mode}
          readOnly={readOnly}
          onChange={onChange}
        />
      );
    case 'pdf':
      return (
        <PdfCell
          property={property as PropertySchema<'pdf'>}
          value={value}
          mode={mode}
          readOnly={readOnly}
          onChange={onChange}
        />
      );
    case 'number':
      return (
        <NumberCell
          property={property as PropertySchema<'number'>}
          value={value}
          mode={mode}
          readOnly={readOnly}
          onChange={onChange}
        />
      );
    case 'date':
      return (
        <DateCell
          property={property as PropertySchema<'date'>}
          value={value}
          mode={mode}
          readOnly={readOnly}
          onChange={onChange}
        />
      );
    case 'checkbox':
      return (
        <CheckboxCell
          property={property as PropertySchema<'checkbox'>}
          value={value}
          mode={mode}
          readOnly={readOnly}
          onChange={onChange}
        />
      );
    case 'select':
    case 'multi_select':
      return (
        <SelectCell
          typeId={typeId}
          property={property as PropertySchema<'select' | 'multi_select'>}
          value={value}
          mode={mode}
          readOnly={readOnly}
          onChange={onChange}
        />
      );
    case 'relation':
      return (
        <RelationCell
          property={property as PropertySchema<'relation'>}
          value={value}
          mode={mode}
          readOnly={readOnly}
          onChange={onChange}
          onOpenObject={onOpenObject}
        />
      );
  }
}
