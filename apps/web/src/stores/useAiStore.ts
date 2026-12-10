import { create } from 'zustand';
import { generateId } from '@cortix/core';
import {
  abortPiAiChat,
  fetchPiAiStatus,
  resetPiAiSession,
  streamPiAiChat,
  type PiAiModelInfo,
  type PiAiStatus,
  type PiChatContext,
} from '@/lib/piAi';
import type { Locale } from './useSettingsStore';

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  thinking?: boolean;
  streaming?: boolean;
  error?: string;
  modelLabel?: string;
  contextTitle?: string;
  createdAt: number;
}

interface AiState {
  isOpen: boolean;
  status: PiAiStatus | null;
  statusLoading: boolean;
  sessionId: string;
  messages: AiChatMessage[];
  isStreaming: boolean;
  includeContext: boolean;

  openDrawer: () => void;
  closeDrawer: () => void;
  toggleDrawer: () => void;
  setIncludeContext: (include: boolean) => void;
  refreshStatus: () => Promise<PiAiStatus>;
  sendMessage: (
    text: string,
    context: PiChatContext | null,
    locale: Locale,
  ) => Promise<void>;
  stopStreaming: () => Promise<void>;
  resetConversation: () => Promise<void>;
}

let activeAbortController: AbortController | null = null;

function formatModelLabel(model: PiAiModelInfo | null | undefined): string | undefined {
  if (!model) return undefined;
  return `${model.provider}/${model.id}`;
}

export const useAiStore = create<AiState>((set, get) => ({
  isOpen: false,
  status: null,
  statusLoading: false,
  sessionId: generateId('ai'),
  messages: [],
  isStreaming: false,
  includeContext: true,

  openDrawer() {
    set({ isOpen: true });
    void get().refreshStatus();
  },

  closeDrawer() {
    set({ isOpen: false });
  },

  toggleDrawer() {
    const next = !get().isOpen;
    set({ isOpen: next });
    if (next) {
      void get().refreshStatus();
    }
  },

  setIncludeContext(includeContext) {
    set({ includeContext });
  },

  async refreshStatus() {
    set({ statusLoading: true });
    try {
      const status = await fetchPiAiStatus();
      set({ status, statusLoading: false });
      return status;
    } catch {
      const fallback: PiAiStatus = {
        available: false,
        sdkVersion: null,
        agentDir: null,
        defaultModel: null,
        thinkingLevel: null,
      };
      set({ status: fallback, statusLoading: false });
      return fallback;
    }
  },

  async sendMessage(rawText, context, locale) {
    const text = rawText.trim();
    if (!text || get().isStreaming) return;

    const { sessionId, includeContext, status } = get();
    const attachedContext = includeContext ? context : null;
    const contextTitle =
      attachedContext?.kind === 'object'
        ? attachedContext.objectTitle
        : attachedContext?.kind === 'collection'
          ? attachedContext.collectionName
          : undefined;

    const userMsg: AiChatMessage = {
      id: generateId('msg'),
      role: 'user',
      content: text,
      contextTitle,
      createdAt: Date.now(),
    };

    const assistantId = generateId('msg');
    const assistantMsg: AiChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      thinking: false,
      streaming: true,
      modelLabel: formatModelLabel(status?.defaultModel),
      createdAt: Date.now(),
    };

    set((state) => ({
      messages: [...state.messages, userMsg, assistantMsg],
      isStreaming: true,
    }));

    const controller = new AbortController();
    activeAbortController = controller;

    const updateAssistant = (patch: (prev: AiChatMessage) => AiChatMessage) => {
      set((state) => ({
        messages: state.messages.map((m) => (m.id === assistantId ? patch(m) : m)),
      }));
    };

    try {
      await streamPiAiChat(
        {
          sessionId,
          message: text,
          locale,
          context: attachedContext,
        },
        {
          onMeta(meta) {
            const label = formatModelLabel(meta.model);
            set((state) => ({
              status: state.status
                ? {
                    ...state.status,
                    available: true,
                    defaultModel: meta.model ?? state.status.defaultModel,
                    thinkingLevel: meta.thinkingLevel ?? state.status.thinkingLevel,
                  }
                : state.status,
            }));
            if (label) {
              updateAssistant((m) => ({ ...m, modelLabel: label }));
            }
          },
          onThinking(thinkingState) {
            updateAssistant((m) => ({
              ...m,
              thinking: thinkingState === 'start',
            }));
          },
          onDelta(delta) {
            updateAssistant((m) => ({
              ...m,
              thinking: false,
              content: m.content + delta,
            }));
          },
          onDone(finalText) {
            updateAssistant((m) => ({
              ...m,
              thinking: false,
              streaming: false,
              content: finalText || m.content,
            }));
          },
          onError(errorMessage) {
            updateAssistant((m) => ({
              ...m,
              thinking: false,
              streaming: false,
              error: errorMessage,
            }));
          },
        },
        controller.signal,
      );
    } catch (err) {
      const isAbort =
        controller.signal.aborted ||
        (err instanceof DOMException && err.name === 'AbortError');
      updateAssistant((m) => ({
        ...m,
        thinking: false,
        streaming: false,
        error: isAbort
          ? undefined
          : err instanceof Error
            ? err.message
            : 'Assistant request failed',
      }));
    } finally {
      if (activeAbortController === controller) {
        activeAbortController = null;
      }
      updateAssistant((m) => ({
        ...m,
        thinking: false,
        streaming: false,
      }));
      set({ isStreaming: false });
    }
  },

  async stopStreaming() {
    const { sessionId, isStreaming } = get();
    if (!isStreaming) return;
    activeAbortController?.abort();
    activeAbortController = null;
    await abortPiAiChat(sessionId);
    set((state) => ({
      isStreaming: false,
      messages: state.messages.map((m) =>
        m.streaming ? { ...m, streaming: false, thinking: false } : m,
      ),
    }));
  },

  async resetConversation() {
    const prevSessionId = get().sessionId;
    if (get().isStreaming) {
      activeAbortController?.abort();
      activeAbortController = null;
    }
    set({
      sessionId: generateId('ai'),
      messages: [],
      isStreaming: false,
    });
    await resetPiAiSession(prevSessionId);
  },
}));
