import * as Popover from '@radix-ui/react-popover';
import {
  CalendarDays,
  Database,
  Hexagon,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RotateCcw,
  Settings,
  Sparkles,
  Sun,
  X,
  Zap,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DAILY_NOTE_TYPE_ID, formatLocalDateKey } from '@cortix/core';
import { seedMockObjects } from '@cortix/db';
import { useI18n } from '@/lib/i18n';
import { ObjectIcon } from '@/lib/icons';
import { cn } from '@/lib/cn';
import { useAiStore } from '@/stores/useAiStore';
import { useSchemaStore } from '@/stores/useSchemaStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';

export const SIDEBAR_DEFAULT_WIDTH = 256;
export const SIDEBAR_MIN_WIDTH = 200;
export const SIDEBAR_MAX_WIDTH = 340;
export const SIDEBAR_WIDTH_STORAGE_KEY = 'cortix:sidebar-width';

export function clampSidebarWidth(width: number): number {
  const viewportMax =
    typeof window !== 'undefined'
      ? Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, window.innerWidth - 320))
      : SIDEBAR_MAX_WIDTH;
  return Math.round(Math.min(viewportMax, Math.max(SIDEBAR_MIN_WIDTH, width)));
}

interface SidebarProps {
  collapsed: boolean;
  width: number;
  onWidthChange: (width: number) => void;
  onWidthCommit: (width: number) => void;
  /** Mobile-only: whether the off-canvas drawer is revealed (<md viewport). */
  mobileOpen: boolean;
  /** Mobile-only: invoked after navigation / modal triggers so the drawer closes. */
  onMobileClose: () => void;
  onToggleCollapse: () => void;
}

export function Sidebar({
  collapsed,
  width,
  onWidthChange,
  onWidthCommit,
  mobileOpen,
  onMobileClose,
  onToggleCollapse,
}: SidebarProps) {
  const typesById = useSchemaStore((s) => s.typesById);
  const orderedTypeIds = useSchemaStore((s) => s.orderedTypeIds);
  const countsByTypeId = useSchemaStore((s) => s.countsByTypeId);
  const backendName = useSchemaStore((s) => s.backendName);
  const summariesById = useSchemaStore((s) => s.summariesById);
  const refreshCounts = useSchemaStore((s) => s.refreshCounts);
  const refreshSummaries = useSchemaStore((s) => s.refreshSummaries);
  const resetAllData = useSchemaStore((s) => s.resetAllData);

  const route = useWorkspaceStore((s) => s.route);
  const navigateToDaily = useWorkspaceStore((s) => s.navigateToDaily);
  const navigateToType = useWorkspaceStore((s) => s.navigateToType);
  const openSchemaModal = useWorkspaceStore((s) => s.openSchemaModal);
  const bumpDataVersion = useWorkspaceStore((s) => s.bumpDataVersion);
  const lastQueryStats = useWorkspaceStore((s) => s.lastQueryStats);

  const spaceName = useSettingsStore((s) => s.spaceName);
  const spaceSubtitle = useSettingsStore((s) => s.spaceSubtitle);
  const showQueryStats = useSettingsStore((s) => s.showQueryStats);
  const resolvedTheme = useSettingsStore((s) => s.resolvedTheme);
  const toggleDarkMode = useSettingsStore((s) => s.toggleDarkMode);
  const openSettings = useSettingsStore((s) => s.openSettings);
  const aiOpen = useAiStore((s) => s.isOpen);
  const toggleAiDrawer = useAiStore((s) => s.toggleDrawer);
  const { t } = useI18n();

  const [seeding, setSeeding] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [isResizing, setIsResizing] = useState(false);

  const latestWidthRef = useRef(width);
  latestWidthRef.current = width;

  const cleanupDragRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cleanupDragRef.current?.();
    };
  }, []);

  const handleResizePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    cleanupDragRef.current?.();

    const startX = e.clientX;
    const startWidth = width;
    latestWidthRef.current = startWidth;
    setIsResizing(true);

    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onPointerMove = (moveEvent: PointerEvent) => {
      const next = clampSidebarWidth(startWidth + (moveEvent.clientX - startX));
      latestWidthRef.current = next;
      onWidthChange(next);
    };

    const finishDrag = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevUserSelect;
      cleanupDragRef.current = null;
      setIsResizing(false);
      onWidthCommit(latestWidthRef.current);
    };

    cleanupDragRef.current = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevUserSelect;
      cleanupDragRef.current = null;
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
  };

  const handleResizeDoubleClick = () => {
    const resetWidth = clampSidebarWidth(SIDEBAR_DEFAULT_WIDTH);
    onWidthChange(resetWidth);
    onWidthCommit(resetWidth);
  };

  const handleResizeKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    let next: number | null = null;
    if (e.key === 'ArrowLeft') {
      next = clampSidebarWidth(width - 16);
    } else if (e.key === 'ArrowRight') {
      next = clampSidebarWidth(width + 16);
    } else if (e.key === 'Home') {
      next = SIDEBAR_MIN_WIDTH;
    } else if (e.key === 'End') {
      next = clampSidebarWidth(SIDEBAR_MAX_WIDTH);
    }
    if (next !== null) {
      e.preventDefault();
      onWidthChange(next);
      onWidthCommit(next);
    }
  };

  const isDailyActive = route.kind === 'daily';
  const activeTypeId = route.kind === 'collection' ? route.typeId : null;
  const visibleTypeIds = orderedTypeIds.filter((id) => id !== DAILY_NOTE_TYPE_ID);
  const todayShortLabel = formatLocalDateKey().slice(5);

  // The mobile drawer always renders in expanded form; the icon rail stays desktop-only.
  const effectiveCollapsed = collapsed && !mobileOpen;

  // Off-canvas drawer behaviour below md; in-flow sidebar at md and up.
  const drawerClasses = cn(
    'max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-50 max-md:shadow-2xl max-md:transition-transform',
    mobileOpen ? 'max-md:translate-x-0' : 'max-md:-translate-x-full',
  );

  const handleSeed1000 = async () => {
    const targetTypeId = activeTypeId ?? orderedTypeIds[0];
    const schema = targetTypeId ? typesById[targetTypeId] : undefined;
    if (!schema || seeding) return;

    setSeeding(true);
    try {
      const existingByType: Record<string, string[]> = {};
      for (const summary of Object.values(summariesById)) {
        if (!existingByType[summary.typeId]) existingByType[summary.typeId] = [];
        existingByType[summary.typeId].push(summary.id);
      }
      await seedMockObjects(schema, 1000, existingByType);
      await Promise.all([refreshCounts(), refreshSummaries()]);
      bumpDataVersion();
    } finally {
      setSeeding(false);
    }
  };

  if (effectiveCollapsed) {
    return (
      <aside
        className={cn(
          'flex h-full w-14 shrink-0 flex-col items-center border-r border-[#E7E5E0] bg-[#F9F8F6] py-3 dark:border-[#2E2C27] dark:bg-[#161513]',
          drawerClasses,
        )}
      >
        <button
          type="button"
          onClick={onToggleCollapse}
          className="mb-4 flex h-8 w-8 items-center justify-center rounded-lg text-[#6E6A61] transition hover:bg-[#EFECE6] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:bg-[#2A2824] dark:hover:text-[#F2F0EB]"
          title={t('sidebar.expandSidebar')}
        >
          <PanelLeftOpen size={17} />
        </button>

        <div className="flex flex-1 flex-col items-center gap-1.5 overflow-y-auto px-1">
          <button
            type="button"
            onClick={() => {
              navigateToDaily();
              onMobileClose();
            }}
            title={t('sidebar.dailyNotesTooltip')}
            aria-label={t('sidebar.dailyNotes')}
            className={cn(
              'flex h-9 w-9 items-center justify-center rounded-lg transition',
              isDailyActive
                ? 'bg-white text-amber-600 shadow-xs ring-1 ring-[#E7E5E0] dark:bg-[#2A2824] dark:text-amber-400 dark:ring-[#3D3A33]'
                : 'text-[#6E6A61] hover:bg-[#EFECE6] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:bg-[#262420] dark:hover:text-[#F2F0EB]',
            )}
          >
            <CalendarDays size={17} />
          </button>

          <span className="my-0.5 h-px w-6 bg-[#E7E5E0] dark:bg-[#2E2C27]" aria-hidden="true" />

          {visibleTypeIds.map((typeId) => {
            const t = typesById[typeId];
            if (!t) return null;
            const isActive = activeTypeId === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  navigateToType(t.id);
                  onMobileClose();
                }}
                title={`${t.pluralName} (${countsByTypeId[t.id] ?? 0})`}
                className={cn(
                  'flex h-9 w-9 items-center justify-center rounded-lg transition',
                  isActive
                    ? 'bg-white shadow-xs ring-1 ring-[#E7E5E0] dark:bg-[#2A2824] dark:ring-[#3D3A33]'
                    : 'hover:bg-[#EFECE6] dark:hover:bg-[#262420]',
                )}
              >
                <ObjectIcon icon={t.icon} color={t.color} size={17} />
              </button>
            );
          })}
        </div>

        <div className="mt-2 flex flex-col items-center gap-1">
          <button
            type="button"
            onClick={() => {
              openSchemaModal();
              onMobileClose();
            }}
            title={t('sidebar.newObjectType')}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#6E6A61] transition hover:bg-[#EFECE6] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:bg-[#2A2824] dark:hover:text-[#F2F0EB]"
          >
            <Plus size={17} />
          </button>
          <button
            type="button"
            onClick={() => {
              toggleAiDrawer();
              onMobileClose();
            }}
            aria-label={t('sidebar.aiAssistant')}
            title={t('sidebar.aiAssistantTooltip')}
            className={cn(
              'flex h-9 w-9 items-center justify-center rounded-lg transition',
              aiOpen
                ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                : 'text-[#6E6A61] hover:bg-[#EFECE6] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:bg-[#2A2824] dark:hover:text-[#F2F0EB]',
            )}
          >
            <Sparkles size={17} />
          </button>
          <button
            type="button"
            onClick={toggleDarkMode}
            aria-label={
              resolvedTheme === 'dark'
                ? t('sidebar.switchToLight')
                : t('sidebar.switchToDark')
            }
            title={
              resolvedTheme === 'dark'
                ? t('sidebar.switchToLight')
                : t('sidebar.switchToDark')
            }
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#6E6A61] transition hover:bg-[#EFECE6] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:bg-[#2A2824] dark:hover:text-[#F2F0EB]"
          >
            {resolvedTheme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          <button
            type="button"
            onClick={() => {
              openSettings();
              onMobileClose();
            }}
            aria-label={t('sidebar.settings')}
            title={t('sidebar.settingsTooltip')}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#6E6A61] transition hover:bg-[#EFECE6] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:bg-[#2A2824] dark:hover:text-[#F2F0EB]"
          >
            <Settings size={17} />
          </button>
        </div>
      </aside>
    );
  }

  return (
    <aside
      style={{ '--sidebar-width': `${width}px` } as CSSProperties}
      className={cn(
        'relative flex h-full w-64 shrink-0 flex-col border-r border-[#E7E5E0] bg-[#F9F8F6] md:w-[var(--sidebar-width)] dark:border-[#2E2C27] dark:bg-[#161513]',
        drawerClasses,
      )}
    >
      {/* Brand header */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#1C1B18] text-white shadow-xs dark:bg-[#2B2924] dark:ring-1 dark:ring-[#3D3A33]">
            <Hexagon size={15} className="text-amber-400" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold tracking-tight text-[#1C1B18] dark:text-[#F2F0EB]">
              {spaceName.trim() || 'Cortix'}
            </div>
            <div className="truncate text-[11px] leading-none text-[#6E6A61] dark:text-[#9E998E]">
              {spaceSubtitle.trim() || t('sidebar.defaultSpaceSubtitle')}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onToggleCollapse}
          className="rounded-md p-1.5 text-[#6E6A61] transition hover:bg-[#EFECE6] hover:text-[#1C1B18] max-md:hidden dark:text-[#A39E93] dark:hover:bg-[#2A2824] dark:hover:text-[#F2F0EB]"
          title={t('sidebar.collapseSidebar')}
        >
          <PanelLeftClose size={16} />
        </button>
        <button
          type="button"
          onClick={onMobileClose}
          className="rounded-md p-1.5 text-[#6E6A61] transition hover:bg-[#EFECE6] hover:text-[#1C1B18] md:hidden dark:text-[#A39E93] dark:hover:bg-[#2A2824] dark:hover:text-[#F2F0EB]"
          aria-label={t('app.closeNavigation')}
          title={t('app.closeNavigation')}
        >
          <X size={16} />
        </button>
      </div>

      {/* Daily Notes + Object Types section */}
      <div className="flex-1 overflow-y-auto px-2.5 py-2">
        {/* Daily Notes dedicated entry */}
        <div className="mb-3">
          <button
            type="button"
            onClick={() => {
              navigateToDaily();
              onMobileClose();
            }}
            className={cn(
              'flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-sm transition',
              isDailyActive
                ? 'bg-white font-medium text-[#1C1B18] shadow-xs ring-1 ring-[#E7E5E0]/80 dark:bg-[#262420] dark:text-[#F2F0EB] dark:ring-[#3A3731]'
                : 'text-[#4A4740] hover:bg-[#EFECE6]/80 hover:text-[#1C1B18] dark:text-[#C5C0B6] dark:hover:bg-[#23221E] dark:hover:text-[#F2F0EB]',
            )}
          >
            <span className="flex min-w-0 items-center gap-2">
              <CalendarDays
                size={16}
                className="shrink-0 text-amber-600 dark:text-amber-400"
              />
              <span className="truncate">{t('sidebar.dailyNotes')}</span>
            </span>
            <span
              className={cn(
                'shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums',
                isDailyActive
                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                  : 'bg-[#EFECE6] text-[#6E6A61] dark:bg-[#2A2824] dark:text-[#9E998E]',
              )}
            >
              {todayShortLabel}
            </span>
          </button>
        </div>

        <div className="mb-1.5 flex items-center justify-between px-2">
          <span className="text-[11px] font-semibold tracking-wider text-[#8C877C] uppercase dark:text-[#7D786E]">
            {t('sidebar.objectTypes')}
          </span>
          <button
            type="button"
            onClick={() => {
              openSchemaModal();
              onMobileClose();
            }}
            className="rounded p-0.5 text-[#6E6A61] transition hover:bg-[#EFECE6] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:bg-[#2A2824] dark:hover:text-[#F2F0EB]"
            title={t('sidebar.newObjectType')}
          >
            <Plus size={14} />
          </button>
        </div>

        <nav className="space-y-0.5" aria-label={t('sidebar.objectTypes')}>
          {visibleTypeIds.map((typeId) => {
            const tItem = typesById[typeId];
            if (!tItem) return null;
            const count = countsByTypeId[tItem.id] ?? 0;
            const isActive = activeTypeId === tItem.id;

            return (
              <div
                key={tItem.id}
                className={cn(
                  'group flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition',
                  isActive
                    ? 'bg-white font-medium text-[#1C1B18] shadow-xs ring-1 ring-[#E7E5E0]/80 dark:bg-[#262420] dark:text-[#F2F0EB] dark:ring-[#3A3731]'
                    : 'text-[#4A4740] hover:bg-[#EFECE6]/80 hover:text-[#1C1B18] dark:text-[#C5C0B6] dark:hover:bg-[#23221E] dark:hover:text-[#F2F0EB]',
                )}
              >
                <button
                  type="button"
                  onClick={() => {
                    navigateToType(tItem.id);
                    onMobileClose();
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <ObjectIcon icon={tItem.icon} color={tItem.color} size={16} />
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: tItem.color }}
                  />
                  <span className="truncate">{tItem.pluralName}</span>
                </button>

                <span
                  className={cn(
                    'shrink-0 rounded-md px-1.5 py-0.5 text-[11px] tabular-nums',
                    isActive
                      ? 'bg-[#F2EFE9] text-[#1C1B18] dark:bg-[#32302A] dark:text-[#F2F0EB]'
                      : 'text-[#8C877C] group-hover:text-[#6E6A61] dark:text-[#7D786E] dark:group-hover:text-[#A39E93]',
                  )}
                >
                  {count}
                </span>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openSchemaModal(tItem.id);
                    onMobileClose();
                  }}
                  className="hidden shrink-0 rounded p-1 text-[#8C877C] hover:bg-[#E7E5E0] hover:text-[#1C1B18] max-md:inline-flex md:group-hover:inline-flex dark:text-[#7D786E] dark:hover:bg-[#32302A] dark:hover:text-[#F2F0EB]"
                  title={t('sidebar.configureSchema', { name: tItem.name })}
                >
                  <Settings size={13} />
                </button>
              </div>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={() => {
            openSchemaModal();
            onMobileClose();
          }}
          className="mt-2 flex w-full items-center gap-2 rounded-lg border border-dashed border-[#DCD8CF] px-2.5 py-1.5 text-xs font-medium text-[#6E6A61] transition hover:border-[#B9B3A6] hover:bg-[#EFECE6]/60 hover:text-[#1C1B18] dark:border-[#35332D] dark:text-[#A39E93] dark:hover:border-[#4D4A42] dark:hover:bg-[#23221E] dark:hover:text-[#F2F0EB]"
        >
          <Plus size={14} />
          <span>{t('sidebar.newObjectType')}</span>
        </button>
      </div>

      {/* Footer / Pi AI Assistant, Local SQLite engine status, Theme Toggle & Settings */}
      <div className="space-y-1 border-t border-[#E7E5E0] p-2.5 dark:border-[#2E2C27]">
        <button
          type="button"
          onClick={() => {
            toggleAiDrawer();
            onMobileClose();
          }}
          className={cn(
            'flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition',
            aiOpen
              ? 'bg-amber-50 font-medium text-amber-900 ring-1 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-900/60'
              : 'text-[#4A4740] hover:bg-[#EFECE6] hover:text-[#1C1B18] dark:text-[#C5C0B6] dark:hover:bg-[#23221E] dark:hover:text-[#F2F0EB]',
          )}
        >
          <span className="flex items-center gap-2">
            <Sparkles size={14} className="shrink-0 text-amber-600 dark:text-amber-400" />
            <span className="font-medium">{t('sidebar.aiAssistant')}</span>
          </span>
          <kbd className="rounded bg-[#EFECE6] px-1.5 py-0.5 font-mono text-[10px] text-[#6E6A61] max-md:hidden dark:bg-[#2A2824] dark:text-[#A39E93]">
            ⌘J
          </kbd>
        </button>
        <Popover.Root>
          <Popover.Trigger asChild>
            <button
              type="button"
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-[#6E6A61] transition hover:bg-[#EFECE6] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:bg-[#23221E] dark:hover:text-[#F2F0EB]"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Database size={14} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span className="truncate font-medium">SQLite · {backendName}</span>
              </span>
              {showQueryStats && (
                <span className="rounded bg-[#EFECE6] px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-[#4A4740] dark:bg-[#2A2824] dark:text-[#C5C0B6]">
                  {lastQueryStats.durationMs.toFixed(1)} ms
                </span>
              )}
            </button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              side="top"
              align="start"
              sideOffset={8}
              className="z-50 w-64 max-w-[calc(100vw-1rem)] rounded-xl border border-[#E7E5E0] bg-white p-3 shadow-xl dark:border-[#312F2A] dark:bg-[#23221E]"
            >
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
                <Sparkles size={14} className="text-amber-600 dark:text-amber-400" />
                <span>{t('sidebar.engineToolsTitle')}</span>
              </div>
              <p className="mb-3 text-[11px] leading-relaxed text-[#6E6A61] dark:text-[#A39E93]">
                {t('sidebar.engineToolsDesc', {
                  backend: backendName,
                  count: lastQueryStats.count,
                  duration: lastQueryStats.durationMs.toFixed(1),
                })}
              </p>

              <div className="space-y-1.5">
                <button
                  type="button"
                  disabled={seeding || orderedTypeIds.length === 0}
                  onClick={handleSeed1000}
                  className="flex w-full items-center gap-2 rounded-lg border border-[#E7E5E0] bg-[#F9F8F6] px-2.5 py-1.5 text-xs font-medium text-[#1C1B18] transition hover:bg-[#EFECE6] disabled:opacity-50 dark:border-[#35332D] dark:bg-[#1C1B18] dark:text-[#F2F0EB] dark:hover:bg-[#2C2A25]"
                >
                  <Zap size={13} className="text-amber-600 dark:text-amber-400" />
                  <span>
                    {seeding
                      ? t('sidebar.seeding')
                      : t('sidebar.seedType', {
                          name:
                            (activeTypeId && typesById[activeTypeId]?.pluralName) ||
                            t('sidebar.objectsFallback'),
                        })}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(true)}
                  className="flex w-full items-center gap-2 rounded-lg border border-red-200/80 bg-red-50/50 px-2.5 py-1.5 text-xs font-medium text-red-700 transition hover:bg-red-50 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300 dark:hover:bg-red-950/60"
                >
                  <RotateCcw size={13} />
                  <span>{t('sidebar.resetDemoWorkspace')}</span>
                </button>
              </div>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              openSettings();
              onMobileClose();
            }}
            className="flex min-w-0 flex-1 items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-[#4A4740] transition hover:bg-[#EFECE6] hover:text-[#1C1B18] dark:text-[#C5C0B6] dark:hover:bg-[#23221E] dark:hover:text-[#F2F0EB]"
          >
            <span className="flex items-center gap-2">
              <Settings size={14} className="shrink-0 text-[#6E6A61] dark:text-[#A39E93]" />
              <span className="font-medium">{t('sidebar.settings')}</span>
            </span>
            <kbd className="rounded bg-[#EFECE6] px-1.5 py-0.5 font-mono text-[10px] text-[#6E6A61] max-md:hidden dark:bg-[#2A2824] dark:text-[#A39E93]">
              ⌘,
            </kbd>
          </button>

          <button
            type="button"
            onClick={toggleDarkMode}
            aria-label={
              resolvedTheme === 'dark'
                ? t('sidebar.switchToLight')
                : t('sidebar.switchToDark')
            }
            title={
              resolvedTheme === 'dark'
                ? t('sidebar.switchToLight')
                : t('sidebar.switchToDark')
            }
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#6E6A61] transition hover:bg-[#EFECE6] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:bg-[#23221E] dark:hover:text-[#F2F0EB]"
          >
            {resolvedTheme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmResetOpen}
        onOpenChange={setConfirmResetOpen}
        title={t('sidebar.resetConfirmTitle')}
        description={t('sidebar.resetConfirmDesc')}
        confirmLabel={t('sidebar.resetConfirmAction')}
        destructive
        onConfirm={async () => {
          await resetAllData();
          navigateToType('type_book');
          bumpDataVersion();
        }}
      />

      {/* Desktop drag-to-resize handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t('sidebar.resizeAriaLabel')}
        aria-valuemin={SIDEBAR_MIN_WIDTH}
        aria-valuemax={SIDEBAR_MAX_WIDTH}
        aria-valuenow={width}
        tabIndex={0}
        title={t('sidebar.resizeTitle')}
        onPointerDown={handleResizePointerDown}
        onDoubleClick={handleResizeDoubleClick}
        onKeyDown={handleResizeKeyDown}
        className="group/resize absolute inset-y-0 -right-1 z-30 w-2 cursor-col-resize touch-none select-none focus:outline-none max-md:hidden"
      >
        <div
          className={cn(
            'mx-auto h-full w-0.5 transition-colors',
            isResizing
              ? 'bg-amber-500'
              : 'bg-transparent group-hover/resize:bg-amber-400 group-focus-visible/resize:bg-amber-500',
          )}
        />
      </div>
    </aside>
  );
}
