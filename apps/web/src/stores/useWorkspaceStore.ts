import { create } from 'zustand';
import {
  formatLocalDateKey,
  isValidDateKey,
  type ObjectId,
  type ObjectTypeId,
} from '@cortix/core';

export type ActiveRoute =
  | { kind: 'daily'; dateKey: string }
  | { kind: 'collection'; typeId: ObjectTypeId }
  | { kind: 'object'; objectId: ObjectId };

function parseLocationRoute(): ActiveRoute | null {
  if (typeof window === 'undefined') return null;
  const path = window.location.pathname;
  if (path === '/daily' || path === '/daily/') {
    return { kind: 'daily', dateKey: formatLocalDateKey() };
  }
  const dailyMatch = path.match(/^\/daily\/([^/]+)$/);
  if (dailyMatch) {
    const raw = decodeURIComponent(dailyMatch[1]);
    return {
      kind: 'daily',
      dateKey: isValidDateKey(raw) ? raw : formatLocalDateKey(),
    };
  }
  const typeMatch = path.match(/^\/type\/([^/]+)$/);
  if (typeMatch) {
    return { kind: 'collection', typeId: decodeURIComponent(typeMatch[1]) };
  }
  const objMatch = path.match(/^\/object\/([^/]+)$/);
  if (objMatch) {
    return { kind: 'object', objectId: decodeURIComponent(objMatch[1]) };
  }
  return null;
}

function pushUrl(path: string): void {
  if (typeof window === 'undefined') return;
  if (window.location.pathname !== path) {
    window.history.pushState(null, '', path);
  }
}

interface WorkspaceState {
  route: ActiveRoute;
  activeViewIdByType: Record<ObjectTypeId, string>;
  peekStack: ObjectId[];
  schemaModalState: { open: boolean; typeId?: ObjectTypeId };
  dataVersion: number;
  lastQueryStats: { durationMs: number; count: number };

  syncFromUrl: (fallbackTypeId: ObjectTypeId) => void;
  navigateToDaily: (dateKey?: string) => void;
  navigateToType: (typeId: ObjectTypeId) => void;
  navigateToObjectFullPage: (objectId: ObjectId) => void;
  setActiveViewId: (typeId: ObjectTypeId, viewId: string) => void;

  openPeek: (objectId: ObjectId) => void;
  pushPeek: (objectId: ObjectId) => void;
  popPeek: () => void;
  closePeek: () => void;
  expandPeekToFullPage: () => void;

  openSchemaModal: (typeId?: ObjectTypeId) => void;
  closeSchemaModal: () => void;

  bumpDataVersion: () => void;
  setLastQueryStats: (durationMs: number, count: number) => void;
}

const initialRoute = parseLocationRoute() ?? {
  kind: 'collection',
  typeId: 'type_book',
};

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  route: initialRoute,
  activeViewIdByType: {},
  peekStack: [],
  schemaModalState: { open: false },
  dataVersion: 0,
  lastQueryStats: { durationMs: 0, count: 0 },

  syncFromUrl(fallbackTypeId) {
    const parsed = parseLocationRoute();
    const current = get().route;
    if (parsed) {
      const same =
        parsed.kind === current.kind &&
        (parsed.kind === 'daily' && current.kind === 'daily'
          ? parsed.dateKey === current.dateKey
          : parsed.kind === 'collection' && current.kind === 'collection'
            ? parsed.typeId === current.typeId
            : parsed.kind === 'object' && current.kind === 'object'
              ? parsed.objectId === current.objectId
              : false);
      if (!same) {
        set({ route: parsed });
      }
    } else {
      if (current.kind !== 'collection' || current.typeId !== fallbackTypeId) {
        set({ route: { kind: 'collection', typeId: fallbackTypeId } });
      }
      pushUrl(`/type/${encodeURIComponent(fallbackTypeId)}`);
    }
  },

  navigateToDaily(dateKey) {
    const resolved =
      dateKey && isValidDateKey(dateKey) ? dateKey : formatLocalDateKey();
    pushUrl(`/daily/${encodeURIComponent(resolved)}`);
    set({
      route: { kind: 'daily', dateKey: resolved },
      peekStack: [],
    });
  },

  navigateToType(typeId) {
    pushUrl(`/type/${encodeURIComponent(typeId)}`);
    set({
      route: { kind: 'collection', typeId },
      peekStack: [],
    });
  },

  navigateToObjectFullPage(objectId) {
    pushUrl(`/object/${encodeURIComponent(objectId)}`);
    set({
      route: { kind: 'object', objectId },
      peekStack: [],
    });
  },

  setActiveViewId(typeId, viewId) {
    set((state) => ({
      activeViewIdByType: {
        ...state.activeViewIdByType,
        [typeId]: viewId,
      },
    }));
  },

  openPeek(objectId) {
    set({ peekStack: [objectId] });
  },

  pushPeek(objectId) {
    set((state) => {
      const top = state.peekStack[state.peekStack.length - 1];
      if (top === objectId) return state;
      return { peekStack: [...state.peekStack, objectId] };
    });
  },

  popPeek() {
    set((state) => ({
      peekStack: state.peekStack.slice(0, -1),
    }));
  },

  closePeek() {
    set({ peekStack: [] });
  },

  expandPeekToFullPage() {
    const stack = get().peekStack;
    const top = stack[stack.length - 1];
    if (!top) return;
    get().navigateToObjectFullPage(top);
  },

  openSchemaModal(typeId) {
    set({ schemaModalState: { open: true, typeId } });
  },

  closeSchemaModal() {
    set({ schemaModalState: { open: false } });
  },

  bumpDataVersion() {
    set((state) => ({ dataVersion: state.dataVersion + 1 }));
  },

  setLastQueryStats(durationMs, count) {
    set({ lastQueryStats: { durationMs, count } });
  },
}));
