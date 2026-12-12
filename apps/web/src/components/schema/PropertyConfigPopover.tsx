import * as Popover from '@radix-ui/react-popover';
import {
  AlertTriangle,
  Calendar,
  CheckSquare,
  FileText,
  Globe,
  Hash,
  Image as ImageIcon,
  Link2,
  ListChecks,
  Plus,
  Tag,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { PALETTE_COLOR_KEYS, getColorStyle } from '@/lib/colors';
import { ObjectIcon } from '@/lib/icons';
import { cn } from '@/lib/cn';
import { getLocalizedColorLabel, useI18n } from '@/lib/i18n';
import { generateId } from '@cortix/core';
import { useSchemaStore } from '@/stores/useSchemaStore';
import type {
  ObjectTypeId,
  PropertyConfigMap,
  PropertySchema,
  PropertyType,
  SelectOption,
  SelectOptionColor,
} from '@cortix/core';

export const PROPERTY_TYPE_META: Record<
  PropertyType,
  { label: string; description: string; icon: typeof Type }
> = {
  text: { label: 'Text', description: 'Single-line text', icon: Type },
  url: { label: 'URL', description: 'Website hyperlink', icon: Globe },
  image: { label: 'Image', description: 'Uploaded image (e.g. a book cover)', icon: ImageIcon },
  pdf: {
    label: 'PDF',
    description: 'Uploaded PDF attachment (e.g. a book or paper)',
    icon: FileText,
  },
  number: { label: 'Number', description: 'Integer, decimal, or currency', icon: Hash },
  date: { label: 'Date', description: 'Calendar date or timestamp', icon: Calendar },
  checkbox: { label: 'Checkbox', description: 'True / false toggle', icon: CheckSquare },
  select: { label: 'Select', description: 'Single colored tag option', icon: Tag },
  multi_select: {
    label: 'Multi-Select',
    description: 'Multiple colored tag options',
    icon: ListChecks,
  },
  relation: {
    label: 'Relation',
    description: 'Link to objects of a target type',
    icon: Link2,
  },
};

function defaultConfigForType(
  type: PropertyType,
  fallbackTargetTypeId: ObjectTypeId,
): PropertyConfigMap[PropertyType] {
  switch (type) {
    case 'text':
      return { placeholder: '' };
    case 'url':
      return { placeholder: 'https://...' };
    case 'image':
      return {};
    case 'pdf':
      return {};
    case 'number':
      return { format: 'decimal', precision: 1 };
    case 'date':
      return { includeTime: false };
    case 'checkbox':
      return {};
    case 'select':
    case 'multi_select':
      return { options: [] };
    case 'relation':
      return { targetTypeId: fallbackTargetTypeId, allowMultiple: true };
  }
}

interface PropertyConfigFormProps {
  existingProperty?: PropertySchema;
  currentTypeId?: ObjectTypeId;
  onSave: (prop: PropertySchema) => Promise<void> | void;
  onCancel?: () => void;
  onDelete?: () => Promise<void> | void;
}

export function PropertyConfigForm({
  existingProperty,
  currentTypeId,
  onSave,
  onCancel,
  onDelete,
}: PropertyConfigFormProps) {
  const { locale, t } = useI18n();
  const typesById = useSchemaStore((s) => s.typesById);
  const orderedTypeIds = useSchemaStore((s) => s.orderedTypeIds);

  const fallbackTargetTypeId =
    orderedTypeIds.find((id) => id !== currentTypeId) ?? orderedTypeIds[0] ?? '';

  const [name, setName] = useState(existingProperty?.name ?? '');
  const [propType, setPropType] = useState<PropertyType>(existingProperty?.type ?? 'text');
  const [isVisibleInCard, setIsVisibleInCard] = useState<boolean>(
    existingProperty?.isVisibleInCard ?? true,
  );

  // Type-specific state
  const [placeholder, setPlaceholder] = useState(
    existingProperty?.type === 'text' || existingProperty?.type === 'url'
      ? ((existingProperty.config as PropertyConfigMap['text'] | PropertyConfigMap['url']).placeholder ?? '')
      : '',
  );
  const [numberFormat, setNumberFormat] = useState<'integer' | 'decimal' | 'currency'>(
    existingProperty?.type === 'number'
      ? ((existingProperty.config as PropertyConfigMap['number']).format ?? 'decimal')
      : 'decimal',
  );
  const [precision, setPrecision] = useState<number>(
    existingProperty?.type === 'number'
      ? ((existingProperty.config as PropertyConfigMap['number']).precision ?? 1)
      : 1,
  );
  const [includeTime, setIncludeTime] = useState<boolean>(
    existingProperty?.type === 'date'
      ? ((existingProperty.config as PropertyConfigMap['date']).includeTime ?? false)
      : false,
  );
  const [options, setOptions] = useState<SelectOption[]>(
    existingProperty?.type === 'select' || existingProperty?.type === 'multi_select'
      ? [...((existingProperty.config as PropertyConfigMap['select']).options ?? [])]
      : [],
  );
  const [newOptionLabel, setNewOptionLabel] = useState('');
  const [newOptionColor, setNewOptionColor] = useState<SelectOptionColor>('blue');

  const [targetTypeId, setTargetTypeId] = useState<ObjectTypeId>(
    existingProperty?.type === 'relation'
      ? (existingProperty.config as PropertyConfigMap['relation']).targetTypeId
      : fallbackTargetTypeId,
  );
  const [allowMultiple, setAllowMultiple] = useState<boolean>(
    existingProperty?.type === 'relation'
      ? (existingProperty.config as PropertyConfigMap['relation']).allowMultiple
      : true,
  );

  const [confirmConversion, setConfirmConversion] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setConfirmConversion(false);
  }, [propType, targetTypeId]);

  const isTypeChanging = Boolean(existingProperty && existingProperty.type !== propType);
  const isRelationTargetChanging = Boolean(
    existingProperty &&
      existingProperty.type === 'relation' &&
      propType === 'relation' &&
      (existingProperty.config as PropertyConfigMap['relation']).targetTypeId !== targetTypeId,
  );
  const requiresConversionWarning = isTypeChanging || isRelationTargetChanging;

  const buildPropertySchema = (): PropertySchema => {
    const id = existingProperty?.id ?? generateId('prop');
    let config: PropertyConfigMap[PropertyType] = defaultConfigForType(
      propType,
      fallbackTargetTypeId,
    );

    if (propType === 'text' || propType === 'url') {
      config = { placeholder: placeholder.trim() || undefined };
    } else if (propType === 'number') {
      config = {
        format: numberFormat,
        precision: numberFormat === 'integer' ? 0 : precision,
      };
    } else if (propType === 'date') {
      config = { includeTime };
    } else if (propType === 'checkbox' || propType === 'image' || propType === 'pdf') {
      config = {};
    } else if (propType === 'select' || propType === 'multi_select') {
      config = { options };
    } else if (propType === 'relation') {
      config = {
        targetTypeId: targetTypeId || fallbackTargetTypeId,
        allowMultiple,
      };
    }

    return {
      id,
      name: name.trim() || t(`propertyTypes.${propType}`),
      type: propType,
      isVisibleInCard,
      config,
    };
  };

  const handleAddOption = () => {
    const trimmed = newOptionLabel.trim();
    if (!trimmed) return;
    if (options.some((o) => o.label.toLowerCase() === trimmed.toLowerCase())) {
      setNewOptionLabel('');
      return;
    }
    const nextColor =
      PALETTE_COLOR_KEYS[(options.length + PALETTE_COLOR_KEYS.indexOf(newOptionColor)) % PALETTE_COLOR_KEYS.length];
    setOptions([
      ...options,
      { id: generateId('opt'), label: trimmed, color: newOptionColor },
    ]);
    setNewOptionLabel('');
    setNewOptionColor(nextColor);
  };

  const handleSubmit = async () => {
    if (requiresConversionWarning && !confirmConversion) {
      setConfirmConversion(true);
      return;
    }
    setSaving(true);
    try {
      await onSave(buildPropertySchema());
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="space-y-3 text-sm"
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') {
          // Allow individual inputs (like Add option) to handle Enter themselves without bubbling
          e.stopPropagation();
        }
      }}
    >
      <div>
        <label className="mb-1 block text-xs font-medium text-[#6E6A61] dark:text-[#A39E93]">
          {t('propertyConfig.propertyName')}
        </label>
        <input
          type="text"
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void handleSubmit();
            }
          }}
          placeholder={t('propertyConfig.propertyNamePlaceholder')}
          className="w-full rounded-lg border border-[#E7E5E0] bg-white px-2.5 py-1.5 text-sm text-[#1C1B18] focus:border-[#1C1B18] focus:outline-none dark:border-[#312F2A] dark:bg-[#1C1B18] dark:text-[#F2F0EB] dark:focus:border-[#F2F0EB]"
        />
      </div>

      <div>
        <label className="mb-1 block text-xs font-medium text-[#6E6A61] dark:text-[#A39E93]">
          {t('propertyConfig.propertyType')}
        </label>
        <div className="grid grid-cols-2 gap-1">
          {(Object.keys(PROPERTY_TYPE_META) as PropertyType[]).map((pt) => {
            const meta = PROPERTY_TYPE_META[pt];
            const Icon = meta.icon;
            const active = propType === pt;
            return (
              <button
                key={pt}
                type="button"
                onClick={() => setPropType(pt)}
                className={cn(
                  'flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-left text-xs transition',
                  active
                    ? 'border-[#1C1B18] bg-[#F9F8F6] font-medium text-[#1C1B18] dark:border-[#F2F0EB] dark:bg-[#161513] dark:text-[#F2F0EB]'
                    : 'border-[#E7E5E0] bg-white text-[#6E6A61] hover:bg-[#F9F8F6] dark:border-[#312F2A] dark:bg-[#1C1B18] dark:text-[#A39E93] dark:hover:bg-[#262420]',
                )}
              >
                <Icon size={13} className="shrink-0" />
                <span className="truncate">{t(`propertyTypes.${pt}`)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Type-specific configuration */}
      {(propType === 'text' || propType === 'url') && (
        <div>
          <label className="mb-1 block text-xs font-medium text-[#6E6A61] dark:text-[#A39E93]">
            {t('propertyConfig.placeholder')}
          </label>
          <input
            type="text"
            value={placeholder}
            onChange={(e) => setPlaceholder(e.target.value)}
            placeholder={
              propType === 'url'
                ? t('propertyConfig.urlPlaceholderHint')
                : t('propertyConfig.textPlaceholderHint')
            }
            className="w-full rounded-lg border border-[#E7E5E0] px-2.5 py-1.5 text-xs focus:border-[#1C1B18] focus:outline-none dark:border-[#312F2A] dark:focus:border-[#F2F0EB]"
          />
        </div>
      )}

      {propType === 'number' && (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#6E6A61] dark:text-[#A39E93]">
              {t('propertyConfig.format')}
            </label>
            <select
              value={numberFormat}
              onChange={(e) =>
                setNumberFormat(e.target.value as 'integer' | 'decimal' | 'currency')
              }
              className="w-full rounded-lg border border-[#E7E5E0] bg-white px-2 py-1.5 text-xs focus:border-[#1C1B18] focus:outline-none dark:border-[#312F2A] dark:bg-[#1C1B18] dark:focus:border-[#F2F0EB]"
            >
              <option value="integer">{t('propertyConfig.formatInteger')}</option>
              <option value="decimal">{t('propertyConfig.formatDecimal')}</option>
              <option value="currency">{t('propertyConfig.formatCurrency')}</option>
            </select>
          </div>
          {numberFormat !== 'integer' && (
            <div>
              <label className="mb-1 block text-xs font-medium text-[#6E6A61] dark:text-[#A39E93]">
                {t('propertyConfig.decimals')}
              </label>
              <input
                type="number"
                min={0}
                max={4}
                value={precision}
                onChange={(e) => setPrecision(Number(e.target.value))}
                className="w-full rounded-lg border border-[#E7E5E0] px-2 py-1.5 text-xs focus:border-[#1C1B18] focus:outline-none dark:border-[#312F2A] dark:focus:border-[#F2F0EB]"
              />
            </div>
          )}
        </div>
      )}

      {propType === 'date' && (
        <label className="flex cursor-pointer items-center gap-2 text-xs text-[#4A4740] dark:text-[#C5C0B6]">
          <input
            type="checkbox"
            checked={includeTime}
            onChange={(e) => setIncludeTime(e.target.checked)}
            className="rounded border-[#D5D1C8] dark:border-[#46433C]"
          />
          <span>{t('propertyConfig.includeTime')}</span>
        </label>
      )}

      {(propType === 'select' || propType === 'multi_select') && (
        <div>
          <label className="mb-1 block text-xs font-medium text-[#6E6A61] dark:text-[#A39E93]">
            {t('propertyConfig.optionsCount', { count: options.length })}
          </label>
          <div className="max-h-36 space-y-1 overflow-y-auto pr-1">
            {options.map((opt) => {
              const style = getColorStyle(opt.color);
              return (
                <div key={opt.id} className="flex items-center gap-1.5">
                  <select
                    value={opt.color}
                    onChange={(e) => {
                      const nextColor = e.target.value as SelectOptionColor;
                      setOptions(
                        options.map((o) =>
                          o.id === opt.id ? { ...o, color: nextColor } : o,
                        ),
                      );
                    }}
                    className="h-7 rounded border border-[#E7E5E0] bg-white px-1 text-[11px] dark:border-[#312F2A] dark:bg-[#1C1B18]"
                  >
                    {PALETTE_COLOR_KEYS.map((c) => (
                      <option key={c} value={c}>
                        {getLocalizedColorLabel(locale, c)}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={opt.label}
                    onChange={(e) => {
                      const label = e.target.value;
                      setOptions(
                        options.map((o) => (o.id === opt.id ? { ...o, label } : o)),
                      );
                    }}
                    className={cn(
                      'h-7 min-w-0 flex-1 rounded border px-2 text-xs font-medium focus:outline-none',
                      style.pillBg,
                      style.pillText,
                      style.pillBorder,
                    )}
                  />
                  <button
                    type="button"
                    onClick={() => setOptions(options.filter((o) => o.id !== opt.id))}
                    className="rounded p-1 text-[#8C877C] hover:bg-red-50 hover:text-red-600 dark:text-[#9E998E] dark:hover:bg-red-950/40 dark:hover:text-red-400"
                    aria-label={t('propertyConfig.removeOptionAria')}
                  >
                    <X size={13} />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="mt-1.5 flex items-center gap-1.5">
            <select
              value={newOptionColor}
              onChange={(e) => setNewOptionColor(e.target.value as SelectOptionColor)}
              className="h-7 rounded border border-[#E7E5E0] bg-white px-1 text-[11px] dark:border-[#312F2A] dark:bg-[#1C1B18]"
            >
              {PALETTE_COLOR_KEYS.map((c) => (
                <option key={c} value={c}>
                  {getLocalizedColorLabel(locale, c)}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={newOptionLabel}
              onChange={(e) => setNewOptionLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddOption();
                }
              }}
              placeholder={t('propertyConfig.addOptionPlaceholder')}
              className="h-7 min-w-0 flex-1 rounded border border-[#E7E5E0] px-2 text-xs focus:border-[#1C1B18] focus:outline-none dark:border-[#312F2A] dark:focus:border-[#F2F0EB]"
            />
            <button
              type="button"
              onClick={handleAddOption}
              className="flex h-7 items-center gap-1 rounded border border-[#E7E5E0] bg-[#F9F8F6] px-2 text-xs font-medium text-[#1C1B18] hover:bg-[#EFECE6] dark:border-[#312F2A] dark:bg-[#161513] dark:text-[#F2F0EB] dark:hover:bg-[#2E2C27]"
            >
              <Plus size={12} />
            </button>
          </div>
        </div>
      )}

      {propType === 'relation' && (
        <div className="space-y-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#6E6A61] dark:text-[#A39E93]">
              {t('propertyConfig.targetObjectType')}
            </label>
            <div className="relative">
              <select
                value={targetTypeId}
                onChange={(e) => setTargetTypeId(e.target.value)}
                className="w-full rounded-lg border border-[#E7E5E0] bg-white px-2.5 py-1.5 text-xs focus:border-[#1C1B18] focus:outline-none dark:border-[#312F2A] dark:bg-[#1C1B18] dark:focus:border-[#F2F0EB]"
              >
                {orderedTypeIds.map((id) => {
                  const typeItem = typesById[id];
                  if (!typeItem) return null;
                  return (
                    <option key={typeItem.id} value={typeItem.id}>
                      {typeItem.name} ({typeItem.pluralName})
                    </option>
                  );
                })}
              </select>
            </div>
            {targetTypeId && typesById[targetTypeId] && (
              <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#6E6A61] dark:text-[#A39E93]">
                <ObjectIcon
                  icon={typesById[targetTypeId].icon}
                  color={typesById[targetTypeId].color}
                  size={12}
                />
                <span>
                  {t('propertyConfig.linksTo', {
                    name: typesById[targetTypeId].pluralName,
                  })}
                </span>
              </div>
            )}
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-[#4A4740] dark:text-[#C5C0B6]">
            <input
              type="checkbox"
              checked={allowMultiple}
              onChange={(e) => setAllowMultiple(e.target.checked)}
              className="rounded border-[#D5D1C8] dark:border-[#46433C]"
            />
            <span>{t('propertyConfig.allowMultiple')}</span>
          </label>
        </div>
      )}

      <label className="flex cursor-pointer items-center gap-2 border-t border-[#F0EDE6] pt-2 text-xs text-[#4A4740] dark:text-[#C5C0B6]">
        <input
          type="checkbox"
          checked={isVisibleInCard}
          onChange={(e) => setIsVisibleInCard(e.target.checked)}
          className="rounded border-[#D5D1C8] dark:border-[#46433C]"
        />
        <span>{t('propertyConfig.showOnCards')}</span>
      </label>

      {confirmConversion && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <div className="flex items-start gap-2">
            <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-600" />
            <div>
              <div className="font-semibold">
                {t('propertyConfig.convertWarningTitle')}
              </div>
              <p className="mt-0.5 text-[11px] leading-relaxed">
                {t('propertyConfig.convertWarningDesc')}
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 pt-1">
        {onDelete ? (
          <button
            type="button"
            onClick={onDelete}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
          >
            <Trash2 size={13} />
            <span>{t('common.delete')}</span>
          </button>
        ) : (
          <span />
        )}

        <div className="flex items-center gap-1.5">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-[#E7E5E0] px-2.5 py-1.5 text-xs font-medium text-[#6E6A61] hover:bg-[#F9F8F6] dark:border-[#312F2A] dark:text-[#A39E93] dark:hover:bg-[#262420]"
            >
              {t('common.cancel')}
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSubmit()}
            className={cn(
              'rounded-lg px-3 py-1.5 text-xs font-medium text-white transition disabled:opacity-50',
              confirmConversion
                ? 'bg-amber-600 hover:bg-amber-700'
                : 'bg-[#1C1B18] hover:bg-[#33312C]',
            )}
          >
            {saving
              ? t('common.saving')
              : confirmConversion
                ? t('propertyConfig.confirmConvert')
                : existingProperty
                  ? t('propertyConfig.saveProperty')
                  : t('propertyConfig.addProperty')}
          </button>
        </div>
      </div>
    </div>
  );
}

interface PropertyConfigPopoverProps {
  trigger: ReactNode;
  existingProperty?: PropertySchema;
  currentTypeId?: ObjectTypeId;
  onSave: (prop: PropertySchema) => Promise<void> | void;
  onDelete?: () => Promise<void> | void;
  align?: 'start' | 'center' | 'end';
  side?: 'top' | 'right' | 'bottom' | 'left';
}

export function PropertyConfigPopover({
  trigger,
  existingProperty,
  currentTypeId,
  onSave,
  onDelete,
  align = 'end',
  side = 'bottom',
}: PropertyConfigPopoverProps) {
  const [open, setOpen] = useState(false);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>{trigger}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align={align}
          side={side}
          sideOffset={6}
          className="z-50 w-80 max-w-[calc(100vw-1rem)] rounded-xl border border-[#E7E5E0] bg-white p-3.5 shadow-xl dark:border-[#312F2A] dark:bg-[#23221E]"
        >
          <PropertyConfigForm
            key={`${existingProperty?.id ?? 'new'}-${open}`}
            existingProperty={existingProperty}
            currentTypeId={currentTypeId}
            onSave={async (prop) => {
              await onSave(prop);
              setOpen(false);
            }}
            onDelete={
              onDelete
                ? async () => {
                    await onDelete();
                    setOpen(false);
                  }
                : undefined
            }
            onCancel={() => setOpen(false)}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
