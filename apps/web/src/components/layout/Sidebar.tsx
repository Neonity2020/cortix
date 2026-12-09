import * as Popover from '@radix-ui/react-popover';
import {
  Database,
  Hexagon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RotateCcw,
  Settings,
  Sparkles,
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
import { seedMockObjects } from '@cortix/db';
import { useI18n } from '@/lib/i18n';
import { ObjectIcon } from '@/lib/icons';
import { cn } from '@/lib/cn';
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
  const navigateToType = useWorkspaceStore((s) => s.navigateToType);
  const openSchemaModal = useWorkspaceStore((s) => s.openSchemaModal);
  const bumpDataVersion = useWorkspaceStore((s) => s.bumpDataVersion);
  const lastQueryStats = useWorkspaceStore((s) => s.lastQueryStats);

  const spaceName = useSettingsStore((s) => s.spaceName);
  const spaceSubtitle = useSettingsStore((s) => s.spaceSubtitle);
  const showQueryStats = useSettingsStore((s) => s.showQueryStats);
  const openSettings = useSettingsStore((s) => s.openSettings);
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

  const activeTypeId = route.kind === 'collection' ? route.typeId : null;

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
          'flex h-full w-14 shrink-0 flex-col items-center border-r border-[#E7E5E0] bg-[#F9F8F6] py-3',
          drawerClasses,
        )}
      >
        <button
          type="button"
          onClick={onToggleCollapse}
          className="mb-4 flex h-8 w-8 items-center justify-center rounded-lg text-[#6E6A61] transition hover:bg-[#EFECE6] hover:text-[#1C1B18]"
          title={t('sidebar.expandSidebar')}
        >
          <PanelLeftOpen size={17} />
        </button>

        <div className="flex flex-1 flex-col items-center gap-1.5 overflow-y-auto px-1">
          {orderedTypeIds.map((typeId) => {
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
                    ? 'bg-white shadow-xs ring-1 ring-[#E7E5E0]'
                    : 'hover:bg-[#EFECE6]',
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
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#6E6A61] transition hover:bg-[#EFECE6] hover:text-[#1C1B18]"
          >
            <Plus size={17} />
          </button>
          <button
            type="button"
            onClick={() => {
              openSettings();
              onMobileClose();
            }}
            aria-label={t('sidebar.settings')}
            title={t('sidebar.settingsTooltip')}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#6E6A61] transition hover:bg-[#EFECE6] hover:text-[#1C1B18]"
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
        'relative flex h-full w-64 shrink-0 flex-col border-r border-[#E7E5E0] bg-[#F9F8F6] md:w-[var(--sidebar-width)]',
        drawerClasses,
      )}
    >
      {/* Brand header */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#1C1B18] text-white shadow-xs">
            <Hexagon size={15} className="text-amber-400" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold tracking-tight text-[#1C1B18]">
              {spaceName.trim() || 'Cortix'}
            </div>
            <div className="truncate text-[11px] leading-none text-[#6E6A61]">
              {spaceSubtitle.trim() || t('sidebar.defaultSpaceSubtitle')}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onToggleCollapse}
          className="rounded-md p-1.5 text-[#6E6A61] transition hover:bg-[#EFECE6] hover:text-[#1C1B18] max-md:hidden"
          title={t('sidebar.collapseSidebar')}
        >
          <PanelLeftClose size={16} />
        </button>
        <button
          type="button"
          onClick={onMobileClose}
          className="rounded-md p-1.5 text-[#6E6A61] transition hover:bg-[#EFECE6] hover:text-[#1C1B18] md:hidden"
          aria-label={t('app.closeNavigation')}
          title={t('app.closeNavigation')}
        >
          <X size={16} />
        </button>
      </div>

      {/* Object Types section */}
      <div className="flex-1 overflow-y-auto px-2.5 py-2">
        <div className="mb-1.5 flex items-center justify-between px-2">
          <span className="text-[11px] font-semibold tracking-wider text-[#8C877C] uppercase">
            {t('sidebar.objectTypes')}
          </span>
          <button
            type="button"
            onClick={() => {
              openSchemaModal();
              onMobileClose();
            }}
            className="rounded p-0.5 text-[#6E6A61] transition hover:bg-[#EFECE6] hover:text-[#1C1B18]"
            title={t('sidebar.newObjectType')}
          >
            <Plus size={14} />
          </button>
        </div>

        <nav className="space-y-0.5" aria-label={t('sidebar.objectTypes')}>
          {orderedTypeIds.map((typeId) => {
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
                    ? 'bg-white font-medium text-[#1C1B18] shadow-xs ring-1 ring-[#E7E5E0]/80'
                    : 'text-[#4A4740] hover:bg-[#EFECE6]/80 hover:text-[#1C1B18]',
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
                      ? 'bg-[#F2EFE9] text-[#1C1B18]'
                      : 'text-[#8C877C] group-hover:text-[#6E6A61]',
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
                  className="hidden shrink-0 rounded p-1 text-[#8C877C] hover:bg-[#E7E5E0] hover:text-[#1C1B18] max-md:inline-flex md:group-hover:inline-flex"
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
          className="mt-2 flex w-full items-center gap-2 rounded-lg border border-dashed border-[#DCD8CF] px-2.5 py-1.5 text-xs font-medium text-[#6E6A61] transition hover:border-[#B9B3A6] hover:bg-[#EFECE6]/60 hover:text-[#1C1B18]"
        >
          <Plus size={14} />
          <span>{t('sidebar.newObjectType')}</span>
        </button>
      </div>

      {/* Footer / Local SQLite engine status & Settings */}
      <div className="space-y-1 border-t border-[#E7E5E0] p-2.5">
        <Popover.Root>
          <Popover.Trigger asChild>
            <button
              type="button"
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-[#6E6A61] transition hover:bg-[#EFECE6] hover:text-[#1C1B18]"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Database size={14} className="shrink-0 text-emerald-600" />
                <span className="truncate font-medium">SQLite · {backendName}</span>
              </span>
              {showQueryStats && (
                <span className="rounded bg-[#EFECE6] px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-[#4A4740]">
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
              className="z-50 w-64 max-w-[calc(100vw-1rem)] rounded-xl border border-[#E7E5E0] bg-white p-3 shadow-xl"
            >
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-[#1C1B18]">
                <Sparkles size={14} className="text-amber-600" />
                <span>{t('sidebar.engineToolsTitle')}</span>
              </div>
              <p className="mb-3 text-[11px] leading-relaxed text-[#6E6A61]">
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
                  className="flex w-full items-center gap-2 rounded-lg border border-[#E7E5E0] bg-[#F9F8F6] px-2.5 py-1.5 text-xs font-medium text-[#1C1B18] transition hover:bg-[#EFECE6] disabled:opacity-50"
                >
                  <Zap size={13} className="text-amber-600" />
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
                  className="flex w-full items-center gap-2 rounded-lg border border-red-200/80 bg-red-50/50 px-2.5 py-1.5 text-xs font-medium text-red-700 transition hover:bg-red-50"
                >
                  <RotateCcw size={13} />
                  <span>{t('sidebar.resetDemoWorkspace')}</span>
                </button>
              </div>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>

        <button
          type="button"
          onClick={() => {
            openSettings();
            onMobileClose();
          }}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-[#4A4740] transition hover:bg-[#EFECE6] hover:text-[#1C1B18]"
        >
          <span className="flex items-center gap-2">
            <Settings size={14} className="shrink-0 text-[#6E6A61]" />
            <span className="font-medium">{t('sidebar.settings')}</span>
          </span>
          <kbd className="rounded bg-[#EFECE6] px-1.5 py-0.5 font-mono text-[10px] text-[#6E6A61] max-md:hidden">
            ⌘,
          </kbd>
        </button>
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
