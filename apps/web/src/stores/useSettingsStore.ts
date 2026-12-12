import { create } from 'zustand';

export type Locale = 'en' | 'zh';
export type ThemeMode = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';
export type SettingsTab = 'general' | 'types' | 'sync' | 'data' | 'about';

export const SETTINGS_STORAGE_KEY = 'cortix:settings';

interface PersistedSettings {
  spaceName: string;
  spaceSubtitle: string;
  showQueryStats: boolean;
  locale: Locale;
  theme: ThemeMode;
}

const DEFAULT_SETTINGS: PersistedSettings = {
  spaceName: 'Cortix',
  spaceSubtitle: 'Personal Object Space',
  showQueryStats: true,
  locale: 'en',
  theme: 'system',
};

function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'light';
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function resolveThemeMode(mode: ThemeMode): ResolvedTheme {
  return mode === 'system' ? getSystemTheme() : mode;
}

function applyDocumentLang(locale: Locale): void {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en';
  }
}

let themeSwitchRaf1: number | null = null;
let themeSwitchRaf2: number | null = null;

function applyDocumentTheme(mode: ThemeMode, suppressTransitions = false): ResolvedTheme {
  const resolved = resolveThemeMode(mode);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    const isDark = resolved === 'dark';
    const changed = root.classList.contains('dark') !== isDark;

    if (suppressTransitions && changed && typeof window !== 'undefined') {
      if (themeSwitchRaf1 !== null) cancelAnimationFrame(themeSwitchRaf1);
      if (themeSwitchRaf2 !== null) cancelAnimationFrame(themeSwitchRaf2);

      root.classList.add('theme-switching');
      root.classList.toggle('dark', isDark);
      root.style.colorScheme = resolved;
      // Force synchronous style recalculation while transitions are disabled
      void window.getComputedStyle(root).opacity;

      themeSwitchRaf1 = requestAnimationFrame(() => {
        themeSwitchRaf1 = null;
        themeSwitchRaf2 = requestAnimationFrame(() => {
          themeSwitchRaf2 = null;
          root.classList.remove('theme-switching');
        });
      });
    } else {
      root.classList.toggle('dark', isDark);
      root.style.colorScheme = resolved;
    }
  }
  return resolved;
}

function parseThemeMode(raw: unknown): ThemeMode {
  if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  return DEFAULT_SETTINGS.theme;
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
      theme: parseThemeMode(parsed.theme),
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
  resolvedTheme: ResolvedTheme;
  settingsOpen: boolean;
  activeTab: SettingsTab;

  openSettings: (tab?: SettingsTab) => void;
  closeSettings: () => void;
  setActiveTab: (tab: SettingsTab) => void;
  setSpaceName: (spaceName: string) => void;
  setSpaceSubtitle: (spaceSubtitle: string) => void;
  setShowQueryStats: (showQueryStats: boolean) => void;
  setLocale: (locale: Locale) => void;
  setTheme: (theme: ThemeMode) => void;
  toggleDarkMode: () => void;
  resetSettings: () => void;
}

const initial = readStoredSettings();
applyDocumentLang(initial.locale);
const initialResolvedTheme = applyDocumentTheme(initial.theme);

export const useSettingsStore = create<SettingsState>((set, get) => ({
  ...initial,
  resolvedTheme: initialResolvedTheme,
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
      theme: get().theme,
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
      theme: get().theme,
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
      theme: get().theme,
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
      theme: get().theme,
    };
    persistSettings(next);
    applyDocumentLang(locale);
    set({ locale });
  },

  setTheme(theme) {
    const next: PersistedSettings = {
      spaceName: get().spaceName,
      spaceSubtitle: get().spaceSubtitle,
      showQueryStats: get().showQueryStats,
      locale: get().locale,
      theme,
    };
    persistSettings(next);
    const resolvedTheme = applyDocumentTheme(theme, true);
    set({ theme, resolvedTheme });
  },

  toggleDarkMode() {
    const currentResolved = get().resolvedTheme;
    const nextTheme: ThemeMode = currentResolved === 'dark' ? 'light' : 'dark';
    get().setTheme(nextTheme);
  },

  resetSettings() {
    persistSettings(DEFAULT_SETTINGS);
    applyDocumentLang(DEFAULT_SETTINGS.locale);
    const resolvedTheme = applyDocumentTheme(DEFAULT_SETTINGS.theme, true);
    set({ ...DEFAULT_SETTINGS, resolvedTheme });
  },
}));

// Sync automatically when OS color scheme changes while in 'system' mode
if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const onChange = () => {
    const state = useSettingsStore.getState();
    if (state.theme === 'system') {
      const resolvedTheme = applyDocumentTheme('system', true);
      useSettingsStore.setState({ resolvedTheme });
    }
  };
  if (typeof media.addEventListener === 'function') {
    media.addEventListener('change', onChange);
  }
}
