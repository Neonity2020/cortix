import * as Dialog from '@radix-ui/react-dialog';
import {
  Database,
  Download,
  FolderOpen,
  Globe,
  Hexagon,
  Info,
  Layers,
  Monitor,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sliders,
  Sun,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
} from '@/components/layout/Sidebar';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import {
  clearCustomAttachmentsDirectory,
  getAttachmentStorageStatus,
  getAttachmentStorageVersion,
  pickCustomAttachmentsDirectory,
  requestCustomDirectoryPermission,
  subscribeAttachmentStorage,
  type AttachmentStorageStatus,
} from '@/lib/attachments';
import { cn } from '@/lib/cn';
import { useI18n } from '@/lib/i18n';
import { ObjectIcon } from '@/lib/icons';
import { useSchemaStore } from '@/stores/useSchemaStore';
import {
  useSettingsStore,
  type SettingsTab,
  type ThemeMode,
} from '@/stores/useSettingsStore';
import { useSyncStore } from '@/stores/useSyncStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import {
  exportWorkspaceSnapshot,
  importWorkspaceSnapshot,
  seedMockObjects,
} from '@cortix/db';
import { formatTimestamp } from '@cortix/core';

const TABS: {
  id: SettingsTab;
  labelKey:
    | 'settings.tabs.general'
    | 'settings.tabs.types'
    | 'settings.tabs.sync'
    | 'settings.tabs.data'
    | 'settings.tabs.about';
  icon: typeof Settings;
}[] = [
  { id: 'general', labelKey: 'settings.tabs.general', icon: Sliders },
  { id: 'types', labelKey: 'settings.tabs.types', icon: Layers },
  { id: 'sync', labelKey: 'settings.tabs.sync', icon: RefreshCw },
  { id: 'data', labelKey: 'settings.tabs.data', icon: Database },
  { id: 'about', labelKey: 'settings.tabs.about', icon: Info },
];

const THEME_OPTIONS: {
  id: ThemeMode;
  labelKey:
    | 'settings.general.themeLight'
    | 'settings.general.themeDark'
    | 'settings.general.themeSystem';
  icon: typeof Sun;
}[] = [
  { id: 'light', labelKey: 'settings.general.themeLight', icon: Sun },
  { id: 'dark', labelKey: 'settings.general.themeDark', icon: Moon },
  { id: 'system', labelKey: 'settings.general.themeSystem', icon: Monitor },
];

interface SettingsModalProps {
  sidebarWidth: number;
  onSidebarWidthChange: (width: number) => void;
  onSidebarWidthCommit: (width: number) => void;
}

export function SettingsModal({
  sidebarWidth,
  onSidebarWidthChange,
  onSidebarWidthCommit,
}: SettingsModalProps) {
  const { locale, setLocale, t } = useI18n();

  const settingsOpen = useSettingsStore((s) => s.settingsOpen);
  const activeTab = useSettingsStore((s) => s.activeTab);
  const spaceName = useSettingsStore((s) => s.spaceName);
  const spaceSubtitle = useSettingsStore((s) => s.spaceSubtitle);
  const showQueryStats = useSettingsStore((s) => s.showQueryStats);
  const theme = useSettingsStore((s) => s.theme);
  const closeSettings = useSettingsStore((s) => s.closeSettings);
  const setActiveTab = useSettingsStore((s) => s.setActiveTab);
  const setSpaceName = useSettingsStore((s) => s.setSpaceName);
  const setSpaceSubtitle = useSettingsStore((s) => s.setSpaceSubtitle);
  const setShowQueryStats = useSettingsStore((s) => s.setShowQueryStats);
  const setTheme = useSettingsStore((s) => s.setTheme);
  const resetSettings = useSettingsStore((s) => s.resetSettings);

  const typesById = useSchemaStore((s) => s.typesById);
  const orderedTypeIds = useSchemaStore((s) => s.orderedTypeIds);
  const countsByTypeId = useSchemaStore((s) => s.countsByTypeId);
  const backendName = useSchemaStore((s) => s.backendName);
  const summariesById = useSchemaStore((s) => s.summariesById);
  const refreshCounts = useSchemaStore((s) => s.refreshCounts);
  const refreshSummaries = useSchemaStore((s) => s.refreshSummaries);
  const reloadAll = useSchemaStore((s) => s.reloadAll);
  const resetAllData = useSchemaStore((s) => s.resetAllData);

  const syncStatus = useSyncStore((s) => s.status);
  const syncHubAvailable = useSyncStore((s) => s.hubAvailable);
  const syncHubDisplayDir = useSyncStore((s) => s.hubDisplayDir);
  const syncDeviceId = useSyncStore((s) => s.deviceId);
  const syncLastSyncedAt = useSyncStore((s) => s.lastSyncedAt);
  const syncLastPulledSeq = useSyncStore((s) => s.lastPulledSeq);
  const syncPendingCount = useSyncStore((s) => s.pendingCount);
  const syncConflictCount = useSyncStore((s) => s.lastConflictCount);
  const syncLastError = useSyncStore((s) => s.lastError);
  const syncNow = useSyncStore((s) => s.syncNow);
  const pairWithToken = useSyncStore((s) => s.pairWithToken);
  const resyncFromHub = useSyncStore((s) => s.resyncFromHub);
  const refreshSyncMetrics = useSyncStore((s) => s.refreshLocalMetrics);

  const route = useWorkspaceStore((s) => s.route);
  const openSchemaModal = useWorkspaceStore((s) => s.openSchemaModal);
  const navigateToType = useWorkspaceStore((s) => s.navigateToType);
  const bumpDataVersion = useWorkspaceStore((s) => s.bumpDataVersion);
  const lastQueryStats = useWorkspaceStore((s) => s.lastQueryStats);

  const attachmentStorageVersion = useSyncExternalStore(
    subscribeAttachmentStorage,
    getAttachmentStorageVersion,
    getAttachmentStorageVersion,
  );

  const currentTypeId =
    route.kind === 'collection' && typesById[route.typeId]
      ? route.typeId
      : orderedTypeIds[0] ?? '';

  const [seedTypeId, setSeedTypeId] = useState(currentTypeId);
  const [seeding, setSeeding] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportCounts, setExportCounts] = useState<{
    types: number;
    objects: number;
  } | null>(null);
  const [importing, setImporting] = useState(false);
  const [importCounts, setImportCounts] = useState<{
    types: number;
    objects: number;
    views: number;
  } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [confirmResyncOpen, setConfirmResyncOpen] = useState(false);
  const [pairTokenDraft, setPairTokenDraft] = useState('');
  const [pairingBusy, setPairingBusy] = useState(false);
  const [attachmentStatus, setAttachmentStatus] =
    useState<AttachmentStorageStatus | null>(null);
  const [pickingFolder, setPickingFolder] = useState(false);

  useEffect(() => {
    if (settingsOpen && currentTypeId) {
      setSeedTypeId((prev) => (prev && typesById[prev] ? prev : currentTypeId));
      setExportCounts(null);
      setImportCounts(null);
      setImportError(null);
      void refreshSyncMetrics();
    }
  }, [settingsOpen, currentTypeId, typesById, refreshSyncMetrics]);

  useEffect(() => {
    if (!settingsOpen) return;
    let active = true;
    void getAttachmentStorageStatus().then((status) => {
      if (active) setAttachmentStatus(status);
    });
    return () => {
      active = false;
    };
  }, [settingsOpen, activeTab, attachmentStorageVersion]);

  const totalObjects = Object.values(countsByTypeId).reduce((acc, n) => acc + n, 0);

  const handleChooseAttachmentsFolder = async () => {
    if (pickingFolder) return;
    setPickingFolder(true);
    try {
      const next = await pickCustomAttachmentsDirectory();
      if (next) setAttachmentStatus(next);
    } catch {
      // Ignore picker cancel/errors
    } finally {
      setPickingFolder(false);
    }
  };

  const handleAuthorizeFolder = async () => {
    await requestCustomDirectoryPermission();
    const next = await getAttachmentStorageStatus();
    setAttachmentStatus(next);
  };

  const handleClearCustomFolder = async () => {
    const next = await clearCustomAttachmentsDirectory();
    setAttachmentStatus(next);
  };

  const handleExportJson = async () => {
    if (exporting) return;
    setExporting(true);
    setExportCounts(null);
    try {
      const snapshot = await exportWorkspaceSnapshot();
      const json = JSON.stringify(snapshot, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cortix-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setExportCounts({
        types: snapshot.objectTypes.length,
        objects: snapshot.objects.length,
      });
    } finally {
      setExporting(false);
    }
  };

  const handleImportJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || importing) return;
    setImporting(true);
    setImportCounts(null);
    setImportError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const counts = await importWorkspaceSnapshot(parsed);
      await reloadAll();
      bumpDataVersion();
      await refreshSyncMetrics();
      setImportCounts(counts);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err));
    } finally {
      setImporting(false);
    }
  };

  const syncStatusLabel = (() => {
    switch (syncStatus) {
      case 'syncing':
        return t('settings.sync.statusSyncing');
      case 'synced':
        return t('settings.sync.statusSynced');
      case 'offline':
        return t('settings.sync.statusOffline');
      case 'unpaired':
        return t('settings.sync.statusUnpaired');
      case 'error':
        return t('settings.sync.statusError');
      default:
        return t('settings.sync.statusIdle');
    }
  })();

  const handleSeed1000 = async () => {
    const schema = seedTypeId ? typesById[seedTypeId] : undefined;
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

  const attachmentBackendLabel = (() => {
    if (!attachmentStatus) return '';
    switch (attachmentStatus.activeBackend) {
      case 'custom-folder':
        return t('settings.data.attachmentsBackendCustom');
      case 'user-dir':
        return t('settings.data.attachmentsBackendUserDir');
      case 'opfs':
        return t('settings.data.attachmentsBackendOpfs');
      case 'indexeddb':
        return t('settings.data.attachmentsBackendIdb');
    }
  })();

  return (
    <Dialog.Root
      open={settingsOpen}
      onOpenChange={(open) => {
        if (!open) closeSettings();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[1px] dark:bg-black/60" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex h-[80dvh] max-h-[640px] w-[94vw] max-w-3xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-[#E7E5E0] bg-white shadow-2xl focus:outline-none max-md:inset-0 max-md:h-auto max-md:max-h-none max-md:w-full max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-none max-md:border-0 dark:border-[#312F2A] dark:bg-[#1E1D1A]">
          {/* Header */}
          <div className="flex shrink-0 items-center justify-between border-b border-[#E7E5E0] px-4 py-3.5 md:px-6 dark:border-[#2E2C27]">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F2EFE9] text-[#1C1B18] dark:bg-[#2C2A25] dark:text-[#F2F0EB]">
                <Settings size={16} />
              </div>
              <div>
                <Dialog.Title className="text-base font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
                  {t('settings.title')}
                </Dialog.Title>
                <Dialog.Description className="text-xs text-[#6E6A61] dark:text-[#A39E93]">
                  {t('settings.description')}
                </Dialog.Description>
              </div>
            </div>

            <Dialog.Close asChild>
              <button
                type="button"
                aria-label={t('settings.closeAria')}
                className="rounded-lg p-1.5 text-[#6E6A61] hover:bg-[#F2EFE9] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:bg-[#2C2A25] dark:hover:text-[#F2F0EB]"
              >
                <X size={18} />
              </button>
            </Dialog.Close>
          </div>

          {/* Body: Left Rail (desktop) / Top Tab Strip (mobile) + Panel */}
          <div className="flex min-h-0 flex-1 flex-col md:flex-row">
            <nav
              role="tablist"
              aria-label={t('settings.sectionsAria')}
              className="flex shrink-0 gap-1 overflow-x-auto border-b border-[#E7E5E0] bg-[#FAF9F7] p-2 md:w-52 md:flex-col md:border-r md:border-b-0 md:p-3 dark:border-[#2E2C27] dark:bg-[#161513]"
            >
              {TABS.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      'flex shrink-0 items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition md:w-full',
                      active
                        ? 'bg-white text-[#1C1B18] shadow-xs ring-1 ring-[#E7E5E0] dark:bg-[#262420] dark:text-[#F2F0EB] dark:ring-[#3A3731]'
                        : 'text-[#6E6A61] hover:bg-[#EFECE6]/70 hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:bg-[#23221E] dark:hover:text-[#F2F0EB]',
                    )}
                  >
                    <Icon size={14} className="shrink-0" />
                    <span>{t(tab.labelKey)}</span>
                  </button>
                );
              })}
            </nav>

            <div className="min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
              {activeTab === 'general' && (
                <div className="space-y-5">
                  {/* Appearance / Theme Switcher */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E7E5E0] bg-white p-4 dark:border-[#312F2A] dark:bg-[#23221E]">
                    <div className="flex items-start gap-2.5">
                      <Moon
                        size={16}
                        className="mt-0.5 shrink-0 text-[#6E6A61] dark:text-[#A39E93]"
                      />
                      <div>
                        <div className="text-xs font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
                          {t('settings.general.themeTitle')}
                        </div>
                        <div className="text-[11px] text-[#6E6A61] dark:text-[#A39E93]">
                          {t('settings.general.themeDesc')}
                        </div>
                      </div>
                    </div>

                    <div
                      role="radiogroup"
                      aria-label={t('settings.general.themeTitle')}
                      className="inline-flex rounded-lg border border-[#E7E5E0] bg-[#FAF9F7] p-0.5 dark:border-[#35332D] dark:bg-[#161513]"
                    >
                      {THEME_OPTIONS.map((opt) => {
                        const Icon = opt.icon;
                        const selected = theme === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() => setTheme(opt.id)}
                            className={cn(
                              'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition',
                              selected
                                ? 'bg-white text-[#1C1B18] shadow-2xs dark:bg-[#2E2C27] dark:text-[#F2F0EB]'
                                : 'text-[#6E6A61] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:text-[#F2F0EB]',
                            )}
                          >
                            <Icon size={12} />
                            <span>{t(opt.labelKey)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Language Switcher */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E7E5E0] bg-white p-4 dark:border-[#312F2A] dark:bg-[#23221E]">
                    <div className="flex items-start gap-2.5">
                      <Globe
                        size={16}
                        className="mt-0.5 shrink-0 text-[#6E6A61] dark:text-[#A39E93]"
                      />
                      <div>
                        <div className="text-xs font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
                          {t('settings.general.languageTitle')}
                        </div>
                        <div className="text-[11px] text-[#6E6A61] dark:text-[#A39E93]">
                          {t('settings.general.languageDesc')}
                        </div>
                      </div>
                    </div>

                    <div
                      role="radiogroup"
                      aria-label={t('settings.general.languageTitle')}
                      className="inline-flex rounded-lg border border-[#E7E5E0] bg-[#FAF9F7] p-0.5 dark:border-[#35332D] dark:bg-[#161513]"
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={locale === 'en'}
                        onClick={() => setLocale('en')}
                        className={cn(
                          'rounded-md px-3 py-1 text-xs font-medium transition',
                          locale === 'en'
                            ? 'bg-white text-[#1C1B18] shadow-2xs dark:bg-[#2E2C27] dark:text-[#F2F0EB]'
                            : 'text-[#6E6A61] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:text-[#F2F0EB]',
                        )}
                      >
                        {t('settings.general.english')}
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={locale === 'zh'}
                        onClick={() => setLocale('zh')}
                        className={cn(
                          'rounded-md px-3 py-1 text-xs font-medium transition',
                          locale === 'zh'
                            ? 'bg-white text-[#1C1B18] shadow-2xs dark:bg-[#2E2C27] dark:text-[#F2F0EB]'
                            : 'text-[#6E6A61] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:text-[#F2F0EB]',
                        )}
                      >
                        {t('settings.general.chinese')}
                      </button>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
                      {t('settings.general.identityTitle')}
                    </h3>
                    <p className="mt-0.5 text-xs text-[#6E6A61] dark:text-[#A39E93]">
                      {t('settings.general.identityDesc')}
                    </p>
                  </div>

                  <div className="space-y-3 rounded-xl border border-[#E7E5E0] bg-[#FAF9F7]/60 p-4 dark:border-[#312F2A] dark:bg-[#23221E]/60">
                    <div>
                      <label
                        htmlFor="settings-space-name"
                        className="mb-1 block text-xs font-medium text-[#6E6A61] dark:text-[#A39E93]"
                      >
                        {t('settings.general.spaceName')}
                      </label>
                      <input
                        id="settings-space-name"
                        type="text"
                        value={spaceName}
                        onChange={(e) => setSpaceName(e.target.value)}
                        onBlur={() => {
                          if (!spaceName.trim()) setSpaceName('Cortix');
                        }}
                        placeholder="Cortix"
                        className="w-full rounded-lg border border-[#E7E5E0] bg-white px-3 py-1.5 text-sm text-[#1C1B18] focus:border-[#1C1B18] focus:outline-none dark:border-[#3A3731] dark:bg-[#1C1B18] dark:text-[#F2F0EB] dark:focus:border-[#F2F0EB]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="settings-space-subtitle"
                        className="mb-1 block text-xs font-medium text-[#6E6A61] dark:text-[#A39E93]"
                      >
                        {t('settings.general.spaceSubtitle')}
                      </label>
                      <input
                        id="settings-space-subtitle"
                        type="text"
                        value={spaceSubtitle}
                        onChange={(e) => setSpaceSubtitle(e.target.value)}
                        placeholder={t('sidebar.defaultSpaceSubtitle')}
                        className="w-full rounded-lg border border-[#E7E5E0] bg-white px-3 py-1.5 text-sm text-[#1C1B18] focus:border-[#1C1B18] focus:outline-none dark:border-[#3A3731] dark:bg-[#1C1B18] dark:text-[#F2F0EB] dark:focus:border-[#F2F0EB]"
                      />
                    </div>
                  </div>

                  <div className="space-y-3 rounded-xl border border-[#E7E5E0] bg-white p-4 dark:border-[#312F2A] dark:bg-[#23221E]">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
                          {t('settings.general.sidebarWidthTitle')}
                        </div>
                        <div className="text-[11px] text-[#6E6A61] dark:text-[#A39E93]">
                          {t('settings.general.sidebarWidthDesc', {
                            min: SIDEBAR_MIN_WIDTH,
                            max: SIDEBAR_MAX_WIDTH,
                          })}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onSidebarWidthChange(SIDEBAR_DEFAULT_WIDTH);
                          onSidebarWidthCommit(SIDEBAR_DEFAULT_WIDTH);
                        }}
                        className="rounded-md border border-[#E7E5E0] bg-[#FAF9F7] px-2 py-1 text-[11px] font-medium text-[#1C1B18] hover:bg-[#EFECE6] dark:border-[#3A3731] dark:bg-[#1C1B18] dark:text-[#F2F0EB] dark:hover:bg-[#2C2A25]"
                      >
                        {t('settings.general.resetWidth', {
                          width: SIDEBAR_DEFAULT_WIDTH,
                        })}
                      </button>
                    </div>

                    <div className="flex items-center gap-3">
                      <input
                        type="range"
                        aria-label={t('settings.general.sidebarWidthTitle')}
                        min={SIDEBAR_MIN_WIDTH}
                        max={SIDEBAR_MAX_WIDTH}
                        value={sidebarWidth}
                        onChange={(e) => {
                          const next = Number(e.target.value);
                          onSidebarWidthChange(next);
                          onSidebarWidthCommit(next);
                        }}
                        className="flex-1 accent-[#1C1B18] dark:accent-amber-500"
                      />
                      <span className="w-12 text-right font-mono text-xs tabular-nums text-[#4A4740] dark:text-[#C5C0B6]">
                        {sidebarWidth}px
                      </span>
                    </div>

                    <label className="flex cursor-pointer items-center justify-between border-t border-[#F2EFE9] pt-3 dark:border-[#2E2C27]">
                      <div>
                        <div className="text-xs font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
                          {t('settings.general.showLatencyTitle')}
                        </div>
                        <div className="text-[11px] text-[#6E6A61] dark:text-[#A39E93]">
                          {t('settings.general.showLatencyDesc')}
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={showQueryStats}
                        onChange={(e) => setShowQueryStats(e.target.checked)}
                        className="h-4 w-4 rounded border-[#D5D1C8] accent-[#1C1B18] dark:border-[#46433C] dark:accent-amber-500"
                      />
                    </label>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        resetSettings();
                        onSidebarWidthChange(SIDEBAR_DEFAULT_WIDTH);
                        onSidebarWidthCommit(SIDEBAR_DEFAULT_WIDTH);
                      }}
                      className="text-xs font-medium text-[#6E6A61] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:text-[#F2F0EB]"
                    >
                      {t('settings.general.restoreDefaults')}
                    </button>
                  </div>
                </div>
              )}

              {activeTab === 'types' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
                        {t('settings.types.heading', { count: orderedTypeIds.length })}
                      </h3>
                      <p className="mt-0.5 text-xs text-[#6E6A61] dark:text-[#A39E93]">
                        {t('settings.types.subheading')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        closeSettings();
                        openSchemaModal();
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#1C1B18] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#33312C] dark:bg-[#F2F0EB] dark:text-[#1C1B18] dark:hover:bg-[#E0DDD6]"
                    >
                      <Plus size={13} />
                      <span>{t('settings.types.newType')}</span>
                    </button>
                  </div>

                  <div className="divide-y divide-[#EFECE6] rounded-xl border border-[#E7E5E0] dark:divide-[#2E2C27] dark:border-[#312F2A]">
                    {orderedTypeIds.map((id) => {
                      const typeSchema = typesById[id];
                      if (!typeSchema) return null;
                      const objCount = countsByTypeId[id] ?? 0;
                      return (
                        <div
                          key={id}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-[#FAF9F7] dark:hover:bg-[#262420]"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <div
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E7E5E0] dark:border-[#35332D]"
                              style={{ backgroundColor: `${typeSchema.color}18` }}
                            >
                              <ObjectIcon
                                icon={typeSchema.icon}
                                color={typeSchema.color}
                                size={16}
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate text-sm font-medium text-[#1C1B18] dark:text-[#F2F0EB]">
                                  {typeSchema.pluralName}
                                </span>
                                {typeSchema.isSystem && (
                                  <span className="rounded bg-[#F2EFE9] px-1.5 py-0.5 text-[10px] text-[#6E6A61] dark:bg-[#2E2C27] dark:text-[#A39E93]">
                                    {t('common.system')}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-[#8C877C] dark:text-[#9E998E]">
                                {t('settings.types.meta', {
                                  props: typeSchema.properties.length,
                                  objs: objCount,
                                })}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              closeSettings();
                              openSchemaModal(id);
                            }}
                            className="shrink-0 rounded-lg border border-[#E7E5E0] bg-white px-2.5 py-1 text-xs font-medium text-[#1C1B18] hover:bg-[#F2EFE9] dark:border-[#3A3731] dark:bg-[#23221E] dark:text-[#F2F0EB] dark:hover:bg-[#2E2C27]"
                          >
                            {t('common.configure')}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {activeTab === 'sync' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
                        {t('settings.sync.heading')}
                      </h3>
                      <p className="mt-0.5 text-xs text-[#6E6A61] dark:text-[#A39E93]">
                        {t('settings.sync.subheading')}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={syncStatus === 'syncing'}
                      onClick={() => void syncNow()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C1B18] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#33312C] disabled:opacity-50 dark:bg-[#F2F0EB] dark:text-[#1C1B18] dark:hover:bg-[#E0DDD6]"
                    >
                      <RefreshCw
                        size={13}
                        className={syncStatus === 'syncing' ? 'animate-spin' : ''}
                      />
                      <span>
                        {syncStatus === 'syncing'
                          ? t('settings.sync.syncing')
                          : t('settings.sync.syncNow')}
                      </span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    <div className="rounded-xl border border-[#E7E5E0] bg-[#FAF9F7] p-3 dark:border-[#312F2A] dark:bg-[#23221E]">
                      <div className="text-[11px] text-[#8C877C] dark:text-[#9E998E]">
                        {t('settings.sync.statusLabel')}
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
                        <span
                          className={cn(
                            'h-2 w-2 shrink-0 rounded-full',
                            syncStatus === 'synced'
                              ? 'bg-emerald-500'
                              : syncStatus === 'syncing'
                                ? 'bg-amber-500'
                                : syncStatus === 'error' || syncStatus === 'unpaired'
                                  ? 'bg-red-500'
                                  : 'bg-[#A8A296]',
                          )}
                        />
                        <span className="truncate">{syncStatusLabel}</span>
                      </div>
                    </div>

                    <div className="rounded-xl border border-[#E7E5E0] bg-[#FAF9F7] p-3 dark:border-[#312F2A] dark:bg-[#23221E]">
                      <div className="text-[11px] text-[#8C877C] dark:text-[#9E998E]">
                        {t('settings.sync.watermark')}
                      </div>
                      <div className="mt-1 font-mono text-xs font-semibold tabular-nums text-[#1C1B18] dark:text-[#F2F0EB]">
                        #{syncLastPulledSeq}
                      </div>
                    </div>

                    <div className="rounded-xl border border-[#E7E5E0] bg-[#FAF9F7] p-3 dark:border-[#312F2A] dark:bg-[#23221E]">
                      <div className="text-[11px] text-[#8C877C] dark:text-[#9E998E]">
                        {t('settings.sync.pendingChanges')}
                      </div>
                      <div className="mt-1 font-mono text-xs font-semibold tabular-nums text-[#1C1B18] dark:text-[#F2F0EB]">
                        {syncPendingCount}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2 rounded-xl border border-[#E7E5E0] bg-white p-4 text-xs dark:border-[#312F2A] dark:bg-[#23221E]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#6E6A61] dark:text-[#A39E93]">
                        {t('settings.sync.lastSynced')}
                      </span>
                      <span className="font-medium text-[#1C1B18] dark:text-[#F2F0EB]">
                        {syncLastSyncedAt
                          ? formatTimestamp(syncLastSyncedAt)
                          : t('settings.sync.neverSynced')}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#6E6A61] dark:text-[#A39E93]">
                        {t('settings.sync.hubLocation')}
                      </span>
                      <span className="truncate font-mono text-[11px] text-[#1C1B18] dark:text-[#F2F0EB]">
                        {syncHubDisplayDir ?? '~/.cortix/sync'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#6E6A61] dark:text-[#A39E93]">
                        {t('settings.sync.deviceId')}
                      </span>
                      <span className="truncate font-mono text-[11px] text-[#6E6A61] dark:text-[#A39E93]">
                        {syncDeviceId ?? '—'}
                      </span>
                    </div>
                  </div>

                  {syncConflictCount > 0 && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                      {t('settings.sync.conflictNotice', { count: syncConflictCount })}
                    </div>
                  )}

                  {syncLastError && (
                    <div className="rounded-xl border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                      {syncLastError}
                    </div>
                  )}

                  {syncHubAvailable && syncStatus === 'unpaired' && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!pairTokenDraft.trim() || pairingBusy) return;
                        setPairingBusy(true);
                        try {
                          const ok = await pairWithToken(pairTokenDraft);
                          if (ok) setPairTokenDraft('');
                        } finally {
                          setPairingBusy(false);
                        }
                      }}
                      className="space-y-2.5 rounded-xl border border-[#E7E5E0] bg-white p-4 dark:border-[#312F2A] dark:bg-[#23221E]"
                    >
                      <div className="text-xs font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
                        {t('settings.sync.pairingTitle')}
                      </div>
                      <p className="text-[11px] text-[#6E6A61] dark:text-[#A39E93]">
                        {t('settings.sync.pairingDesc')}
                      </p>
                      <div className="flex gap-2">
                        <input
                          type="password"
                          value={pairTokenDraft}
                          onChange={(e) => setPairTokenDraft(e.target.value)}
                          placeholder={t('settings.sync.pairingPlaceholder')}
                          className="h-8 min-w-0 flex-1 rounded-lg border border-[#E7E5E0] bg-white px-2.5 font-mono text-xs text-[#1C1B18] focus:border-[#1C1B18] focus:outline-none dark:border-[#3A3731] dark:bg-[#1C1B18] dark:text-[#F2F0EB] dark:focus:border-[#F2F0EB]"
                        />
                        <button
                          type="submit"
                          disabled={pairingBusy || !pairTokenDraft.trim()}
                          className="rounded-lg bg-[#1C1B18] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#33312C] disabled:opacity-50 dark:bg-[#F2F0EB] dark:text-[#1C1B18]"
                        >
                          {t('settings.sync.pairingBtn')}
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E7E5E0] bg-white p-4 dark:border-[#312F2A] dark:bg-[#23221E]">
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
                        {t('settings.sync.resyncTitle')}
                      </div>
                      <div className="text-[11px] text-[#6E6A61] dark:text-[#A39E93]">
                        {t('settings.sync.resyncDesc')}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!syncHubAvailable}
                      onClick={() => setConfirmResyncOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E5E0] bg-[#FAF9F7] px-3 py-1.5 text-xs font-medium text-[#1C1B18] hover:bg-[#EFECE6] disabled:opacity-50 dark:border-[#3A3731] dark:bg-[#1C1B18] dark:text-[#F2F0EB] dark:hover:bg-[#2C2A25]"
                    >
                      <RotateCcw size={13} />
                      <span>{t('settings.sync.resyncBtn')}</span>
                    </button>
                  </div>
                </div>
              )}

              {activeTab === 'data' && (
                <div className="space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
                      {t('settings.data.heading')}
                    </h3>
                    <p className="mt-0.5 text-xs text-[#6E6A61] dark:text-[#A39E93]">
                      {t('settings.data.subheading')}
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="rounded-xl border border-[#E7E5E0] bg-[#FAF9F7] p-3 dark:border-[#312F2A] dark:bg-[#23221E]">
                      <div className="text-[11px] text-[#8C877C] dark:text-[#9E998E]">
                        {t('settings.data.storageVfs')}
                      </div>
                      <div className="mt-1 text-sm font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
                        SQLite · {backendName}
                      </div>
                    </div>
                    <div className="rounded-xl border border-[#E7E5E0] bg-[#FAF9F7] p-3 dark:border-[#312F2A] dark:bg-[#23221E]">
                      <div className="text-[11px] text-[#8C877C] dark:text-[#9E998E]">
                        {t('settings.data.totalObjects')}
                      </div>
                      <div className="mt-1 text-sm font-semibold tabular-nums text-[#1C1B18] dark:text-[#F2F0EB]">
                        {totalObjects}
                      </div>
                    </div>
                    <div className="rounded-xl border border-[#E7E5E0] bg-[#FAF9F7] p-3 dark:border-[#312F2A] dark:bg-[#23221E]">
                      <div className="text-[11px] text-[#8C877C] dark:text-[#9E998E]">
                        {t('settings.data.lastQuery')}
                      </div>
                      <div className="mt-1 text-sm font-semibold tabular-nums text-[#1C1B18] dark:text-[#F2F0EB]">
                        {lastQueryStats.durationMs.toFixed(1)} ms
                      </div>
                    </div>
                  </div>

                  {/* Image Attachments Directory Card */}
                  <div className="space-y-3 rounded-xl border border-[#E7E5E0] bg-white p-4 dark:border-[#312F2A] dark:bg-[#23221E]">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
                          <FolderOpen size={14} className="shrink-0 text-amber-600 dark:text-amber-400" />
                          <span>{t('settings.data.attachmentsTitle')}</span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#6E6A61] dark:text-[#A39E93]">
                          {t('settings.data.attachmentsDesc')}
                        </div>
                      </div>
                    </div>

                    {attachmentStatus && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#EFECE6] bg-[#FAF9F7] px-3 py-2 text-xs dark:border-[#35332D] dark:bg-[#1C1B18]">
                        <div className="min-w-0">
                          <div className="text-[10px] font-medium tracking-wide text-[#8C877C] uppercase">
                            {t('settings.data.attachmentsLocation')} · {attachmentBackendLabel}
                          </div>
                          <div className="truncate font-mono text-xs font-medium text-[#1C1B18] dark:text-[#F2F0EB]">
                            {attachmentStatus.locationLabel}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {attachmentStatus.customFolderName &&
                            attachmentStatus.customFolderPermission !== 'granted' && (
                              <button
                                type="button"
                                onClick={() => void handleAuthorizeFolder()}
                                className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-amber-700"
                              >
                                <ShieldCheck size={12} />
                                <span>{t('settings.data.attachmentsAuthorize')}</span>
                              </button>
                            )}

                          {attachmentStatus.canPickCustomFolder && (
                            <button
                              type="button"
                              disabled={pickingFolder}
                              onClick={() => void handleChooseAttachmentsFolder()}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E5E0] bg-white px-2.5 py-1 text-xs font-medium text-[#1C1B18] hover:bg-[#EFECE6] disabled:opacity-50 dark:border-[#3A3731] dark:bg-[#23221E] dark:text-[#F2F0EB] dark:hover:bg-[#2E2C27]"
                            >
                              <FolderOpen size={12} />
                              <span>
                                {attachmentStatus.customFolderName
                                  ? t('settings.data.attachmentsChangeFolder')
                                  : t('settings.data.attachmentsChooseFolder')}
                              </span>
                            </button>
                          )}

                          {attachmentStatus.customFolderName && (
                            <button
                              type="button"
                              onClick={() => void handleClearCustomFolder()}
                              className="rounded-lg px-2 py-1 text-xs text-[#6E6A61] hover:bg-[#EFECE6] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:bg-[#2C2A25] dark:hover:text-[#F2F0EB]"
                            >
                              {t('settings.data.attachmentsUseDefault')}
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {attachmentStatus?.customFolderName &&
                      attachmentStatus.customFolderPermission !== 'granted' && (
                        <div className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                          {t('settings.data.attachmentsPermissionNeeded')}
                        </div>
                      )}

                    {attachmentStatus && !attachmentStatus.canPickCustomFolder && (
                      <div className="text-[11px] text-[#8C877C] dark:text-[#9E998E]">
                        {t('settings.data.attachmentsUnsupported')}
                      </div>
                    )}
                  </div>

                  <div className="space-y-3 rounded-xl border border-[#E7E5E0] bg-white p-4 dark:border-[#312F2A] dark:bg-[#23221E]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
                          {t('settings.data.exportTitle')}
                        </div>
                        <div className="text-[11px] text-[#6E6A61] dark:text-[#A39E93]">
                          {t('settings.data.exportDesc')}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={exporting}
                        onClick={() => void handleExportJson()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E5E0] bg-[#FAF9F7] px-3 py-1.5 text-xs font-medium text-[#1C1B18] hover:bg-[#EFECE6] disabled:opacity-50 dark:border-[#3A3731] dark:bg-[#1C1B18] dark:text-[#F2F0EB] dark:hover:bg-[#2C2A25]"
                      >
                        <Download size={13} />
                        <span>
                          {exporting
                            ? t('settings.data.exporting')
                            : t('settings.data.exportJson')}
                        </span>
                      </button>
                    </div>
                    {exportCounts && (
                      <div className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                        {t('settings.data.exportedBanner', {
                          types: exportCounts.types,
                          objects: exportCounts.objects,
                        })}
                      </div>
                    )}
                  </div>

                  <div className="space-y-3 rounded-xl border border-[#E7E5E0] bg-white p-4 dark:border-[#312F2A] dark:bg-[#23221E]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
                          {t('settings.data.importTitle')}
                        </div>
                        <div className="text-[11px] text-[#6E6A61] dark:text-[#A39E93]">
                          {t('settings.data.importDesc')}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={importing}
                        onClick={() => importInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E5E0] bg-[#FAF9F7] px-3 py-1.5 text-xs font-medium text-[#1C1B18] hover:bg-[#EFECE6] disabled:opacity-50 dark:border-[#3A3731] dark:bg-[#1C1B18] dark:text-[#F2F0EB] dark:hover:bg-[#2C2A25]"
                      >
                        <Upload size={13} />
                        <span>
                          {importing
                            ? t('settings.data.importing')
                            : t('settings.data.importJson')}
                        </span>
                      </button>
                      <input
                        ref={importInputRef}
                        type="file"
                        accept="application/json,.json"
                        className="hidden"
                        onChange={(e) => void handleImportJsonFile(e)}
                      />
                    </div>
                    {importCounts && (
                      <div className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                        {t('settings.data.importedBanner', {
                          types: importCounts.types,
                          objects: importCounts.objects,
                          views: importCounts.views,
                        })}
                      </div>
                    )}
                    {importError && (
                      <div className="rounded-lg bg-red-50 px-2.5 py-1.5 text-[11px] font-medium text-red-700 dark:bg-red-950/50 dark:text-red-300">
                        {t('settings.data.importFailed', { error: importError })}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2.5 rounded-xl border border-[#E7E5E0] bg-white p-4 dark:border-[#312F2A] dark:bg-[#23221E]">
                    <div>
                      <div className="text-xs font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
                        {t('settings.data.seedTitle')}
                      </div>
                      <div className="text-[11px] text-[#6E6A61] dark:text-[#A39E93]">
                        {t('settings.data.seedDesc')}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={seedTypeId}
                        onChange={(e) => setSeedTypeId(e.target.value)}
                        aria-label={t('settings.data.seedAria')}
                        className="h-8 min-w-[140px] flex-1 rounded-lg border border-[#E7E5E0] bg-white px-2.5 text-xs text-[#1C1B18] focus:border-[#1C1B18] focus:outline-none dark:border-[#3A3731] dark:bg-[#1C1B18] dark:text-[#F2F0EB] dark:focus:border-[#F2F0EB]"
                      >
                        {orderedTypeIds.map((id) => {
                          const typeSchema = typesById[id];
                          if (!typeSchema) return null;
                          return (
                            <option key={id} value={id}>
                              {typeSchema.pluralName}
                            </option>
                          );
                        })}
                      </select>
                      <button
                        type="button"
                        disabled={seeding || !seedTypeId}
                        onClick={() => void handleSeed1000()}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E7E5E0] bg-[#FAF9F7] px-3 text-xs font-medium text-[#1C1B18] hover:bg-[#EFECE6] disabled:opacity-50 dark:border-[#3A3731] dark:bg-[#1C1B18] dark:text-[#F2F0EB] dark:hover:bg-[#2C2A25]"
                      >
                        <Zap size={13} className="text-amber-600 dark:text-amber-400" />
                        <span>
                          {seeding
                            ? t('settings.data.seedingBtn')
                            : t('settings.data.seedBtn')}
                        </span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50/40 p-4 dark:border-red-900/50 dark:bg-red-950/30">
                    <div>
                      <div className="text-xs font-semibold text-red-800 dark:text-red-300">
                        {t('settings.data.dangerTitle')}
                      </div>
                      <div className="text-[11px] text-red-700/80 dark:text-red-300/80">
                        {t('settings.data.dangerDesc')}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setConfirmResetOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                    >
                      <RotateCcw size={13} />
                      <span>{t('settings.data.resetBtn')}</span>
                    </button>
                  </div>
                </div>
              )}

              {activeTab === 'about' && (
                <div className="space-y-4">
                  <div className="flex items-center gap-3 rounded-xl border border-[#E7E5E0] bg-[#FAF9F7] p-4 dark:border-[#312F2A] dark:bg-[#23221E]">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1C1B18] text-white shadow-xs dark:bg-[#2E2C27] dark:ring-1 dark:ring-[#3D3A33]">
                      <Hexagon size={20} className="text-amber-400" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
                        {t('settings.about.version')}
                      </div>
                      <div className="text-xs text-[#6E6A61] dark:text-[#A39E93]">
                        {t('settings.about.tagline')}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#E7E5E0] bg-white p-4 dark:border-[#312F2A] dark:bg-[#23221E]">
                    <div className="mb-2.5 text-xs font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
                      {t('settings.about.shortcutsTitle')}
                    </div>
                    <div className="divide-y divide-[#F2EFE9] text-xs dark:divide-[#2E2C27]">
                      <div className="flex items-center justify-between py-2">
                        <span className="text-[#4A4740] dark:text-[#C5C0B6]">
                          {t('settings.about.shortcutSettings')}
                        </span>
                        <kbd className="rounded border border-[#E7E5E0] bg-[#FAF9F7] px-2 py-0.5 font-mono text-[11px] text-[#1C1B18] dark:border-[#3A3731] dark:bg-[#1C1B18] dark:text-[#F2F0EB]">
                          ⌘ , / Ctrl+,
                        </kbd>
                      </div>
                      <div className="flex items-center justify-between py-2">
                        <span className="text-[#4A4740] dark:text-[#C5C0B6]">
                          {t('settings.about.shortcutAi')}
                        </span>
                        <kbd className="rounded border border-[#E7E5E0] bg-[#FAF9F7] px-2 py-0.5 font-mono text-[11px] text-[#1C1B18] dark:border-[#3A3731] dark:bg-[#1C1B18] dark:text-[#F2F0EB]">
                          ⌘ J / Ctrl+J
                        </kbd>
                      </div>
                      <div className="flex items-center justify-between py-2">
                        <span className="text-[#4A4740] dark:text-[#C5C0B6]">
                          {t('settings.about.shortcutDaily')}
                        </span>
                        <kbd className="rounded border border-[#E7E5E0] bg-[#FAF9F7] px-2 py-0.5 font-mono text-[11px] text-[#1C1B18] dark:border-[#3A3731] dark:bg-[#1C1B18] dark:text-[#F2F0EB]">
                          ⌘ ⇧ D / Ctrl+Shift+D
                        </kbd>
                      </div>
                      <div className="flex items-center justify-between py-2">
                        <span className="text-[#4A4740] dark:text-[#C5C0B6]">
                          {t('settings.about.shortcutInlineEdit')}
                        </span>
                        <div className="flex items-center gap-1">
                          <kbd className="rounded border border-[#E7E5E0] bg-[#FAF9F7] px-2 py-0.5 font-mono text-[11px] text-[#1C1B18] dark:border-[#3A3731] dark:bg-[#1C1B18] dark:text-[#F2F0EB]">
                            Enter
                          </kbd>
                          <kbd className="rounded border border-[#E7E5E0] bg-[#FAF9F7] px-2 py-0.5 font-mono text-[11px] text-[#1C1B18] dark:border-[#3A3731] dark:bg-[#1C1B18] dark:text-[#F2F0EB]">
                            Esc
                          </kbd>
                        </div>
                      </div>
                      <div className="flex items-center justify-between py-2">
                        <span className="text-[#4A4740] dark:text-[#C5C0B6]">
                          {t('settings.about.shortcutResetWidth')}
                        </span>
                        <span className="text-[11px] text-[#6E6A61] dark:text-[#A39E93]">
                          {t('settings.about.shortcutResetWidthHint')}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>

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
          closeSettings();
        }}
      />

      <ConfirmDialog
        open={confirmResyncOpen}
        onOpenChange={setConfirmResyncOpen}
        title={t('settings.sync.resyncConfirmTitle')}
        description={t('settings.sync.resyncConfirmDesc')}
        confirmLabel={t('settings.sync.resyncConfirmAction')}
        destructive
        onConfirm={async () => {
          await resyncFromHub();
        }}
      />
    </Dialog.Root>
  );
}
