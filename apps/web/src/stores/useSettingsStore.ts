import { create } from 'zustand';

export type Locale = 'en' | 'zh';
export type SettingsTab = 'general' | 'types' | 'data' | 'about';

export const SETTINGS_STORAGE_KEY = 'cortix:settings';

interface PersistedSettings {
  spaceName: string;
  spaceSubtitle: string;
  showQueryStats: boolean;
  locale: Locale;
}

const DEFAULT_SETTINGS: PersistedSettings = {
  spaceName: 'Cortix',
  spaceSubtitle: 'Personal Object Space',
  showQueryStats: true,
  locale: 'en',
};

function applyDocumentLang(locale: Locale): void {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en';
  }
}

function readStoredSettings(): PersistedSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<PersistedSettings>;
    return {
      spaceName:
        typeof parsed.spaceName === 'string' && parsed.spaceName.trim()
          ? parsed.spaceName
          : DEFAULT_SETTINGS.spaceName,
      spaceSubtitle:
        typeof parsed.spaceSubtitle === 'string'
          ? parsed.spaceSubtitle
          : DEFAULT_SETTINGS.spaceSubtitle,
      showQueryStats:
        typeof parsed.showQueryStats === 'boolean'
          ? parsed.showQueryStats
          : DEFAULT_SETTINGS.showQueryStats,
      locale: parsed.locale === 'zh' ? 'zh' : 'en',
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function persistSettings(settings: PersistedSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

interface SettingsState extends PersistedSettings {
  settingsOpen: boolean;
  activeTab: SettingsTab;

  openSettings: (tab?: SettingsTab) => void;
  closeSettings: () => void;
  setActiveTab: (tab: SettingsTab) => void;
  setSpaceName: (spaceName: string) => void;
  setSpaceSubtitle: (spaceSubtitle: string) => void;
  setShowQueryStats: (showQueryStats: boolean) => void;
  setLocale: (locale: Locale) => void;
  resetSettings: () => void;
}

const initial = readStoredSettings();
applyDocumentLang(initial.locale);

export const useSettingsStore = create<SettingsState>((set, get) => ({
  ...initial,
  settingsOpen: false,
  activeTab: 'general',

  openSettings(tab) {
    set((state) => ({
      settingsOpen: true,
      activeTab: tab ?? state.activeTab,
    }));
  },

  closeSettings() {
    set({ settingsOpen: false });
  },

  setActiveTab(activeTab) {
    set({ activeTab });
  },

  setSpaceName(spaceName) {
    const next: PersistedSettings = {
      spaceName,
      spaceSubtitle: get().spaceSubtitle,
      showQueryStats: get().showQueryStats,
      locale: get().locale,
    };
    persistSettings(next);
    set({ spaceName });
  },

  setSpaceSubtitle(spaceSubtitle) {
    const next: PersistedSettings = {
      spaceName: get().spaceName,
      spaceSubtitle,
      showQueryStats: get().showQueryStats,
      locale: get().locale,
    };
    persistSettings(next);
    set({ spaceSubtitle });
  },

  setShowQueryStats(showQueryStats) {
    const next: PersistedSettings = {
      spaceName: get().spaceName,
      spaceSubtitle: get().spaceSubtitle,
      showQueryStats,
      locale: get().locale,
    };
    persistSettings(next);
    set({ showQueryStats });
  },

  setLocale(locale) {
    const next: PersistedSettings = {
      spaceName: get().spaceName,
      spaceSubtitle: get().spaceSubtitle,
      showQueryStats: get().showQueryStats,
      locale,
    };
    persistSettings(next);
    applyDocumentLang(locale);
    set({ locale });
  },

  resetSettings() {
    persistSettings(DEFAULT_SETTINGS);
    applyDocumentLang(DEFAULT_SETTINGS.locale);
    set({ ...DEFAULT_SETTINGS });
  },
}));
