import { Menu, Sparkles } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { useAiStore } from '@/stores/useAiStore';
import { useSchemaStore } from '@/stores/useSchemaStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useSyncStore } from '@/stores/useSyncStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';

const CollectionPage = lazy(() =>
  import('@/components/views/CollectionPage').then((m) => ({
    default: m.CollectionPage,
  })),
);
const DailyNotesPage = lazy(() =>
  import('@/components/daily/DailyNotesPage').then((m) => ({
    default: m.DailyNotesPage,
  })),
);
const ObjectDetailPage = lazy(() =>
  import('@/components/object/ObjectDetailPage').then((m) => ({
    default: m.ObjectDetailPage,
  })),
);
const ObjectDetailModal = lazy(() =>
  import('@/components/object/ObjectDetailModal').then((m) => ({
    default: m.ObjectDetailModal,
  })),
);
const ObjectTypeModal = lazy(() =>
  import('@/components/schema/ObjectTypeModal').then((m) => ({
    default: m.ObjectTypeModal,
  })),
);
const SettingsModal = lazy(() =>
  import('@/components/settings/SettingsModal').then((m) => ({
    default: m.SettingsModal,
  })),
);
const AiAssistantDrawer = lazy(() =>
  import('@/components/ai/AiAssistantDrawer').then((m) => ({
    default: m.AiAssistantDrawer,
  })),
);
import {
  clampSidebarWidth,
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_WIDTH_STORAGE_KEY,
  Sidebar,
} from './Sidebar';

function readStoredSidebarWidth(): number {
  try {
    const raw = window.localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY);
    if (!raw) return SIDEBAR_DEFAULT_WIDTH;
    const parsed = Number(raw);
    return Number.isFinite(parsed)
      ? clampSidebarWidth(parsed)
      : SIDEBAR_DEFAULT_WIDTH;
  } catch {
    return SIDEBAR_DEFAULT_WIDTH;
  }
}

export function AppShell() {
  const initialized = useSchemaStore((s) => s.initialized);
  const initError = useSchemaStore((s) => s.initError);
  const orderedTypeIds = useSchemaStore((s) => s.orderedTypeIds);
  const typesById = useSchemaStore((s) => s.typesById);
  const bootstrap = useSchemaStore((s) => s.bootstrap);

  const route = useWorkspaceStore((s) => s.route);
  const peekStackLength = useWorkspaceStore((s) => s.peekStack.length);
  const schemaModalOpen = useWorkspaceStore((s) => s.schemaModalState.open);
  const syncFromUrl = useWorkspaceStore((s) => s.syncFromUrl);
  const navigateToType = useWorkspaceStore((s) => s.navigateToType);

  const spaceName = useSettingsStore((s) => s.spaceName);
  const settingsOpen = useSettingsStore((s) => s.settingsOpen);
  const aiOpen = useAiStore((s) => s.isOpen);
  const toggleAiDrawer = useAiStore((s) => s.toggleDrawer);
  const { t } = useI18n();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState<number>(readStoredSidebarWidth);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === ',') {
        e.preventDefault();
        const { settingsOpen, openSettings, closeSettings } =
          useSettingsStore.getState();
        if (settingsOpen) {
          closeSettings();
        } else {
          openSettings();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        useAiStore.getState().toggleDrawer();
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        useWorkspaceStore.getState().navigateToDaily();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleCommitSidebarWidth = useCallback((nextWidth: number) => {
    const clamped = clampSidebarWidth(nextWidth);
    try {
      window.localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(clamped));
    } catch {
      // Ignore storage quota/privacy errors
    }
  }, []);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    if (!initialized) return;
    return useSyncStore.getState().initSync();
  }, [initialized]);

  useEffect(() => {
    if (!initialized) return;
    const resolveFallback = () => {
      const { orderedTypeIds: ids, typesById: byId } = useSchemaStore.getState();
      if (ids.length === 0) return null;
      return byId['type_book'] ? 'type_book' : ids[0];
    };
    const fallback = resolveFallback();
    if (!fallback) return;
    syncFromUrl(fallback);

    const onPopState = () => {
      const nextFallback = resolveFallback();
      if (nextFallback) syncFromUrl(nextFallback);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [initialized, syncFromUrl]);

  // If current collection typeId was deleted, fallback cleanly
  useEffect(() => {
    if (!initialized || orderedTypeIds.length === 0) return;
    if (route.kind === 'collection' && !typesById[route.typeId]) {
      navigateToType(orderedTypeIds[0]);
    }
  }, [initialized, orderedTypeIds, route, typesById, navigateToType]);

  if (initError) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#F9F8F6] p-6 dark:bg-[#161513]">
        <div className="max-w-md rounded-xl border border-red-200 bg-white p-6 shadow-sm dark:border-red-900/60 dark:bg-[#23221E]">
          <h1 className="text-base font-semibold text-red-700 dark:text-red-400">
            {t('app.dbInitFailed')}
          </h1>
          <p className="mt-2 text-sm text-[#6E6A61] dark:text-[#A39E93]">{initError}</p>
        </div>
      </div>
    );
  }

  if (!initialized) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#F9F8F6] dark:bg-[#161513]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#E7E5E0] border-t-[#1C1B18] dark:border-[#312F2A] dark:border-t-[#F2F0EB]" />
          <p className="text-sm font-medium text-[#6E6A61] dark:text-[#A39E93]">
            {t('app.startingEngine')}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-white text-[#1C1B18] md:flex-row dark:bg-[#1C1B18] dark:text-[#F2F0EB]">
      {/* Mobile-only top bar: hamburger opens the navigation drawer */}
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-[#E7E5E0] bg-[#F9F8F6] px-3 md:hidden dark:border-[#312F2A] dark:bg-[#161513]">
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          aria-label={t('app.openNavigation')}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6E6A61] transition hover:bg-[#EFECE6] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:bg-[#2C2A25] dark:hover:text-[#F2F0EB]"
        >
          <Menu size={18} />
        </button>
        <span className="min-w-0 flex-1 truncate text-sm font-semibold tracking-tight">
          {spaceName.trim() || 'Cortix'}
        </span>
        <button
          type="button"
          onClick={toggleAiDrawer}
          aria-label={t('sidebar.aiAssistant')}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-amber-600 transition hover:bg-[#EFECE6] dark:text-amber-400 dark:hover:bg-[#2C2A25]"
        >
          <Sparkles size={16} />
        </button>
      </div>

      <Sidebar
        collapsed={sidebarCollapsed}
        width={sidebarWidth}
        onWidthChange={setSidebarWidth}
        onWidthCommit={handleCommitSidebarWidth}
        mobileOpen={mobileNavOpen}
        onMobileClose={() => setMobileNavOpen(false)}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
      />

      {mobileNavOpen && (
        <button
          type="button"
          aria-label={t('app.closeNavigation')}
          onClick={() => setMobileNavOpen(false)}
          className="fixed inset-0 z-40 bg-black/40 md:hidden"
        />
      )}

      <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-white dark:bg-[#1C1B18]">
        <Suspense
          fallback={
            <div className="flex flex-1 items-center justify-center">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#E7E5E0] border-t-[#1C1B18] dark:border-[#312F2A] dark:border-t-[#F2F0EB]" />
            </div>
          }
        >
          {route.kind === 'daily' ? (
            <DailyNotesPage dateKey={route.dateKey} />
          ) : route.kind === 'collection' ? (
            <CollectionPage typeId={route.typeId} />
          ) : (
            <ObjectDetailPage objectId={route.objectId} />
          )}
        </Suspense>
      </main>

      {peekStackLength > 0 && (
        <Suspense fallback={null}>
          <ObjectDetailModal />
        </Suspense>
      )}
      {schemaModalOpen && (
        <Suspense fallback={null}>
          <ObjectTypeModal />
        </Suspense>
      )}
      {aiOpen && (
        <Suspense fallback={null}>
          <AiAssistantDrawer />
        </Suspense>
      )}
      {settingsOpen && (
        <Suspense fallback={null}>
          <SettingsModal
            sidebarWidth={sidebarWidth}
            onSidebarWidthChange={setSidebarWidth}
            onSidebarWidthCommit={handleCommitSidebarWidth}
          />
        </Suspense>
      )}
    </div>
  );
}
