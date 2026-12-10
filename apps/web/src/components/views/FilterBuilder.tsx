import * as Popover from '@radix-ui/react-popover';
import { Filter, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getOperatorsForPropertyType } from '@cortix/db';
import { objectRepo } from '@cortix/db';
import { cn } from '@/lib/cn';
import { getLocalizedOperatorLabel, useI18n } from '@/lib/i18n';
import { generateId } from '@cortix/core';
import { useSchemaStore } from '@/stores/useSchemaStore';
import type {
  ObjectSummary,
  ObjectTypeSchema,
  PropertyConfigMap,
  PropertySchema,
  PropertyType,
  SelectOption,
} from '@cortix/core';
import type { FilterOperator, FilterRule, SystemPropertyKey } from '@cortix/core';

interface FilterBuilderProps {
  schema: ObjectTypeSchema;
  filters: FilterRule[];
  conjunction: 'and' | 'or';
  onChange: (filters: FilterRule[], conjunction: 'and' | 'or') => void;
}

function getPropertyKind(
  propertyId: string,
  schema: ObjectTypeSchema,
): PropertyType | SystemPropertyKey {
  if (propertyId === 'title' || propertyId === 'createdAt' || propertyId === 'updatedAt') {
    return propertyId;
  }
  return schema.properties.find((p) => p.id === propertyId)?.type ?? 'text';
}

function RelationFilterValuePicker({
  targetTypeId,
  value,
  onChange,
}: {
  targetTypeId: string;
  value: string;
  onChange: (val: string) => void;
}) {
  const { t } = useI18n();
  const [options, setOptions] = useState<ObjectSummary[]>([]);
  useEffect(() => {
    let active = true;
    void objectRepo.searchByType(targetTypeId, '', 80).then((rows) => {
      if (active) setOptions(rows);
    });
    return () => {
      active = false;
    };
  }, [targetTypeId]);

  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-7 min-w-[120px] flex-1 rounded-md border border-[#E7E5E0] bg-white px-2 text-xs text-[#1C1B18] focus:border-[#1C1B18] focus:outline-none dark:border-[#312F2A] dark:bg-[#1C1B18] dark:text-[#F2F0EB] dark:focus:border-[#F2F0EB]"
    >
      <option value="">{t('filter.selectObject')}</option>
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.title || t('common.untitled')}
        </option>
      ))}
    </select>
  );
}

function FilterValueInput({
  rule,
  propSchema,
  kind,
  onChange,
}: {
  rule: FilterRule;
  propSchema?: PropertySchema;
  kind: PropertyType | SystemPropertyKey;
  onChange: (nextVal: unknown) => void;
}) {
  const { t } = useI18n();

  if (rule.operator === 'is_empty' || rule.operator === 'is_not_empty') {
    return null;
  }

  if (kind === 'checkbox') {
    return (
      <select
        value={rule.value === true ? 'true' : 'false'}
        onChange={(e) => onChange(e.target.value === 'true')}
        className="h-7 min-w-[100px] flex-1 rounded-md border border-[#E7E5E0] bg-white px-2 text-xs text-[#1C1B18] focus:border-[#1C1B18] focus:outline-none dark:border-[#312F2A] dark:bg-[#1C1B18] dark:text-[#F2F0EB] dark:focus:border-[#F2F0EB]"
      >
        <option value="true">{t('filter.checked')}</option>
        <option value="false">{t('filter.unchecked')}</option>
      </select>
    );
  }

  if ((kind === 'select' || kind === 'multi_select') && propSchema) {
    const options: SelectOption[] =
      (propSchema.config as PropertyConfigMap['select'] | PropertyConfigMap['multi_select'])
        ?.options ?? [];
    return (
      <select
        value={typeof rule.value === 'string' ? rule.value : ''}
        onChange={(e) => onChange(e.target.value)}
        className="h-7 min-w-[120px] flex-1 rounded-md border border-[#E7E5E0] bg-white px-2 text-xs text-[#1C1B18] focus:border-[#1C1B18] focus:outline-none dark:border-[#312F2A] dark:bg-[#1C1B18] dark:text-[#F2F0EB] dark:focus:border-[#F2F0EB]"
      >
        <option value="">{t('filter.selectOption')}</option>
        {options.map((opt) => (
          <option key={opt.id} value={opt.id}>
            {opt.label}
          </option>
        ))}
      </select>
    );
  }

  if (kind === 'relation' && propSchema) {
    const targetTypeId =
      (propSchema.config as PropertyConfigMap['relation'])?.targetTypeId ?? '';
    return (
      <RelationFilterValuePicker
        targetTypeId={targetTypeId}
        value={typeof rule.value === 'string' ? rule.value : ''}
        onChange={onChange}
      />
    );
  }

  if (kind === 'number') {
    return (
      <input
        type="number"
        step="any"
        value={rule.value === undefined || rule.value === null ? '' : String(rule.value)}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t('filter.valuePlaceholder')}
        className="h-7 w-24 rounded-md border border-[#E7E5E0] bg-white px-2 text-xs text-[#1C1B18] focus:border-[#1C1B18] focus:outline-none dark:border-[#312F2A] dark:bg-[#1C1B18] dark:text-[#F2F0EB] dark:focus:border-[#F2F0EB]"
      />
    );
  }

  if (kind === 'date') {
    return (
      <input
        type="date"
        value={typeof rule.value === 'string' ? rule.value.slice(0, 10) : ''}
        onChange={(e) => onChange(e.target.value)}
        className="h-7 rounded-md border border-[#E7E5E0] bg-white px-2 text-xs text-[#1C1B18] focus:border-[#1C1B18] focus:outline-none dark:border-[#312F2A] dark:bg-[#1C1B18] dark:text-[#F2F0EB] dark:focus:border-[#F2F0EB]"
      />
    );
  }

  return (
    <input
      type="text"
      value={typeof rule.value === 'string' ? rule.value : ''}
      onChange={(e) => onChange(e.target.value)}
      placeholder={t('filter.valuePlaceholder')}
      className="h-7 min-w-[110px] flex-1 rounded-md border border-[#E7E5E0] bg-white px-2 text-xs text-[#1C1B18] focus:border-[#1C1B18] focus:outline-none dark:border-[#312F2A] dark:bg-[#1C1B18] dark:text-[#F2F0EB] dark:focus:border-[#F2F0EB]"
    />
  );
}

export function FilterBuilder({
  schema,
  filters,
  conjunction,
  onChange,
}: FilterBuilderProps) {
  const { locale, t } = useI18n();
  const [open, setOpen] = useState(false);
  useSchemaStore((s) => s.typesById); // subscribe to option label updates

  const addRule = () => {
    const defaultProp = schema.properties[0]?.id ?? 'title';
    const kind = getPropertyKind(defaultProp, schema);
    const ops = getOperatorsForPropertyType(kind);
    const newRule: FilterRule = {
      id: generateId('flt'),
      propertyId: defaultProp,
      operator: ops[0]?.value ?? 'contains',
      value: kind === 'checkbox' ? true : '',
    };
    onChange([...filters, newRule], conjunction);
  };

  const updateRule = (id: string, patch: Partial<FilterRule>) => {
    onChange(
      filters.map((r) => (r.id === id ? { ...r, ...patch } : r)),
      conjunction,
    );
  };

  const removeRule = (id: string) => {
    onChange(
      filters.filter((r) => r.id !== id),
      conjunction,
    );
  };

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className={cn(
            'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition',
            filters.length > 0
              ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
              : 'border-[#E7E5E0] bg-white text-[#4A4740] hover:bg-[#F9F8F6] dark:border-[#312F2A] dark:bg-[#1C1B18] dark:text-[#C5C0B6] dark:hover:bg-[#262420]',
          )}
        >
          <Filter size={13} />
          <span>{t('filter.label')}</span>
          {filters.length > 0 && (
            <span className="rounded-full bg-amber-200/80 px-1.5 text-[10px] font-semibold dark:bg-amber-900/70">
              {filters.length}
            </span>
          )}
        </button>
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          className="z-50 w-[520px] max-w-[94vw] rounded-xl border border-[#E7E5E0] bg-white p-3.5 shadow-xl dark:border-[#312F2A] dark:bg-[#23221E]"
        >
          <div className="mb-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">{t('filter.heading')}</span>
              {filters.length > 1 && (
                <div className="inline-flex rounded-md border border-[#E7E5E0] bg-[#FAF9F7] p-0.5 text-[11px] dark:border-[#312F2A] dark:bg-[#21201C]">
                  <button
                    type="button"
                    onClick={() => onChange(filters, 'and')}
                    className={cn(
                      'rounded px-2 py-0.5 font-medium transition',
                      conjunction === 'and'
                        ? 'bg-white text-[#1C1B18] shadow-2xs dark:bg-[#23221E] dark:text-[#F2F0EB]'
                        : 'text-[#6E6A61] dark:text-[#A39E93]',
                    )}
                  >
                    {t('common.and')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onChange(filters, 'or')}
                    className={cn(
                      'rounded px-2 py-0.5 font-medium transition',
                      conjunction === 'or'
                        ? 'bg-white text-[#1C1B18] shadow-2xs dark:bg-[#23221E] dark:text-[#F2F0EB]'
                        : 'text-[#6E6A61] dark:text-[#A39E93]',
                    )}
                  >
                    {t('common.or')}
                  </button>
                </div>
              )}
            </div>

            {filters.length > 0 && (
              <button
                type="button"
                onClick={() => onChange([], conjunction)}
                className="inline-flex items-center gap-1 text-[11px] text-[#6E6A61] hover:text-red-600 dark:text-[#A39E93] dark:hover:text-red-400"
              >
                <X size={12} />
                {t('common.clearAll')}
              </button>
            )}
          </div>

          <div className="space-y-2">
            {filters.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#E7E5E0] py-4 text-center text-xs text-[#8C877C] dark:border-[#312F2A] dark:text-[#9E998E]">
                {t('filter.empty')}
              </div>
            ) : (
              filters.map((rule, index) => {
                const kind = getPropertyKind(rule.propertyId, schema);
                const propSchema = schema.properties.find((p) => p.id === rule.propertyId);
                const operators = getOperatorsForPropertyType(kind);

                return (
                  <div key={rule.id} className="flex flex-wrap items-center gap-1.5">
                    <span className="w-14 shrink-0 text-[11px] font-medium text-[#8C877C] dark:text-[#9E998E]">
                      {index === 0
                        ? t('common.where')
                        : conjunction === 'and'
                          ? t('common.and')
                          : t('common.or')}
                    </span>

                    <select
                      value={rule.propertyId}
                      onChange={(e) => {
                        const nextPropId = e.target.value;
                        const nextKind = getPropertyKind(nextPropId, schema);
                        const nextOps = getOperatorsForPropertyType(nextKind);
                        updateRule(rule.id, {
                          propertyId: nextPropId,
                          operator: nextOps[0]?.value ?? 'eq',
                          value: nextKind === 'checkbox' ? true : '',
                        });
                      }}
                      className="h-7 rounded-md border border-[#E7E5E0] bg-white px-2 text-xs text-[#1C1B18] focus:border-[#1C1B18] focus:outline-none dark:border-[#312F2A] dark:bg-[#1C1B18] dark:text-[#F2F0EB] dark:focus:border-[#F2F0EB]"
                    >
                      <option value="title">{t('common.title')}</option>
                      {schema.properties.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                      <option value="createdAt">{t('common.createdAt')}</option>
                      <option value="updatedAt">{t('common.updatedAt')}</option>
                    </select>

                    <select
                      value={rule.operator}
                      onChange={(e) =>
                        updateRule(rule.id, {
                          operator: e.target.value as FilterOperator,
                        })
                      }
                      className="h-7 rounded-md border border-[#E7E5E0] bg-white px-2 text-xs text-[#1C1B18] focus:border-[#1C1B18] focus:outline-none dark:border-[#312F2A] dark:bg-[#1C1B18] dark:text-[#F2F0EB] dark:focus:border-[#F2F0EB]"
                    >
                      {operators.map((op) => (
                        <option key={op.value} value={op.value}>
                          {getLocalizedOperatorLabel(locale, op.value, kind)}
                        </option>
                      ))}
                    </select>

                    <FilterValueInput
                      rule={rule}
                      propSchema={propSchema}
                      kind={kind}
                      onChange={(val) => updateRule(rule.id, { value: val })}
                    />

                    <button
                      type="button"
                      onClick={() => removeRule(rule.id)}
                      className="rounded p-1 text-[#8C877C] hover:bg-red-50 hover:text-red-600 dark:text-[#9E998E] dark:hover:bg-red-950/40 dark:hover:text-red-400"
                      aria-label={t('filter.removeFilter')}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <button
            type="button"
            onClick={addRule}
            className="mt-3 inline-flex items-center gap-1 rounded-lg border border-[#E7E5E0] bg-[#FAF9F7] px-2.5 py-1.5 text-xs font-medium text-[#1C1B18] hover:bg-[#EFECE6] dark:border-[#312F2A] dark:bg-[#21201C] dark:text-[#F2F0EB] dark:hover:bg-[#2E2C27]"
          >
            <Plus size={13} />
            <span>{t('filter.addFilter')}</span>
          </button>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
