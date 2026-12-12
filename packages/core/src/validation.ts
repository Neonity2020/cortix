import { z } from 'zod';
import { isPdfAttachmentFilename, normalizeAttachmentPath } from './attachments';
import { normalizeUrl } from './utils';
import type {
  PropertySchema,
  PropertyType,
  PropertyValue,
  SelectOptionColor,
} from './types/schema';

const selectOptionColorSchema = z.enum([
  'gray',
  'red',
  'orange',
  'amber',
  'green',
  'blue',
  'purple',
  'pink',
]) satisfies z.ZodType<SelectOptionColor>;

export const selectOptionSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  color: selectOptionColorSchema,
});

export const propertyTypeSchema = z.enum([
  'text',
  'url',
  'image',
  'pdf',
  'number',
  'date',
  'checkbox',
  'select',
  'multi_select',
  'relation',
]) satisfies z.ZodType<PropertyType>;

export const propertySchemaZod = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]+$/, 'Invalid property ID'),
  name: z.string().min(1, 'Property name is required'),
  type: propertyTypeSchema,
  icon: z.string().optional(),
  required: z.boolean().optional(),
  isVisibleInCard: z.boolean().optional(),
  config: z.record(z.unknown()),
});

export const objectTypeSchemaZod = z.object({
  id: z.string().min(1),
  spaceId: z.string().min(1),
  name: z.string().min(1),
  pluralName: z.string().min(1),
  icon: z.string().min(1),
  color: z.string().min(1),
  description: z.string().optional(),
  properties: z.array(propertySchemaZod),
  isSystem: z.boolean().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
});

export function validatePropertyValue(
  value: PropertyValue,
  schema: PropertySchema,
): { success: true; value: PropertyValue } | { success: false; error: string } {
  if (value === null || value === undefined) {
    return { success: true, value: null };
  }

  switch (schema.type) {
    case 'text': {
      const parsed = z.string().safeParse(value);
      if (!parsed.success) return { success: false, error: 'Expected text string' };
      return { success: true, value: parsed.data === '' ? null : parsed.data };
    }
    case 'url': {
      const parsed = z.string().safeParse(value);
      if (!parsed.success) return { success: false, error: 'Expected URL string' };
      if (parsed.data.trim() === '') return { success: true, value: null };
      const normalized = normalizeUrl(parsed.data);
      if (!normalized) return { success: false, error: 'Expected a valid http(s) URL' };
      return { success: true, value: normalized };
    }
    case 'image': {
      const parsed = z.string().safeParse(value);
      if (!parsed.success) return { success: false, error: 'Expected image string' };
      const trimmed = parsed.data.trim();
      if (trimmed === '') return { success: true, value: null };
      // Uploaded files are stored as clean `attachments/<filename>` links;
      // external http(s) image URLs are also accepted. Inline base64/blob
      // values are rejected so stored data never embeds binary payloads.
      const attachmentPath = normalizeAttachmentPath(trimmed);
      if (attachmentPath) return { success: true, value: attachmentPath };
      const normalizedUrl = normalizeUrl(trimmed);
      if (!normalizedUrl) {
        return { success: false, error: 'Expected an attachment link or http(s) image URL' };
      }
      return { success: true, value: normalizedUrl };
    }
    case 'pdf': {
      const parsed = z.string().safeParse(value);
      if (!parsed.success) return { success: false, error: 'Expected PDF string' };
      const trimmed = parsed.data.trim();
      if (trimmed === '') return { success: true, value: null };
      const attachmentPath = normalizeAttachmentPath(trimmed);
      if (attachmentPath) {
        if (!isPdfAttachmentFilename(attachmentPath)) {
          return { success: false, error: 'Expected a PDF attachment link or http(s) URL' };
        }
        return { success: true, value: attachmentPath };
      }
      const normalizedUrl = normalizeUrl(trimmed);
      if (!normalizedUrl) {
        return { success: false, error: 'Expected a PDF attachment link or http(s) URL' };
      }
      return { success: true, value: normalizedUrl };
    }
    case 'number': {
      const parsed = z.number().finite().safeParse(value);
      if (!parsed.success) return { success: false, error: 'Expected finite number' };
      return { success: true, value: parsed.data };
    }
    case 'date': {
      const parsed = z.string().min(1).safeParse(value);
      if (!parsed.success) return { success: false, error: 'Expected ISO date string' };
      return { success: true, value: parsed.data };
    }
    case 'checkbox': {
      const parsed = z.boolean().safeParse(value);
      if (!parsed.success) return { success: false, error: 'Expected boolean' };
      return { success: true, value: parsed.data };
    }
    case 'select': {
      const parsed = z.string().min(1).safeParse(value);
      if (!parsed.success) return { success: false, error: 'Expected option ID string' };
      return { success: true, value: parsed.data };
    }
    case 'multi_select': {
      const parsed = z.array(z.string().min(1)).safeParse(value);
      if (!parsed.success) return { success: false, error: 'Expected array of option IDs' };
      const unique = Array.from(new Set(parsed.data));
      return { success: true, value: unique.length > 0 ? unique : [] };
    }
    case 'relation': {
      const parsed = z.array(z.string().min(1)).safeParse(value);
      if (!parsed.success) return { success: false, error: 'Expected array of object IDs' };
      const unique = Array.from(new Set(parsed.data));
      const relConfig = schema.config as { allowMultiple?: boolean };
      if (relConfig.allowMultiple === false && unique.length > 1) {
        return { success: true, value: [unique[0]] };
      }
      return { success: true, value: unique };
    }
  }
}

/**
 * Safely coerces an existing property value when a user converts a PropertySchema's type.
 * Incompatible values are safely reset to null to avoid rendering crashes.
 */
export function coercePropertyValue(
  value: PropertyValue,
  oldSchema: PropertySchema,
  newSchema: PropertySchema,
): PropertyValue {
  if (value === null || value === undefined) return null;
  if (oldSchema.type === newSchema.type) {
    if (newSchema.type === 'relation') {
      const newCfg = newSchema.config as { targetTypeId: string; allowMultiple: boolean };
      const oldCfg = oldSchema.config as { targetTypeId: string; allowMultiple: boolean };
      if (newCfg.targetTypeId !== oldCfg.targetTypeId) {
        return null;
      }
      if (!newCfg.allowMultiple && Array.isArray(value) && value.length > 1) {
        return [value[0]];
      }
    }
    return value;
  }

  switch (newSchema.type) {
    case 'text': {
      if (typeof value === 'string') return value;
      if (typeof value === 'number') return String(value);
      if (typeof value === 'boolean') return value ? 'true' : 'false';
      return null;
    }
    case 'url': {
      if (typeof value === 'string') return normalizeUrl(value);
      return null;
    }
    case 'image': {
      if (typeof value !== 'string') return null;
      const trimmed = value.trim();
      if (!trimmed) return null;
      return normalizeAttachmentPath(trimmed) ?? normalizeUrl(trimmed);
    }
    case 'pdf': {
      if (typeof value !== 'string') return null;
      const trimmed = value.trim();
      if (!trimmed) return null;
      const attachmentPath = normalizeAttachmentPath(trimmed);
      if (attachmentPath) {
        return isPdfAttachmentFilename(attachmentPath) ? attachmentPath : null;
      }
      return normalizeUrl(trimmed);
    }
    case 'number': {
      if (typeof value === 'number' && Number.isFinite(value)) return value;
      if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!trimmed) return null;
        const n = Number(trimmed);
        return Number.isFinite(n) ? n : null;
      }
      if (typeof value === 'boolean') return value ? 1 : 0;
      return null;
    }
    case 'checkbox': {
      if (typeof value === 'boolean') return value;
      if (typeof value === 'number') return value !== 0;
      if (typeof value === 'string') {
        const lower = value.trim().toLowerCase();
        if (['true', '1', 'yes'].includes(lower)) return true;
        if (['false', '0', 'no'].includes(lower)) return false;
      }
      return null;
    }
    case 'date': {
      if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) {
        return value;
      }
      return null;
    }
    case 'select': {
      if (oldSchema.type === 'multi_select' && Array.isArray(value)) {
        return value[0] ?? null;
      }
      return null;
    }
    case 'multi_select': {
      if (oldSchema.type === 'select' && typeof value === 'string' && value.length > 0) {
        return [value];
      }
      return null;
    }
    case 'relation': {
      return null;
    }
  }
}
