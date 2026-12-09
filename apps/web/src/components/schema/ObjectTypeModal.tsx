import * as Dialog from '@radix-ui/react-dialog';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DEFAULT_SPACE_ID } from '@cortix/db';
import { TYPE_COLOR_SWATCHES } from '@/lib/colors';
import { EMOJI_PRESETS, ICON_NAMES, ObjectIcon } from '@/lib/icons';
import { cn } from '@/lib/cn';
import { useI18n } from '@/lib/i18n';
import { generateId } from '@cortix/core';
import { useSchemaStore } from '@/stores/useSchemaStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import type { ObjectTypeSchema, PropertySchema } from '@cortix/core';
import {
  PROPERTY_TYPE_META,
  PropertyConfigForm,
  PropertyConfigPopover,
} from './PropertyConfigPopover';

export function ObjectTypeModal() {
  const { t } = useI18n();
  const schemaModalState = useWorkspaceStore((s) => s.schemaModalState);
  const closeSchemaModal = useWorkspaceStore((s) => s.closeSchemaModal);
  const navigateToType = useWorkspaceStore((s) => s.navigateToType);
  const bumpDataVersion = useWorkspaceStore((s) => s.bumpDataVersion);

  const typesById = useSchemaStore((s) => s.typesById);
  const createType = useSchemaStore((s) => s.createType);
  const updateType = useSchemaStore((s) => s.updateType);
  const deleteType = useSchemaStore((s) => s.deleteType);
  const addProperty = useSchemaStore((s) => s.addProperty);
  const updateProperty = useSchemaStore((s) => s.updateProperty);
  const deleteProperty = useSchemaStore((s) => s.deleteProperty);

  const editingType: ObjectTypeSchema | undefined = schemaModalState.typeId
    ? typesById[schemaModalState.typeId]
    : undefined;
  const isEditing = Boolean(editingType);

  const [name, setName] = useState('');
  const [pluralName, setPluralName] = useState('');
  const [pluralTouched, setPluralTouched] = useState(false);
  const [icon, setIcon] = useState('BookOpen');
  const [color, setColor] = useState(TYPE_COLOR_SWATCHES[0]);
  const [description, setDescription] = useState('');
  const [draftProperties, setDraftProperties] = useState<PropertySchema[]>([]);
  const [addingDraftProp, setAddingDraftProp] = useState(false);
  const [editingDraftPropId, setEditingDraftPropId] = useState<string | null>(null);

  const [confirmDeleteType, setConfirmDeleteType] = useState(false);
  const [confirmDeletePropId, setConfirmDeletePropId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!schemaModalState.open) return;
    if (editingType) {
      setName(editingType.name);
      setPluralName(editingType.pluralName);
      setPluralTouched(true);
      setIcon(editingType.icon);
      setColor(editingType.color);
      setDescription(editingType.description ?? '');
      setDraftProperties(editingType.properties);
    } else {
      setName('');
      setPluralName('');
      setPluralTouched(false);
      setIcon('Sparkles');
      setColor(TYPE_COLOR_SWATCHES[0]);
      setDescription('');
      setDraftProperties([]);
    }
    setAddingDraftProp(false);
    setEditingDraftPropId(null);
  }, [schemaModalState.open, schemaModalState.typeId, editingType]);

  const properties = isEditing ? (editingType?.properties ?? []) : draftProperties;

  const handleNameChange = (val: string) => {
    setName(val);
    if (!pluralTouched && !isEditing) {
      const trimmed = val.trim();
      setPluralName(trimmed ? (trimmed.endsWith('s') ? trimmed : `${trimmed}s`) : '');
    }
  };

  const handleSaveTypeMetadata = async () => {
    const cleanName = name.trim();
    if (!cleanName) return;
    const cleanPlural = pluralName.trim() || `${cleanName}s`;

    setSaving(true);
    try {
      if (editingType) {
        await updateType({
          ...editingType,
          name: cleanName,
          pluralName: cleanPlural,
          icon,
          color,
          description: description.trim() || undefined,
        });
        bumpDataVersion();
        closeSchemaModal();
      } else {
        const created = await createType({
          spaceId: DEFAULT_SPACE_ID,
          name: cleanName,
          pluralName: cleanPlural,
          icon,
          color,
          description: description.trim() || undefined,
          properties: draftProperties,
          isSystem: false,
        });
        navigateToType(created.id);
        closeSchemaModal();
      }
    } finally {
      setSaving(false);
    }
  };

  const moveProperty = async (index: number, delta: -1 | 1) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= properties.length) return;
    const next = [...properties];
    const [item] = next.splice(index, 1);
    next.splice(targetIdx, 0, item);

    if (editingType) {
      await updateType({ ...editingType, properties: next });
      bumpDataVersion();
    } else {
      setDraftProperties(next);
    }
  };

  const toggleCardVisibility = async (prop: PropertySchema) => {
    const nextProp: PropertySchema = {
      ...prop,
      isVisibleInCard: !prop.isVisibleInCard,
    };
    if (editingType) {
      await updateProperty(editingType.id, nextProp);
      bumpDataVersion();
    } else {
      setDraftProperties((prev) =>
        prev.map((p) => (p.id === prop.id ? nextProp : p)),
      );
    }
  };

  return (
    <Dialog.Root
      open={schemaModalState.open}
      onOpenChange={(open) => {
        if (!open) closeSchemaModal();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[1px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[88dvh] w-[94vw] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-[#E7E5E0] bg-white shadow-2xl focus:outline-none max-md:inset-0 max-md:h-auto max-md:max-h-none max-md:w-full max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-none max-md:border-0">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-[#E7E5E0] px-4 py-4 md:px-6">
            <div className="flex items-center gap-2.5">
              <div
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E7E5E0]"
                style={{ backgroundColor: `${color}15` }}
              >
                <ObjectIcon icon={icon} color={color} size={19} />
              </div>
              <div>
                <Dialog.Title className="text-base font-semibold text-[#1C1B18]">
                  {isEditing
                    ? t('schemaModal.configureTitle', { name: editingType?.name ?? '' })
                    : t('schemaModal.newTitle')}
                </Dialog.Title>
                <Dialog.Description className="text-xs text-[#6E6A61]">
                  {t('schemaModal.subtitle')}
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                className="rounded-lg p-1.5 text-[#6E6A61] hover:bg-[#F2EFE9] hover:text-[#1C1B18]"
                aria-label={t('common.close')}
              >
                <X size={18} />
              </button>
            </Dialog.Close>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 space-y-5 overflow-y-auto px-4 py-5 md:px-6">
            {/* Names */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#6E6A61]">
                  {t('schemaModal.singularName')}
                </label>
                <input
                  type="text"
                  required
                  autoFocus={!isEditing}
                  value={name}
                  onChange={(e) => handleNameChange(e.target.value)}
                  placeholder={t('schemaModal.singularPlaceholder')}
                  className="w-full rounded-lg border border-[#E7E5E0] px-3 py-2 text-sm text-[#1C1B18] focus:border-[#1C1B18] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#6E6A61]">
                  {t('schemaModal.pluralName')}
                </label>
                <input
                  type="text"
                  value={pluralName}
                  onChange={(e) => {
                    setPluralTouched(true);
                    setPluralName(e.target.value);
                  }}
                  placeholder={t('schemaModal.pluralPlaceholder')}
                  className="w-full rounded-lg border border-[#E7E5E0] px-3 py-2 text-sm text-[#1C1B18] focus:border-[#1C1B18] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#6E6A61]">
                {t('schemaModal.description')}
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t('schemaModal.descriptionPlaceholder')}
                className="w-full rounded-lg border border-[#E7E5E0] px-3 py-2 text-sm text-[#1C1B18] focus:border-[#1C1B18] focus:outline-none"
              />
            </div>

            {/* Color & Icon */}
            <div className="space-y-3 rounded-xl border border-[#E7E5E0] bg-[#FAF9F7] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#6E6A61]">
                  {t('schemaModal.themeColor')}
                </span>
                <div className="flex items-center gap-1.5">
                  {TYPE_COLOR_SWATCHES.map((swatch) => (
                    <button
                      key={swatch}
                      type="button"
                      onClick={() => setColor(swatch)}
                      className={cn(
                        'h-5 w-5 rounded-full transition',
                        color === swatch
                          ? 'ring-2 ring-[#1C1B18] ring-offset-2'
                          : 'hover:scale-110',
                      )}
                      style={{ backgroundColor: swatch }}
                      aria-label={t('schemaModal.selectColorAria', { color: swatch })}
                    />
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-xs font-medium text-[#6E6A61]">
                    {t('schemaModal.iconLabel')}
                  </span>
                  <input
                    type="text"
                    value={icon}
                    onChange={(e) => setIcon(e.target.value)}
                    placeholder={t('schemaModal.iconPlaceholder')}
                    className="w-28 rounded border border-[#E7E5E0] bg-white px-2 py-0.5 text-center text-xs focus:border-[#1C1B18] focus:outline-none"
                  />
                </div>
                <div className="flex flex-wrap gap-1">
                  {EMOJI_PRESETS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setIcon(em)}
                      className={cn(
                        'flex h-7 w-7 items-center justify-center rounded-md text-sm transition',
                        icon === em
                          ? 'bg-white shadow-xs ring-1 ring-[#1C1B18]'
                          : 'hover:bg-white/80',
                      )}
                    >
                      {em}
                    </button>
                  ))}
                  {ICON_NAMES.slice(0, 16).map((iconName) => (
                    <button
                      key={iconName}
                      type="button"
                      onClick={() => setIcon(iconName)}
                      className={cn(
                        'flex h-7 w-7 items-center justify-center rounded-md transition',
                        icon === iconName
                          ? 'bg-white shadow-xs ring-1 ring-[#1C1B18]'
                          : 'hover:bg-white/80',
                      )}
                      title={iconName}
                    >
                      <ObjectIcon icon={iconName} color={color} size={15} />
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Properties Section */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-[#1C1B18]">
                    {t('schemaModal.propertiesHeading', { count: properties.length })}
                  </h3>
                  <p className="text-xs text-[#6E6A61]">
                    {t('schemaModal.propertiesSubheading')}
                  </p>
                </div>

                {isEditing ? (
                  <PropertyConfigPopover
                    currentTypeId={editingType?.id}
                    onSave={async (prop) => {
                      if (!editingType) return;
                      await addProperty(editingType.id, prop);
                      bumpDataVersion();
                    }}
                    trigger={
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E7E5E0] bg-[#F9F8F6] px-2.5 py-1.5 text-xs font-medium text-[#1C1B18] transition hover:bg-[#EFECE6]"
                      >
                        <Plus size={14} />
                        <span>{t('schemaModal.addProperty')}</span>
                      </button>
                    }
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setAddingDraftProp(true);
                      setEditingDraftPropId(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E7E5E0] bg-[#F9F8F6] px-2.5 py-1.5 text-xs font-medium text-[#1C1B18] transition hover:bg-[#EFECE6]"
                  >
                    <Plus size={14} />
                    <span>{t('schemaModal.addProperty')}</span>
                  </button>
                )}
              </div>

              {addingDraftProp && !isEditing && (
                <div className="mb-3 rounded-xl border border-[#1C1B18]/20 bg-[#FAF9F7] p-3.5">
                  <PropertyConfigForm
                    onSave={(prop) => {
                      setDraftProperties((prev) => [
                        ...prev,
                        { ...prop, id: prop.id || generateId('prop') },
                      ]);
                      setAddingDraftProp(false);
                    }}
                    onCancel={() => setAddingDraftProp(false)}
                  />
                </div>
              )}

              <div className="divide-y divide-[#EFECE6] rounded-xl border border-[#E7E5E0]">
                {properties.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#8C877C]">
                    {t('schemaModal.noProperties')}
                  </div>
                ) : (
                  properties.map((prop, idx) => {
                    const meta = PROPERTY_TYPE_META[prop.type];
                    const TypeIcon = meta.icon;
                    const isEditingDraft = !isEditing && editingDraftPropId === prop.id;

                    if (isEditingDraft) {
                      return (
                        <div key={prop.id} className="bg-[#FAF9F7] p-3.5">
                          <PropertyConfigForm
                            existingProperty={prop}
                            onSave={(updated) => {
                              setDraftProperties((prev) =>
                                prev.map((p) => (p.id === prop.id ? updated : p)),
                              );
                              setEditingDraftPropId(null);
                            }}
                            onCancel={() => setEditingDraftPropId(null)}
                          />
                        </div>
                      );
                    }

                    return (
                      <div
                        key={prop.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 hover:bg-[#FAF9F7]"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <TypeIcon size={14} className="shrink-0 text-[#6E6A61]" />
                          <span className="truncate text-sm font-medium text-[#1C1B18]">
                            {prop.name}
                          </span>
                          <span className="rounded bg-[#F2EFE9] px-1.5 py-0.5 text-[11px] text-[#6E6A61]">
                            {t(`propertyTypes.${prop.type}`)}
                          </span>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => toggleCardVisibility(prop)}
                            className={cn(
                              'rounded p-1 transition',
                              prop.isVisibleInCard
                                ? 'text-amber-600 hover:bg-amber-50'
                                : 'text-[#A8A296] hover:bg-[#EFECE6]',
                            )}
                            title={
                              prop.isVisibleInCard
                                ? t('schemaModal.visibleOnCards')
                                : t('schemaModal.hiddenOnCards')
                            }
                          >
                            {prop.isVisibleInCard ? <Eye size={14} /> : <EyeOff size={14} />}
                          </button>

                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveProperty(idx, -1)}
                            className="rounded p-1 text-[#6E6A61] hover:bg-[#EFECE6] disabled:opacity-30"
                            title={t('schemaModal.moveUp')}
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            disabled={idx === properties.length - 1}
                            onClick={() => moveProperty(idx, 1)}
                            className="rounded p-1 text-[#6E6A61] hover:bg-[#EFECE6] disabled:opacity-30"
                            title={t('schemaModal.moveDown')}
                          >
                            <ArrowDown size={13} />
                          </button>

                          {isEditing ? (
                            <PropertyConfigPopover
                              existingProperty={prop}
                              currentTypeId={editingType?.id}
                              onSave={async (updated) => {
                                if (!editingType) return;
                                await updateProperty(editingType.id, updated);
                                bumpDataVersion();
                              }}
                              onDelete={async () => {
                                if (!editingType) return;
                                await deleteProperty(editingType.id, prop.id);
                                bumpDataVersion();
                              }}
                              trigger={
                                <button
                                  type="button"
                                  className="rounded p-1 text-[#6E6A61] hover:bg-[#EFECE6] hover:text-[#1C1B18]"
                                  title={t('schemaModal.editProperty')}
                                >
                                  <Pencil size={13} />
                                </button>
                              }
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => setEditingDraftPropId(prop.id)}
                              className="rounded p-1 text-[#6E6A61] hover:bg-[#EFECE6] hover:text-[#1C1B18]"
                              title={t('schemaModal.editProperty')}
                            >
                              <Pencil size={13} />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              if (isEditing) {
                                setConfirmDeletePropId(prop.id);
                              } else {
                                setDraftProperties((prev) =>
                                  prev.filter((p) => p.id !== prop.id),
                                );
                              }
                            }}
                            className="rounded p-1 text-[#8C877C] hover:bg-red-50 hover:text-red-600"
                            title={t('schemaModal.deleteProperty')}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E7E5E0] bg-[#FAF9F7] px-4 py-3.5 md:px-6">
            {isEditing && !editingType?.isSystem ? (
              <button
                type="button"
                onClick={() => setConfirmDeleteType(true)}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
              >
                <Trash2 size={14} />
                <span>{t('schemaModal.deleteType')}</span>
              </button>
            ) : (
              <span className="text-xs text-[#8C877C]">
                {editingType?.isSystem ? t('schemaModal.systemTypeHint') : ''}
              </span>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={closeSchemaModal}
                className="rounded-lg border border-[#E7E5E0] bg-white px-3.5 py-1.5 text-sm font-medium text-[#1C1B18] hover:bg-[#F9F8F6]"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={() => void handleSaveTypeMetadata()}
                disabled={saving || !name.trim()}
                className="rounded-lg bg-[#1C1B18] px-4 py-1.5 text-sm font-medium text-white transition hover:bg-[#33312C] disabled:opacity-50"
              >
                {saving
                  ? t('common.saving')
                  : isEditing
                    ? t('schemaModal.saveChanges')
                    : t('schemaModal.createObjectType')}
              </button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>

      <ConfirmDialog
        open={confirmDeleteType}
        onOpenChange={setConfirmDeleteType}
        title={t('schemaModal.confirmDeleteTypeTitle', {
          name: editingType?.name ?? '',
        })}
        description={t('schemaModal.confirmDeleteTypeDesc')}
        confirmLabel={t('schemaModal.deleteType')}
        destructive
        onConfirm={async () => {
          if (!editingType) return;
          await deleteType(editingType.id);
          bumpDataVersion();
          closeSchemaModal();
        }}
      />

      <ConfirmDialog
        open={Boolean(confirmDeletePropId)}
        onOpenChange={(open) => {
          if (!open) setConfirmDeletePropId(null);
        }}
        title={t('schemaModal.confirmDeletePropTitle')}
        description={t('schemaModal.confirmDeletePropDesc')}
        confirmLabel={t('schemaModal.deleteProperty')}
        destructive
        onConfirm={async () => {
          if (!editingType || !confirmDeletePropId) return;
          await deleteProperty(editingType.id, confirmDeletePropId);
          setConfirmDeletePropId(null);
          bumpDataVersion();
        }}
      />
    </Dialog.Root>
  );
}
