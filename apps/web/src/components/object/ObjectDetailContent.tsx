import * as Popover from '@radix-ui/react-popover';
import {
  ArrowLeft,
  ExternalLink,
  Image as ImageIcon,
  Maximize2,
  Plus,
  Trash2,
  X,
  Youtube,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { PropertyRenderer } from '@/components/properties/registry';
import {
  PROPERTY_TYPE_META,
  PropertyConfigPopover,
} from '@/components/schema/PropertyConfigPopover';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

const MarkdownEditor = lazy(() =>
  import('@/components/editor/MarkdownEditor').then((m) => ({
    default: m.MarkdownEditor,
  })),
);
import { objectRepo } from '@cortix/db';
import { EMOJI_PRESETS, ICON_NAMES, ObjectIcon } from '@/lib/icons';
import { useI18n } from '@/lib/i18n';
import { fetchYouTubeMetadata } from '@/lib/youtube';
import {
  YOUTUBE_CHANNEL_PROP_ID,
  YOUTUBE_TYPE_ID,
  YOUTUBE_URL_PROP_ID,
  debounce,
  extractUniqueNoteLinks,
  findYouTubeUrlInObject,
  formatTimestamp,
  type ParsedYouTubeUrl,
} from '@cortix/core';
import { useSchemaStore } from '@/stores/useSchemaStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import type { ObjectId, PropertyId, PropertyValue, SpaceObject } from '@cortix/core';
import { ReferencedBySection } from './ReferencedBySection';
import { YouTubePlayerCard } from './YouTubePlayerCard';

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
  const [coverUrlDraft, setCoverUrlDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [ytSyncing, setYtSyncing] = useState(false);
  const [ytSyncError, setYtSyncError] = useState<string | null>(null);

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
      if (!isSameObject) {
        setYtSyncError(null);
      }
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
  const youtubeVideo = useMemo(
    () => (obj && schema ? findYouTubeUrlInObject(schema, obj) : null),
    [schema, obj],
  );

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

  useEffect(() => () => debouncedSaveTitleAndBody.flush(), [debouncedSaveTitleAndBody]);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-[#8C877C] dark:text-[#9E998E]">
        {t('detail.loadingObject')}
      </div>
    );
  }

  if (!obj || !schema) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-2 text-sm text-[#6E6A61] dark:text-[#A39E93]">
        <p>{t('detail.objectNotFound')}</p>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#E7E5E0] px-3 py-1 text-xs dark:border-[#3A3731] dark:text-[#F2F0EB]"
          >
            {t('common.close')}
          </button>
        )}
      </div>
    );
  }

  const handleSyncYouTubeMetadata = async (
    targetObj: SpaceObject,
    parsed: ParsedYouTubeUrl,
    overwriteExisting: boolean,
  ) => {
    setYtSyncing(true);
    setYtSyncError(null);
    try {
      const meta = await fetchYouTubeMetadata(parsed.canonicalUrl);
      if (!meta) {
        if (overwriteExisting) {
          setYtSyncError(t('youtube.metadataFetchFailed'));
        }
        return;
      }

      const defaultPrefix = t('table.untitledPrefix', { name: schema.name });
      const trimmedTitle = targetObj.title.trim();
      const isDefaultTitle =
        !trimmedTitle ||
        trimmedTitle === defaultPrefix ||
        trimmedTitle === 'Untitled' ||
        trimmedTitle === 'Untitled YouTube' ||
        trimmedTitle === '未命名 YouTube' ||
        trimmedTitle === '无标题';

      const nextTitle =
        meta.title && (overwriteExisting || isDefaultTitle)
          ? meta.title
          : targetObj.title;

      const hasChannelProp = schema.properties.some(
        (p) => p.id === YOUTUBE_CHANNEL_PROP_ID,
      );
      const currentChannel = targetObj.properties[YOUTUBE_CHANNEL_PROP_ID];
      const hasChannelValue =
        typeof currentChannel === 'string' && currentChannel.trim().length > 0;

      const nextProperties = { ...targetObj.properties };
      let channelChanged = false;
      if (
        hasChannelProp &&
        meta.authorName &&
        (overwriteExisting || !hasChannelValue) &&
        currentChannel !== meta.authorName
      ) {
        nextProperties[YOUTUBE_CHANNEL_PROP_ID] = meta.authorName;
        channelChanged = true;
      }

      if (nextTitle === targetObj.title && !channelChanged) {
        return;
      }

      const saved = await objectRepo.updateObject(
        {
          ...targetObj,
          title: nextTitle,
          properties: nextProperties,
        },
        schema,
      );
      setObj(saved);
      if (overwriteExisting || !titleFocusedRef.current) {
        setTitleDraft(saved.title);
      }
      upsertSummary({
        id: saved.id,
        typeId: saved.typeId,
        title: saved.title,
        icon: saved.icon,
      });
      bumpDataVersion();
    } finally {
      setYtSyncing(false);
    }
  };

  const handlePropertyChange = async (propertyId: PropertyId, value: PropertyValue) => {
    const saved = await objectRepo.updateObjectProperty(
      obj.id,
      propertyId,
      value,
      schema,
    );
    setObj(saved);
    bumpDataVersion();

    if (propertyId === YOUTUBE_URL_PROP_ID && typeof value === 'string') {
      const parsed = findYouTubeUrlInObject(schema, saved);
      if (parsed) {
        void handleSyncYouTubeMetadata(saved, parsed, false);
      }
    }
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
    <div className="flex h-full flex-col overflow-hidden bg-white dark:bg-[#1C1B18]">
      {/* Top Action Bar */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#EFECE6] px-5 py-3 dark:border-[#2A2824]">
        <div className="flex min-w-0 items-center gap-2">
          {canGoBack && onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E7E5E0] bg-[#FAF9F7] px-2 py-1 text-xs font-medium text-[#1C1B18] transition hover:bg-[#EFECE6] dark:border-[#35332D] dark:bg-[#23221E] dark:text-[#F2F0EB] dark:hover:bg-[#2E2C27]"
            >
              <ArrowLeft size={13} />
              <span>{t('detail.backCount', { count: backStackDepth - 1 })}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => navigateToType(schema.id)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E7E5E0] bg-[#FAF9F7] px-2.5 py-1 text-xs font-medium text-[#1C1B18] transition hover:bg-[#EFECE6] dark:border-[#35332D] dark:bg-[#23221E] dark:text-[#F2F0EB] dark:hover:bg-[#2E2C27]"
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
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[#6E6A61] hover:bg-[#F2EFE9] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:bg-[#2C2A25] dark:hover:text-[#F2F0EB]"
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
                className="z-[60] w-64 max-w-[calc(100vw-1rem)] rounded-xl border border-[#E7E5E0] bg-white p-3 shadow-xl dark:border-[#312F2A] dark:bg-[#23221E]"
              >
                <div className="mb-2 text-xs font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
                  {t('detail.cardCover')}
                </div>
                <div className="mb-2 grid grid-cols-4 gap-1.5">
                  {COVER_PRESETS.map((grad) => (
                    <button
                      key={grad}
                      type="button"
                      onClick={() => void handleCoverChange(grad)}
                      className="h-7 rounded-md border border-[#E7E5E0] dark:border-[#3A3731]"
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
                    className="min-w-0 flex-1 rounded-md border border-[#E7E5E0] bg-white px-2 py-1 text-xs text-[#1C1B18] focus:border-[#1C1B18] focus:outline-none dark:border-[#3A3731] dark:bg-[#1C1B18] dark:text-[#F2F0EB] dark:focus:border-[#F2F0EB]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCoverChange(coverUrlDraft.trim() || undefined)}
                    className="rounded-md bg-[#1C1B18] px-2 py-1 text-xs font-medium text-white dark:bg-[#F2F0EB] dark:text-[#1C1B18]"
                  >
                    {t('common.set')}
                  </button>
                </div>
                {obj.coverImage && (
                  <button
                    type="button"
                    onClick={() => void handleCoverChange(undefined)}
                    className="mt-2 w-full rounded-md py-1 text-xs text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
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
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[#6E6A61] hover:bg-[#F2EFE9] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:bg-[#2C2A25] dark:hover:text-[#F2F0EB]"
              title={t('detail.expandFullPage')}
            >
              <Maximize2 size={14} />
              <span className="hidden sm:inline">{t('detail.fullPage')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="rounded-lg p-1.5 text-[#8C877C] hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
            title={t('detail.deleteObject')}
          >
            <Trash2 size={14} />
          </button>

          {isModal && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-[#6E6A61] hover:bg-[#F2EFE9] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:bg-[#2C2A25] dark:hover:text-[#F2F0EB]"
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
                  className="mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E7E5E0] bg-[#FAF9F7] transition hover:bg-[#EFECE6] dark:border-[#312F2A] dark:bg-[#23221E] dark:hover:bg-[#2E2C27]"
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
                  className="z-[60] max-h-72 w-64 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl border border-[#E7E5E0] bg-white p-2.5 shadow-xl dark:border-[#312F2A] dark:bg-[#23221E]"
                >
                  <div className="flex flex-wrap gap-1">
                    {EMOJI_PRESETS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => void handleIconChange(em)}
                        className="flex h-7 w-7 items-center justify-center rounded hover:bg-[#F2EFE9] dark:hover:bg-[#2E2C27]"
                      >
                        {em}
                      </button>
                    ))}
                    {ICON_NAMES.map((name) => (
                      <button
                        key={name}
                        type="button"
                        title={name}
                        onClick={() => void handleIconChange(name)}
                        className="flex h-7 w-7 items-center justify-center rounded hover:bg-[#F2EFE9] dark:hover:bg-[#2E2C27]"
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
                className="w-full border-0 bg-transparent text-2xl font-bold tracking-tight text-[#1C1B18] placeholder:text-[#C9C3B8] focus:outline-none dark:text-[#F2F0EB] dark:placeholder:text-[#57544D]"
              />
              <div className="mt-1 text-[11px] text-[#9E998E] dark:text-[#7D786E]">
                {t('detail.createdUpdated', {
                  created: formatTimestamp(obj.createdAt),
                  updated: formatTimestamp(obj.updatedAt),
                })}
              </div>
            </div>
          </div>

          {/* Properties Panel */}
          <section className="rounded-xl border border-[#E7E5E0] bg-white dark:border-[#312F2A] dark:bg-[#21201C]">
            <div className="divide-y divide-[#F2EFE9] dark:divide-[#2A2824]">
              {schema.properties.map((prop) => {
                const meta = PROPERTY_TYPE_META[prop.type];
                const Icon = meta.icon;
                return (
                  <div
                    key={prop.id}
                    className="grid max-md:grid-cols-[110px_1fr] md:grid-cols-[150px_1fr] items-center gap-3 px-3.5 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2 text-xs font-medium text-[#6E6A61] dark:text-[#A39E93]">
                      <Icon size={13} className="shrink-0 text-[#8C877C] dark:text-[#7D786E]" />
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

            <div className="border-t border-[#F2EFE9] px-3 py-2 dark:border-[#2A2824]">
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
                    className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-[#6E6A61] transition hover:bg-[#F2EFE9] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:bg-[#2C2A25] dark:hover:text-[#F2F0EB]"
                  >
                    <Plus size={13} />
                    <span>{t('detail.addProperty')}</span>
                  </button>
                }
              />
            </div>
          </section>

          {/* Embedded YouTube Player / Hint */}
          {youtubeVideo ? (
            <YouTubePlayerCard
              video={youtubeVideo}
              title={obj.title}
              syncing={ytSyncing}
              syncError={ytSyncError}
              onSyncMetadata={
                schema.id === YOUTUBE_TYPE_ID
                  ? () => void handleSyncYouTubeMetadata(obj, youtubeVideo, true)
                  : undefined
              }
            />
          ) : schema.id === YOUTUBE_TYPE_ID ? (
            <div className="flex items-center gap-2 rounded-xl border border-dashed border-[#E7E5E0] bg-[#FAF9F7] px-3.5 py-2.5 text-xs text-[#6E6A61] dark:border-[#312F2A] dark:bg-[#21201C] dark:text-[#A39E93]">
              <Youtube size={15} className="shrink-0 text-red-600 dark:text-red-400" />
              <span>{t('youtube.emptyUrlHint')}</span>
            </div>
          ) : null}

          {/* Referenced By (Reverse Relations) */}
          <ReferencedBySection objectId={obj.id} onOpenObject={onOpenObject} />

          {/* WYSIWYG Markdown Notes Editor */}
          <section className="space-y-2">
            <Suspense
              fallback={
                <div className="min-h-[260px] animate-pulse rounded-xl border border-[#E7E5E0] bg-[#FAF9F7]/60 dark:border-[#312F2A] dark:bg-[#21201C]/60" />
              }
            >
              <MarkdownEditor
                value={bodyDraft}
                onFocus={() => {
                  bodyFocusedRef.current = true;
                }}
                onBlur={() => {
                  bodyFocusedRef.current = false;
                  debouncedSaveTitleAndBody.flush();
                }}
                onChange={(next) => {
                  setBodyDraft(next);
                  debouncedSaveTitleAndBody(obj, titleDraft, next);
                }}
              />
            </Suspense>

            {detectedLinks.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#E7E5E0] bg-[#FAF9F7] px-3 py-2 dark:border-[#312F2A] dark:bg-[#21201C]">
                <span className="text-[11px] font-medium text-[#6E6A61] dark:text-[#A39E93]">
                  {t('detail.detectedLinks', { count: detectedLinks.length })}
                </span>
                {detectedLinks.map((link) => (
                  <a
                    key={link.href}
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex max-w-full items-center gap-1 rounded-full border border-sky-200 bg-white px-2.5 py-0.5 text-xs font-medium text-sky-700 transition hover:border-sky-300 hover:bg-sky-50 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300 dark:hover:border-sky-700 dark:hover:bg-sky-950/70"
                    title={link.href}
                  >
                    <span className="max-w-[220px] truncate">{link.label}</span>
                    <ExternalLink size={11} className="shrink-0" />
                  </a>
                ))}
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
