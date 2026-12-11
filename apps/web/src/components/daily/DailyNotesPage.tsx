import {
  ArrowUpRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  ListTree,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';

const MarkdownEditor = lazy(() =>
  import('@/components/editor/MarkdownEditor').then((m) => ({
    default: m.MarkdownEditor,
  })),
);
import { ReferencedBySection } from '@/components/object/ReferencedBySection';
import { PropertyRenderer } from '@/components/properties/registry';
import { PROPERTY_TYPE_META } from '@/components/schema/PropertyConfigPopover';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { cn } from '@/lib/cn';
import { getColorStyle } from '@/lib/colors';
import { useI18n } from '@/lib/i18n';
import { ObjectIcon } from '@/lib/icons';
import { useSchemaStore } from '@/stores/useSchemaStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import {
  DAILY_NOTE_DATE_PROP_ID,
  DAILY_NOTE_MOOD_PROP_ID,
  DAILY_NOTE_TYPE_ID,
  buildDailyNoteTemplate,
  debounce,
  formatDailyDateHeading,
  formatLocalDateKey,
  formatTimestamp,
  getRelativeDayLabel,
  shiftDateKey,
  stripMarkdown,
  type PropertyConfigMap,
  type PropertyId,
  type PropertyValue,
  type SpaceObject,
} from '@cortix/core';
import { dailyNoteRepo, extractDailyNoteDateKey, objectRepo } from '@cortix/db';
import { MiniCalendar } from './MiniCalendar';

type DailyViewMode = 'focus' | 'timeline';

interface DailyNotesPageProps {
  dateKey: string;
}

export function DailyNotesPage({ dateKey }: DailyNotesPageProps) {
  const { locale, t } = useI18n();
  const todayKey = formatLocalDateKey();

  const typesById = useSchemaStore((s) => s.typesById);
  const upsertSummary = useSchemaStore((s) => s.upsertSummary);
  const removeSummary = useSchemaStore((s) => s.removeSummary);
  const refreshCounts = useSchemaStore((s) => s.refreshCounts);

  const navigateToDaily = useWorkspaceStore((s) => s.navigateToDaily);
  const openPeek = useWorkspaceStore((s) => s.openPeek);
  const bumpDataVersion = useWorkspaceStore((s) => s.bumpDataVersion);
  const dataVersion = useWorkspaceStore((s) => s.dataVersion);

  const dailySchema = typesById[DAILY_NOTE_TYPE_ID];

  const [viewMode, setViewMode] = useState<DailyViewMode>('focus');
  const [dailyObj, setDailyObj] = useState<SpaceObject | null>(null);
  const [bodyDraft, setBodyDraft] = useState('');
  const [loadingDay, setLoadingDay] = useState(true);
  const [populatedDateKeys, setPopulatedDateKeys] = useState<string[]>([]);
  const [recentEntries, setRecentEntries] = useState<SpaceObject[]>([]);
  const [dayActivity, setDayActivity] = useState<SpaceObject[]>([]);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const loadedDateKeyRef = useRef<string | null>(null);
  const bodyFocusedRef = useRef(false);
  const dailyObjRef = useRef<SpaceObject | null>(null);
  dailyObjRef.current = dailyObj;

  // Load current day's note + day activity
  useEffect(() => {
    let active = true;
    const isSameDay = loadedDateKeyRef.current === dateKey;
    if (!isSameDay) {
      setLoadingDay(true);
    }

    void Promise.all([
      dailyNoteRepo.getDailyNoteByDate(dateKey),
      dailyNoteRepo.getActivityObjectsOnDate(dateKey, 16),
    ]).then(([loadedNote, activity]) => {
      if (!active) return;
      loadedDateKeyRef.current = dateKey;
      setDailyObj(loadedNote);
      if (!isSameDay || !bodyFocusedRef.current) {
        setBodyDraft(loadedNote?.plainBody ?? '');
      }
      setDayActivity(activity);
      setLoadingDay(false);
    });

    return () => {
      active = false;
    };
  }, [dateKey, dataVersion]);

  // Load populated calendar date dots + recent timeline entries
  useEffect(() => {
    let active = true;
    void Promise.all([
      dailyNoteRepo.listDailyNoteDateKeys(),
      dailyNoteRepo.listDailyNotes(60),
    ]).then(([keys, entries]) => {
      if (!active) return;
      setPopulatedDateKeys(keys);
      setRecentEntries(entries);
    });
    return () => {
      active = false;
    };
  }, [dataVersion]);

  const populatedSet = useMemo(
    () => new Set(populatedDateKeys),
    [populatedDateKeys],
  );

  const persistDailyBody = useCallback(
    async (targetDateKey: string, nextBody: string) => {
      if (!dailySchema) return;
      const existing = await dailyNoteRepo.getDailyNoteByDate(targetDateKey);
      if (!existing && nextBody.trim() === '') {
        // Don't create empty daily notes when user deletes all text before creation
        return;
      }

      if (!existing) {
        const { object: created } = await dailyNoteRepo.getOrCreateDailyNote(
          targetDateKey,
          dailySchema,
          { plainBody: nextBody },
        );
        if (loadedDateKeyRef.current === targetDateKey) {
          setDailyObj(created);
        }
        upsertSummary({
          id: created.id,
          typeId: created.typeId,
          title: created.title,
          icon: created.icon,
        });
        await refreshCounts();
        bumpDataVersion();
        return;
      }

      if (existing.plainBody === nextBody) return;
      const saved = await objectRepo.updateObject(
        { ...existing, plainBody: nextBody },
        dailySchema,
      );
      if (loadedDateKeyRef.current === targetDateKey) {
        setDailyObj(saved);
      }
      bumpDataVersion();
    },
    [dailySchema, upsertSummary, refreshCounts, bumpDataVersion],
  );

  const debouncedSaveBody = useMemo(
    () =>
      debounce((targetDateKey: string, nextBody: string) => {
        void persistDailyBody(targetDateKey, nextBody);
      }, 350),
    [persistDailyBody],
  );

  useEffect(() => () => debouncedSaveBody.flush(), [debouncedSaveBody]);

  const handleSelectDate = (nextDateKey: string) => {
    debouncedSaveBody.flush();
    navigateToDaily(nextDateKey);
    setViewMode('focus');
  };

  const handlePropertyChange = async (
    propertyId: PropertyId,
    value: PropertyValue,
  ) => {
    if (!dailySchema) return;
    let target = dailyObjRef.current;
    if (!target) {
      const { object: created } = await dailyNoteRepo.getOrCreateDailyNote(
        dateKey,
        dailySchema,
        { plainBody: bodyDraft },
      );
      target = created;
      setDailyObj(created);
      upsertSummary({
        id: created.id,
        typeId: created.typeId,
        title: created.title,
        icon: created.icon,
      });
      await refreshCounts();
    }

    const saved = await objectRepo.updateObjectProperty(
      target.id,
      propertyId,
      value,
      dailySchema,
    );
    setDailyObj(saved);
    bumpDataVersion();
  };

  const handleApplyTemplate = () => {
    const template = buildDailyNoteTemplate(locale);
    setBodyDraft(template);
    debouncedSaveBody.cancel();
    void persistDailyBody(dateKey, template);
  };

  const handleDeleteDailyNote = async () => {
    if (!dailyObj) return;
    debouncedSaveBody.cancel();
    await objectRepo.deleteObject(dailyObj.id);
    removeSummary(dailyObj.id);
    setDailyObj(null);
    setBodyDraft('');
    await refreshCounts();
    bumpDataVersion();
  };

  const heading = useMemo(
    () => formatDailyDateHeading(dateKey, locale),
    [dateKey, locale],
  );
  const relativeBadge = useMemo(
    () => getRelativeDayLabel(dateKey, todayKey, locale),
    [dateKey, todayKey, locale],
  );

  const visibleProperties = useMemo(() => {
    if (!dailySchema) return [];
    // Date is already prominently displayed in the header; show Mood, Tags, and any custom properties
    return dailySchema.properties.filter((p) => p.id !== DAILY_NOTE_DATE_PROP_ID);
  }, [dailySchema]);

  const moodOptions = useMemo(() => {
    const moodProp = dailySchema?.properties.find(
      (p) => p.id === DAILY_NOTE_MOOD_PROP_ID && p.type === 'select',
    );
    return (moodProp?.config as PropertyConfigMap['select'] | undefined)?.options ?? [];
  }, [dailySchema]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-white dark:bg-[#1C1B18]">
      {/* Top Bar */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#E7E5E0] bg-white px-4 py-3.5 md:px-6 dark:border-[#2E2C27] dark:bg-[#1C1B18]">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E7E5E0] bg-amber-50/80 text-amber-600 dark:border-[#35332D] dark:bg-amber-950/40 dark:text-amber-400">
            <CalendarDays size={18} />
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-lg font-bold tracking-tight text-[#1C1B18] dark:text-[#F2F0EB]">
                {heading.fullDate}
              </h1>
              {heading.weekday && (
                <span className="text-xs font-medium text-[#6E6A61] dark:text-[#A39E93]">
                  {heading.weekday}
                </span>
              )}
              {relativeBadge && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                  {relativeBadge}
                </span>
              )}
            </div>
            <div className="font-mono text-[11px] text-[#9E998E] dark:text-[#7D786E]">
              {dateKey}
              {dailyObj && (
                <span>
                  {' · '}
                  {t('daily.lastSaved', { time: formatTimestamp(dailyObj.updatedAt) })}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Day Stepper */}
          <div className="inline-flex items-center rounded-lg border border-[#E7E5E0] bg-[#FAF9F7] p-0.5 dark:border-[#312F2A] dark:bg-[#21201C]">
            <button
              type="button"
              onClick={() => handleSelectDate(shiftDateKey(dateKey, -1))}
              title={t('daily.prevDay')}
              aria-label={t('daily.prevDay')}
              className="flex h-7 w-7 items-center justify-center rounded-md text-[#6E6A61] transition hover:bg-white hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:bg-[#2E2C27] dark:hover:text-[#F2F0EB]"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              disabled={dateKey === todayKey}
              onClick={() => handleSelectDate(todayKey)}
              className="rounded-md px-2.5 py-1 text-xs font-medium text-[#1C1B18] transition hover:bg-white disabled:opacity-45 dark:text-[#F2F0EB] dark:hover:bg-[#2E2C27]"
            >
              {t('common.today')}
            </button>
            <button
              type="button"
              onClick={() => handleSelectDate(shiftDateKey(dateKey, 1))}
              title={t('daily.nextDay')}
              aria-label={t('daily.nextDay')}
              className="flex h-7 w-7 items-center justify-center rounded-md text-[#6E6A61] transition hover:bg-white hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:bg-[#2E2C27] dark:hover:text-[#F2F0EB]"
            >
              <ChevronRight size={14} />
            </button>
          </div>

          {/* Focus / Timeline Switcher */}
          <div
            role="group"
            aria-label={t('daily.modeAria')}
            className="inline-flex rounded-lg border border-[#E7E5E0] bg-[#FAF9F7] p-0.5 dark:border-[#312F2A] dark:bg-[#21201C]"
          >
            <button
              type="button"
              onClick={() => setViewMode('focus')}
              className={cn(
                'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition',
                viewMode === 'focus'
                  ? 'bg-white text-[#1C1B18] shadow-2xs dark:bg-[#2E2C27] dark:text-[#F2F0EB]'
                  : 'text-[#6E6A61] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:text-[#F2F0EB]',
              )}
            >
              <FileText size={12} />
              <span>{t('daily.modeFocus')}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('timeline')}
              className={cn(
                'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition',
                viewMode === 'timeline'
                  ? 'bg-white text-[#1C1B18] shadow-2xs dark:bg-[#2E2C27] dark:text-[#F2F0EB]'
                  : 'text-[#6E6A61] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:text-[#F2F0EB]',
              )}
            >
              <ListTree size={12} />
              <span>{t('daily.modeTimeline')}</span>
            </button>
          </div>

          {dailyObj && viewMode === 'focus' && (
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              title={t('daily.deleteEntry')}
              className="rounded-lg p-1.5 text-[#8C877C] transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </header>

      {/* Main Split Body: Journal Content + Sticky Mini Calendar Rail */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        {/* Left: Focus Editor or Timeline */}
        <div className="min-w-0 flex-1 lg:overflow-y-auto">
          {viewMode === 'focus' ? (
            <div className="mx-auto max-w-3xl space-y-5 px-4 py-6 md:px-6">
              {loadingDay ? (
                <div className="flex h-48 items-center justify-center text-sm text-[#8C877C] dark:text-[#9E998E]">
                  {t('daily.loading')}
                </div>
              ) : (
                <>
                  {/* Compact Daily Properties Panel (Mood, Tags, custom props) */}
                  {dailySchema && visibleProperties.length > 0 && (
                    <section className="rounded-xl border border-[#E7E5E0] bg-white dark:border-[#312F2A] dark:bg-[#21201C]">
                      <div className="divide-y divide-[#F2EFE9] dark:divide-[#2A2824]">
                        {visibleProperties.map((prop) => {
                          const meta = PROPERTY_TYPE_META[prop.type];
                          const Icon = meta.icon;
                          return (
                            <div
                              key={prop.id}
                              className="grid items-center gap-3 px-3.5 py-2 max-md:grid-cols-[100px_1fr] md:grid-cols-[140px_1fr]"
                            >
                              <div className="flex min-w-0 items-center gap-2 text-xs font-medium text-[#6E6A61] dark:text-[#A39E93]">
                                <Icon
                                  size={13}
                                  className="shrink-0 text-[#8C877C] dark:text-[#7D786E]"
                                />
                                <span className="truncate">{prop.name}</span>
                              </div>
                              <div className="min-w-0">
                                <PropertyRenderer
                                  typeId={dailySchema.id}
                                  property={prop}
                                  value={dailyObj?.properties[prop.id]}
                                  mode="field"
                                  onChange={(val) =>
                                    void handlePropertyChange(prop.id, val)
                                  }
                                  onOpenObject={openPeek}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {/* Quick Template Bar when note is empty */}
                  {!bodyDraft.trim() && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-[#DCD8CF] bg-[#FAF9F7]/70 px-3.5 py-2.5 dark:border-[#3A3731] dark:bg-[#21201C]/60">
                      <span className="text-xs text-[#6E6A61] dark:text-[#A39E93]">
                        {t('daily.emptyPrompt')}
                      </span>
                      <button
                        type="button"
                        onClick={handleApplyTemplate}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E5E0] bg-white px-2.5 py-1 text-xs font-medium text-[#1C1B18] transition hover:bg-[#EFECE6] dark:border-[#3A3731] dark:bg-[#262420] dark:text-[#F2F0EB] dark:hover:bg-[#32302A]"
                      >
                        <Sparkles size={12} className="text-amber-600 dark:text-amber-400" />
                        <span>{t('daily.insertTemplate')}</span>
                      </button>
                    </div>
                  )}

                  {/* WYSIWYG Markdown Journal Editor */}
                  <Suspense
                    fallback={
                      <div className="min-h-[260px] animate-pulse rounded-xl border border-[#E7E5E0] bg-[#FAF9F7]/60 dark:border-[#312F2A] dark:bg-[#21201C]/60" />
                    }
                  >
                    <MarkdownEditor
                      key={dateKey}
                      value={bodyDraft}
                      placeholder={t('daily.editorPlaceholder', { date: heading.fullDate })}
                      onFocus={() => {
                        bodyFocusedRef.current = true;
                      }}
                      onBlur={() => {
                        bodyFocusedRef.current = false;
                        debouncedSaveBody.flush();
                      }}
                      onChange={(next) => {
                        setBodyDraft(next);
                        debouncedSaveBody(dateKey, next);
                      }}
                    />
                  </Suspense>

                  {/* Activity on this day (objects created/updated on selected date) */}
                  <section className="rounded-xl border border-[#E7E5E0] bg-[#FAF9F7]/70 p-4 dark:border-[#312F2A] dark:bg-[#21201C]/80">
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[#6E6A61] uppercase dark:text-[#A39E93]">
                        <Clock size={13} />
                        <span>
                          {t('daily.activityHeading', { count: dayActivity.length })}
                        </span>
                      </div>
                    </div>

                    {dayActivity.length === 0 ? (
                      <p className="text-xs text-[#8C877C] dark:text-[#9E998E]">
                        {t('daily.activityEmpty')}
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {dayActivity.map((item) => {
                          const itemSchema = typesById[item.typeId];
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => openPeek(item.id)}
                              className="group flex items-center justify-between gap-2 rounded-lg border border-[#E7E5E0] bg-white px-2.5 py-2 text-left transition hover:border-[#C9C3B8] hover:bg-[#FAF9F7] dark:border-[#35332D] dark:bg-[#1C1B18] dark:hover:border-[#4D4A42] dark:hover:bg-[#262420]"
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <ObjectIcon
                                  icon={item.icon ?? itemSchema?.icon}
                                  color={itemSchema?.color}
                                  size={14}
                                />
                                <div className="min-w-0">
                                  <div className="truncate text-xs font-medium text-[#1C1B18] dark:text-[#F2F0EB]">
                                    {item.title || t('common.untitled')}
                                  </div>
                                  <div className="truncate text-[10px] text-[#8C877C] dark:text-[#9E998E]">
                                    {itemSchema?.name ?? item.typeId}
                                  </div>
                                </div>
                              </div>
                              <ArrowUpRight
                                size={13}
                                className="shrink-0 text-[#A8A296] transition group-hover:text-[#1C1B18] dark:text-[#7D786E] dark:group-hover:text-[#F2F0EB]"
                              />
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  {/* Referenced By Backlinks */}
                  {dailyObj && (
                    <ReferencedBySection
                      objectId={dailyObj.id}
                      onOpenObject={openPeek}
                    />
                  )}
                </>
              )}
            </div>
          ) : (
            /* Chronological Timeline View */
            <div className="mx-auto max-w-3xl space-y-4 px-4 py-6 md:px-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
                    {t('daily.timelineHeading', { count: recentEntries.length })}
                  </h2>
                  <p className="text-xs text-[#6E6A61] dark:text-[#A39E93]">
                    {t('daily.timelineDesc')}
                  </p>
                </div>
                {!populatedSet.has(todayKey) && (
                  <button
                    type="button"
                    onClick={() => handleSelectDate(todayKey)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C1B18] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#33312C] dark:bg-[#F2F0EB] dark:text-[#1C1B18] dark:hover:bg-[#E0DDD6]"
                  >
                    <CalendarDays size={13} />
                    <span>{t('daily.writeToday')}</span>
                  </button>
                )}
              </div>

              {recentEntries.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#E7E5E0] py-12 text-center text-xs text-[#8C877C] dark:border-[#312F2A] dark:text-[#9E998E]">
                  {t('daily.timelineEmpty')}
                </div>
              ) : (
                <div className="space-y-3">
                  {recentEntries.map((entry) => {
                    const entryKey = extractDailyNoteDateKey(entry) ?? entry.title;
                    const info = formatDailyDateHeading(entryKey, locale);
                    const rel = getRelativeDayLabel(entryKey, todayKey, locale);
                    const moodId = entry.properties[DAILY_NOTE_MOOD_PROP_ID];
                    const moodOpt =
                      typeof moodId === 'string'
                        ? moodOptions.find((o) => o.id === moodId)
                        : undefined;
                    const moodStyle = moodOpt ? getColorStyle(moodOpt.color) : null;
                    const snippet = stripMarkdown(entry.plainBody);
                    const isCurrent = entryKey === dateKey;

                    return (
                      <article
                        key={entry.id}
                        onClick={() => handleSelectDate(entryKey)}
                        className={cn(
                          'group cursor-pointer rounded-xl border bg-white p-4 transition hover:border-[#C9C3B8] hover:shadow-xs dark:bg-[#21201C] dark:hover:border-[#4D4A42]',
                          isCurrent
                            ? 'border-amber-300 ring-1 ring-amber-200 dark:border-amber-700/70 dark:ring-amber-900/60'
                            : 'border-[#E7E5E0] dark:border-[#312F2A]',
                        )}
                      >
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
                              {info.fullDate}
                            </span>
                            {info.weekday && (
                              <span className="text-xs text-[#8C877C] dark:text-[#9E998E]">
                                {info.weekday}
                              </span>
                            )}
                            {rel && (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                                {rel}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            {moodOpt && moodStyle && (
                              <span
                                className={cn(
                                  'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium',
                                  moodStyle.pillBg,
                                  moodStyle.pillText,
                                  moodStyle.pillBorder,
                                )}
                              >
                                <span
                                  className={cn('h-1.5 w-1.5 rounded-full', moodStyle.dot)}
                                />
                                <span>{moodOpt.label}</span>
                              </span>
                            )}
                            <span className="font-mono text-[11px] text-[#9E998E] dark:text-[#7D786E]">
                              {entryKey}
                            </span>
                          </div>
                        </div>

                        <p className="line-clamp-3 text-xs leading-relaxed text-[#4A4740] dark:text-[#C5C0B6]">
                          {snippet || t('gallery.noNotesYet')}
                        </p>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Sticky Rail: Mini Calendar + Recent Entries */}
        <aside className="shrink-0 border-t border-[#E7E5E0] bg-[#FAF9F7]/60 p-4 lg:w-72 lg:overflow-y-auto lg:border-t-0 lg:border-l dark:border-[#2E2C27] dark:bg-[#161513]/80">
          <div className="space-y-4">
            <MiniCalendar
              selectedDateKey={dateKey}
              todayKey={todayKey}
              populatedDateKeys={populatedSet}
              onSelectDate={handleSelectDate}
            />

            <div className="rounded-xl border border-[#E7E5E0] bg-white p-3 dark:border-[#312F2A] dark:bg-[#21201C]">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold tracking-wider text-[#8C877C] uppercase dark:text-[#9E998E]">
                  {t('daily.recentHeading')}
                </span>
                <span className="rounded bg-[#F2EFE9] px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-[#6E6A61] dark:bg-[#2E2C27] dark:text-[#A39E93]">
                  {populatedDateKeys.length}
                </span>
              </div>

              {recentEntries.length === 0 ? (
                <p className="py-2 text-xs text-[#8C877C] dark:text-[#7D786E]">
                  {t('daily.recentEmpty')}
                </p>
              ) : (
                <div className="space-y-1">
                  {recentEntries.slice(0, 10).map((entry) => {
                    const key = extractDailyNoteDateKey(entry) ?? entry.title;
                    const isSelected = key === dateKey;
                    const rel = getRelativeDayLabel(key, todayKey, locale);
                    const preview = stripMarkdown(entry.plainBody);
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => handleSelectDate(key)}
                        className={cn(
                          'flex w-full flex-col rounded-lg px-2.5 py-1.5 text-left transition',
                          isSelected
                            ? 'bg-[#F2EFE9] text-[#1C1B18] dark:bg-[#2E2C27] dark:text-[#F2F0EB]'
                            : 'text-[#4A4740] hover:bg-[#FAF9F7] dark:text-[#C5C0B6] dark:hover:bg-[#262420]',
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-medium">{key}</span>
                          {rel && (
                            <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                              {rel}
                            </span>
                          )}
                        </div>
                        {preview && (
                          <span className="mt-0.5 truncate text-[11px] text-[#8C877C] dark:text-[#9E998E]">
                            {preview}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title={t('daily.confirmDeleteTitle', { date: dateKey })}
        description={t('daily.confirmDeleteDesc')}
        confirmLabel={t('common.delete')}
        destructive
        onConfirm={handleDeleteDailyNote}
      />
    </div>
  );
}
