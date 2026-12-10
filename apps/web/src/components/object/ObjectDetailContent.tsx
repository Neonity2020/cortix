import * as Popover from '@radix-ui/react-popover';
import {
  ArrowLeft,
  ExternalLink,
  Image as ImageIcon,
  Maximize2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PropertyRenderer } from '@/components/properties/registry';
import {
  PROPERTY_TYPE_META,
  PropertyConfigPopover,
} from '@/components/schema/PropertyConfigPopover';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { objectRepo } from '@cortix/db';
import { EMOJI_PRESETS, ICON_NAMES, ObjectIcon } from '@/lib/icons';
import { cn } from '@/lib/cn';
import { useI18n } from '@/lib/i18n';
import { debounce, extractUniqueNoteLinks, formatTimestamp } from '@cortix/core';
import { useSchemaStore } from '@/stores/useSchemaStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import type { ObjectId, PropertyId, PropertyValue, SpaceObject } from '@cortix/core';
import { NoteBodyPreview } from './NoteBodyPreview';
import { ReferencedBySection } from './ReferencedBySection';

const COVER_PRESETS = [
  'linear-gradient(135deg, #fef3c7 0%, #fde68a 100%)',
  'linear-gradient(135deg, #e0f2fe 0%, #bae6fd 100%)',
  'linear-gradient(135deg, #ede9fe 0%, #ddd6fe 100%)',
  'linear-gradient(135deg, #fce7f3 0%, #fbcfe8 100%)',
];

interface ObjectDetailContentProps {
  objectId: ObjectId;
  isModal?: boolean;
  canGoBack?: boolean;
  backStackDepth?: number;
  onBack?: () => void;
  onExpand?: () => void;
  onClose?: () => void;
  onOpenObject: (objectId: ObjectId) => void;
}

export function ObjectDetailContent({
  objectId,
  isModal = false,
  canGoBack = false,
  backStackDepth = 0,
  onBack,
  onExpand,
  onClose,
  onOpenObject,
}: ObjectDetailContentProps) {
  const { t } = useI18n();
  const typesById = useSchemaStore((s) => s.typesById);
  const addProperty = useSchemaStore((s) => s.addProperty);
  const upsertSummary = useSchemaStore((s) => s.upsertSummary);
  const removeSummary = useSchemaStore((s) => s.removeSummary);
  const refreshCounts = useSchemaStore((s) => s.refreshCounts);

  const navigateToType = useWorkspaceStore((s) => s.navigateToType);
  const bumpDataVersion = useWorkspaceStore((s) => s.bumpDataVersion);
  const dataVersion = useWorkspaceStore((s) => s.dataVersion);

  const [obj, setObj] = useState<SpaceObject | null>(null);
  const [loading, setLoading] = useState(true);
  const [titleDraft, setTitleDraft] = useState('');
  const [bodyDraft, setBodyDraft] = useState('');
  const [bodyMode, setBodyMode] = useState<'write' | 'preview'>('write');
  const [coverUrlDraft, setCoverUrlDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const loadedObjectIdRef = useRef<ObjectId | null>(null);
  const titleFocusedRef = useRef(false);
  const bodyFocusedRef = useRef(false);

  useEffect(() => {
    let active = true;
    const isSameObject = loadedObjectIdRef.current === objectId;
    if (!isSameObject) {
      setLoading(true);
    }
    void objectRepo.getObjectById(objectId).then((loaded) => {
      if (!active) return;
      loadedObjectIdRef.current = objectId;
      setObj(loaded);
      if (!isSameObject || !titleFocusedRef.current) {
        setTitleDraft(loaded?.title ?? '');
      }
      if (!isSameObject || !bodyFocusedRef.current) {
        setBodyDraft(loaded?.plainBody ?? '');
      }
      if (!isSameObject) {
        setCoverUrlDraft(loaded?.coverImage ?? '');
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [objectId, dataVersion]);

  const schema = obj ? typesById[obj.typeId] : undefined;
  const detectedLinks = useMemo(() => extractUniqueNoteLinks(bodyDraft), [bodyDraft]);

  const debouncedSaveTitleAndBody = useMemo(
    () =>
      debounce(async (targetObj: SpaceObject, nextTitle: string, nextBody: string) => {
        if (!schema) return;
        const saved = await objectRepo.updateObject(
          { ...targetObj, title: nextTitle, plainBody: nextBody },
          schema,
        );
        setObj(saved);
        upsertSummary({
          id: saved.id,
          typeId: saved.typeId,
          title: saved.title,
          icon: saved.icon,
        });
        bumpDataVersion();
      }, 350),
    [schema, upsertSummary, bumpDataVersion],
  );

  useEffect(() => () => debouncedSaveTitleAndBody.cancel(), [debouncedSaveTitleAndBody]);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-[#8C877C]">
        {t('detail.loadingObject')}
      </div>
    );
  }

  if (!obj || !schema) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-2 text-sm text-[#6E6A61]">
        <p>{t('detail.objectNotFound')}</p>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#E7E5E0] px-3 py-1 text-xs"
          >
            {t('common.close')}
          </button>
        )}
      </div>
    );
  }

  const handlePropertyChange = async (propertyId: PropertyId, value: PropertyValue) => {
    const saved = await objectRepo.updateObjectProperty(
      obj.id,
      propertyId,
      value,
      schema,
    );
    setObj(saved);
    bumpDataVersion();
  };

  const handleIconChange = async (nextIcon: string) => {
    const saved = await objectRepo.updateObject({ ...obj, icon: nextIcon }, schema);
    setObj(saved);
    upsertSummary({
      id: saved.id,
      typeId: saved.typeId,
      title: saved.title,
      icon: saved.icon,
    });
    bumpDataVersion();
  };

  const handleCoverChange = async (nextCover?: string) => {
    setCoverUrlDraft(nextCover ?? '');
    const saved = await objectRepo.updateObject(
      { ...obj, coverImage: nextCover },
      schema,
    );
    setObj(saved);
    bumpDataVersion();
  };

  const handleDeleteObject = async () => {
    await objectRepo.deleteObject(obj.id);
    removeSummary(obj.id);
    await refreshCounts();
    bumpDataVersion();
    if (onClose) {
      onClose();
    } else {
      navigateToType(schema.id);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-white">
      {/* Top Action Bar */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#EFECE6] px-5 py-3">
        <div className="flex min-w-0 items-center gap-2">
          {canGoBack && onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E7E5E0] bg-[#FAF9F7] px-2 py-1 text-xs font-medium text-[#1C1B18] transition hover:bg-[#EFECE6]"
            >
              <ArrowLeft size={13} />
              <span>{t('detail.backCount', { count: backStackDepth - 1 })}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => navigateToType(schema.id)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E7E5E0] bg-[#FAF9F7] px-2.5 py-1 text-xs font-medium text-[#1C1B18] transition hover:bg-[#EFECE6]"
          >
            <ObjectIcon icon={schema.icon} color={schema.color} size={13} />
            <span>{schema.name}</span>
          </button>
        </div>

        <div className="flex items-center gap-1">
          <Popover.Root>
            <Popover.Trigger asChild>
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[#6E6A61] hover:bg-[#F2EFE9] hover:text-[#1C1B18]"
                title={t('detail.setCoverTitle')}
              >
                <ImageIcon size={14} />
                <span className="hidden sm:inline">{t('detail.cover')}</span>
              </button>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                align="end"
                sideOffset={6}
                className="z-[60] w-64 max-w-[calc(100vw-1rem)] rounded-xl border border-[#E7E5E0] bg-white p-3 shadow-xl"
              >
                <div className="mb-2 text-xs font-semibold text-[#1C1B18]">
                  {t('detail.cardCover')}
                </div>
                <div className="mb-2 grid grid-cols-4 gap-1.5">
                  {COVER_PRESETS.map((grad) => (
                    <button
                      key={grad}
                      type="button"
                      onClick={() => void handleCoverChange(grad)}
                      className="h-7 rounded-md border border-[#E7E5E0]"
                      style={{ background: grad }}
                      title={t('detail.applyGradient')}
                    />
                  ))}
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={coverUrlDraft}
                    onChange={(e) => setCoverUrlDraft(e.target.value)}
                    placeholder={t('detail.coverUrlPlaceholder')}
                    className="min-w-0 flex-1 rounded-md border border-[#E7E5E0] px-2 py-1 text-xs focus:border-[#1C1B18] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCoverChange(coverUrlDraft.trim() || undefined)}
                    className="rounded-md bg-[#1C1B18] px-2 py-1 text-xs font-medium text-white"
                  >
                    {t('common.set')}
                  </button>
                </div>
                {obj.coverImage && (
                  <button
                    type="button"
                    onClick={() => void handleCoverChange(undefined)}
                    className="mt-2 w-full rounded-md py-1 text-xs text-red-600 hover:bg-red-50"
                  >
                    {t('detail.removeCover')}
                  </button>
                )}
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>

          {isModal && onExpand && (
            <button
              type="button"
              onClick={onExpand}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[#6E6A61] hover:bg-[#F2EFE9] hover:text-[#1C1B18]"
              title={t('detail.expandFullPage')}
            >
              <Maximize2 size={14} />
              <span className="hidden sm:inline">{t('detail.fullPage')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="rounded-lg p-1.5 text-[#8C877C] hover:bg-red-50 hover:text-red-600"
            title={t('detail.deleteObject')}
          >
            <Trash2 size={14} />
          </button>

          {isModal && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-[#6E6A61] hover:bg-[#F2EFE9] hover:text-[#1C1B18]"
              aria-label={t('detail.closeModalAria')}
            >
              <X size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Document Body */}
      <div className="flex-1 overflow-y-auto">
        {obj.coverImage &&
          (obj.coverImage.startsWith('linear-gradient') ? (
            <div className="h-24 w-full" style={{ background: obj.coverImage }} />
          ) : (
            <img
              src={obj.coverImage}
              alt=""
              className="h-32 w-full object-cover"
            />
          ))}

        <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 md:px-6">
          {/* Icon + Borderless Title */}
          <div className="flex items-start gap-3">
            <Popover.Root>
              <Popover.Trigger asChild>
                <button
                  type="button"
                  className="mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E7E5E0] bg-[#FAF9F7] transition hover:bg-[#EFECE6]"
                  title={t('detail.changeIcon')}
                >
                  <ObjectIcon
                    icon={obj.icon ?? schema.icon}
                    color={schema.color}
                    size={22}
                  />
                </button>
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Content
                  align="start"
                  sideOffset={6}
                  className="z-[60] w-64 max-w-[calc(100vw-1rem)] rounded-xl border border-[#E7E5E0] bg-white p-2.5 shadow-xl"
                >
                  <div className="flex flex-wrap gap-1">
                    {EMOJI_PRESETS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => void handleIconChange(em)}
                        className="flex h-7 w-7 items-center justify-center rounded hover:bg-[#F2EFE9]"
                      >
                        {em}
                      </button>
                    ))}
                    {ICON_NAMES.slice(0, 12).map((name) => (
                      <button
                        key={name}
                        type="button"
                        onClick={() => void handleIconChange(name)}
                        className="flex h-7 w-7 items-center justify-center rounded hover:bg-[#F2EFE9]"
                      >
                        <ObjectIcon icon={name} color={schema.color} size={15} />
                      </button>
                    ))}
                  </div>
                </Popover.Content>
              </Popover.Portal>
            </Popover.Root>

            <div className="min-w-0 flex-1">
              <input
                type="text"
                value={titleDraft}
                onFocus={() => {
                  titleFocusedRef.current = true;
                }}
                onChange={(e) => {
                  const next = e.target.value;
                  setTitleDraft(next);
                  debouncedSaveTitleAndBody(obj, next, bodyDraft);
                }}
                onBlur={() => {
                  titleFocusedRef.current = false;
                  const normalizedTitle = titleDraft.trim() || t('common.untitled');
                  if (normalizedTitle !== obj.title) {
                    debouncedSaveTitleAndBody.cancel();
                    const optimisticObj = { ...obj, title: normalizedTitle, plainBody: bodyDraft };
                    setObj(optimisticObj);
                    upsertSummary({
                      id: obj.id,
                      typeId: obj.typeId,
                      title: normalizedTitle,
                      icon: obj.icon,
                    });
                    void objectRepo
                      .updateObject(optimisticObj, schema)
                      .then((saved) => {
                        setObj(saved);
                        bumpDataVersion();
                      });
                  }
                }}
                placeholder={t('common.untitled')}
                className="w-full border-0 bg-transparent text-2xl font-bold tracking-tight text-[#1C1B18] placeholder:text-[#C9C3B8] focus:outline-none"
              />
              <div className="mt-1 text-[11px] text-[#9E998E]">
                {t('detail.createdUpdated', {
                  created: formatTimestamp(obj.createdAt),
                  updated: formatTimestamp(obj.updatedAt),
                })}
              </div>
            </div>
          </div>

          {/* Properties Panel */}
          <section className="rounded-xl border border-[#E7E5E0] bg-white">
            <div className="divide-y divide-[#F2EFE9]">
              {schema.properties.map((prop) => {
                const meta = PROPERTY_TYPE_META[prop.type];
                const Icon = meta.icon;
                return (
                  <div
                    key={prop.id}
                    className="grid max-md:grid-cols-[110px_1fr] md:grid-cols-[150px_1fr] items-center gap-3 px-3.5 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2 text-xs font-medium text-[#6E6A61]">
                      <Icon size={13} className="shrink-0 text-[#8C877C]" />
                      <span className="truncate">{prop.name}</span>
                    </div>
                    <div className="min-w-0">
                      <PropertyRenderer
                        typeId={schema.id}
                        property={prop}
                        value={obj.properties[prop.id]}
                        mode="field"
                        onChange={(val) => void handlePropertyChange(prop.id, val)}
                        onOpenObject={onOpenObject}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="border-t border-[#F2EFE9] px-3 py-2">
              <PropertyConfigPopover
                currentTypeId={schema.id}
                align="start"
                onSave={async (prop) => {
                  await addProperty(schema.id, prop);
                  bumpDataVersion();
                }}
                trigger={
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-[#6E6A61] transition hover:bg-[#F2EFE9] hover:text-[#1C1B18]"
                  >
                    <Plus size={13} />
                    <span>{t('detail.addProperty')}</span>
                  </button>
                }
              />
            </div>
          </section>

          {/* Referenced By (Reverse Relations) */}
          <ReferencedBySection objectId={obj.id} onOpenObject={onOpenObject} />

          {/* Body Placeholder */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wide text-[#6E6A61] uppercase">
                {t('detail.notes')}
              </span>
              <div className="inline-flex rounded-md border border-[#E7E5E0] bg-[#FAF9F7] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setBodyMode('write')}
                  className={cn(
                    'rounded px-2 py-0.5 font-medium',
                    bodyMode === 'write' ? 'bg-white text-[#1C1B18]' : 'text-[#6E6A61]',
                  )}
                >
                  {t('detail.write')}
                </button>
                <button
                  type="button"
                  onClick={() => setBodyMode('preview')}
                  className={cn(
                    'rounded px-2 py-0.5 font-medium',
                    bodyMode === 'preview' ? 'bg-white text-[#1C1B18]' : 'text-[#6E6A61]',
                  )}
                >
                  {t('detail.preview')}
                </button>
              </div>
            </div>

            {bodyMode === 'write' ? (
              <div className="space-y-2">
                <textarea
                  value={bodyDraft}
                  onFocus={() => {
                    bodyFocusedRef.current = true;
                  }}
                  onBlur={() => {
                    bodyFocusedRef.current = false;
                  }}
                  onChange={(e) => {
                    const next = e.target.value;
                    setBodyDraft(next);
                    debouncedSaveTitleAndBody(obj, titleDraft, next);
                  }}
                  rows={8}
                  placeholder={t('detail.notesPlaceholder')}
                  className="min-h-[180px] w-full resize-y rounded-xl border border-[#E7E5E0] bg-[#FAF9F7]/40 p-3.5 text-sm leading-relaxed text-[#1C1B18] placeholder:text-[#A8A296] focus:border-[#1C1B18] focus:bg-white focus:outline-none"
                />
                {detectedLinks.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#E7E5E0] bg-[#FAF9F7] px-3 py-2">
                    <span className="text-[11px] font-medium text-[#6E6A61]">
                      {t('detail.detectedLinks', { count: detectedLinks.length })}
                    </span>
                    {detectedLinks.map((link) => (
                      <a
                        key={link.href}
                        href={link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex max-w-full items-center gap-1 rounded-full border border-sky-200 bg-white px-2.5 py-0.5 text-xs font-medium text-sky-700 transition hover:border-sky-300 hover:bg-sky-50"
                        title={link.href}
                      >
                        <span className="max-w-[220px] truncate">{link.label}</span>
                        <ExternalLink size={11} className="shrink-0" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="min-h-[180px] rounded-xl border border-[#E7E5E0] bg-white p-4 text-sm leading-relaxed text-[#1C1B18]">
                <NoteBodyPreview
                  text={bodyDraft}
                  emptyLabel={t('detail.nothingWritten')}
                />
              </div>
            )}
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={t('detail.confirmDeleteTitle', {
          name: obj.title || t('common.untitled'),
        })}
        description={t('detail.confirmDeleteDesc')}
        confirmLabel={t('detail.confirmDeleteAction')}
        destructive
        onConfirm={handleDeleteObject}
      />
    </div>
  );
}
