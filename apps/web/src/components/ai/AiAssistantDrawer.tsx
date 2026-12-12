import {
  ArrowUp,
  Check,
  Copy,
  FilePlus2,
  Loader2,
  Paperclip,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import {
  DAILY_NOTE_TYPE_ID,
  dailyNoteIdForDate,
  formatDateValue,
  formatNumberValue,
  normalizeUrl,
  type ObjectTypeSchema,
  type PropertyConfigMap,
  type PropertySchema,
  type SpaceObject,
} from '@cortix/core';
import { dailyNoteRepo, objectRepo } from '@cortix/db';
import { cn } from '@/lib/cn';
import { useI18n } from '@/lib/i18n';
import type { PiChatContext } from '@/lib/piAi';
import { useAiStore, type AiChatMessage } from '@/stores/useAiStore';
import { useSchemaStore } from '@/stores/useSchemaStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';

function formatPropertyForContext(
  prop: PropertySchema,
  raw: unknown,
  summariesById: Record<string, { title: string }>,
): string | null {
  if (raw === null || raw === undefined || raw === '') return null;
  switch (prop.type) {
    case 'text':
    case 'url':
    case 'image':
    case 'pdf':
      return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
    case 'number':
      return typeof raw === 'number'
        ? formatNumberValue(raw, prop.config as PropertyConfigMap['number'])
        : null;
    case 'date':
      return typeof raw === 'string'
        ? formatDateValue(raw, Boolean((prop.config as PropertyConfigMap['date'])?.includeTime))
        : null;
    case 'checkbox':
      return raw === true ? 'Yes' : 'No';
    case 'select': {
      if (typeof raw !== 'string') return null;
      const opts = (prop.config as PropertyConfigMap['select'])?.options ?? [];
      return opts.find((o) => o.id === raw)?.label ?? raw;
    }
    case 'multi_select': {
      if (!Array.isArray(raw) || raw.length === 0) return null;
      const opts = (prop.config as PropertyConfigMap['multi_select'])?.options ?? [];
      const labels = raw
        .filter((v): v is string => typeof v === 'string')
        .map((id) => opts.find((o) => o.id === id)?.label ?? id);
      return labels.length > 0 ? labels.join(', ') : null;
    }
    case 'relation': {
      if (!Array.isArray(raw) || raw.length === 0) return null;
      const titles = raw
        .filter((v): v is string => typeof v === 'string')
        .map((id) => summariesById[id]?.title || id);
      return titles.length > 0 ? titles.join(', ') : null;
    }
  }
}

/**
 * Lightweight, XSS-safe Markdown renderer for AI chat responses.
 */
function renderInlineMarkdown(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const tokenRe =
    /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*|\[([^\]\n]+)\]\(([^)\s]+)\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={key++}
          className="rounded border border-[#E7E5E0] bg-[#FAF9F7] px-1 py-0.5 font-mono text-[11.5px] text-[#1C1B18] dark:border-[#35332D] dark:bg-[#161513] dark:text-[#F2F0EB]"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={key++} className="font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={key++} className="italic">
          {token.slice(1, -1)}
        </em>,
      );
    } else if (match[2] !== undefined && match[3] !== undefined) {
      const safeHref = normalizeUrl(match[3]);
      if (safeHref) {
        nodes.push(
          <a
            key={key++}
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sky-700 underline underline-offset-2 hover:text-sky-900 dark:text-sky-400 dark:hover:text-sky-300"
          >
            {match[2]}
          </a>,
        );
      } else {
        nodes.push(token);
      }
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function SimpleMarkdownBody({ content }: { content: string }) {
  const blocks = useMemo(() => {
    const parts = content.split(/(```[\s\S]*?```)/g);
    return parts.filter((p) => p.length > 0);
  }, [content]);

  return (
    <div className="space-y-2 text-[13px] leading-relaxed text-[#1C1B18] dark:text-[#E6E2D9]">
      {blocks.map((part, idx) => {
        if (part.startsWith('```') && part.endsWith('```')) {
          const inner = part.slice(3, -3).replace(/^[a-zA-Z0-9_-]*\n/, '');
          return (
            <pre
              key={idx}
              className="overflow-x-auto rounded-lg border border-[#E7E5E0] bg-[#FAF9F7] p-2.5 font-mono text-[11.5px] leading-relaxed text-[#1C1B18] dark:border-[#312F2A] dark:bg-[#161513] dark:text-[#E6E2D9]"
            >
              <code>{inner}</code>
            </pre>
          );
        }

        const lines = part.split('\n');
        const elements: ReactNode[] = [];
        let listItems: string[] = [];
        let listOrdered = false;

        const flushList = (keyPrefix: string) => {
          if (listItems.length === 0) return;
          const Tag = listOrdered ? 'ol' : 'ul';
          elements.push(
            <Tag
              key={`${keyPrefix}-list`}
              className={cn(
                'space-y-1 pl-4',
                listOrdered ? 'list-decimal' : 'list-disc',
              )}
            >
              {listItems.map((item, liIdx) => (
                <li key={liIdx}>{renderInlineMarkdown(item)}</li>
              ))}
            </Tag>,
          );
          listItems = [];
        };

        lines.forEach((rawLine, lineIdx) => {
          const line = rawLine.trimEnd();
          const trimmed = line.trim();

          if (!trimmed) {
            flushList(`${idx}-${lineIdx}`);
            return;
          }

          const ulMatch = /^[-*+]\s+(.*)$/.exec(trimmed);
          const olMatch = /^\d+[.)]\s+(.*)$/.exec(trimmed);
          if (ulMatch) {
            if (listItems.length > 0 && listOrdered) flushList(`${idx}-${lineIdx}-sw`);
            listOrdered = false;
            listItems.push(ulMatch[1]!);
            return;
          }
          if (olMatch) {
            if (listItems.length > 0 && !listOrdered) flushList(`${idx}-${lineIdx}-sw`);
            listOrdered = true;
            listItems.push(olMatch[1]!);
            return;
          }

          flushList(`${idx}-${lineIdx}`);

          const hMatch = /^(#{1,3})\s+(.*)$/.exec(trimmed);
          if (hMatch) {
            const level = hMatch[1]!.length;
            elements.push(
              <div
                key={`${idx}-${lineIdx}`}
                className={cn(
                  'font-semibold text-[#1C1B18] dark:text-[#F2F0EB]',
                  level === 1 && 'text-sm',
                  level === 2 && 'text-[13.5px]',
                  level === 3 && 'text-[13px]',
                )}
              >
                {renderInlineMarkdown(hMatch[2]!)}
              </div>,
            );
            return;
          }

          elements.push(
            <p key={`${idx}-${lineIdx}`} className="whitespace-pre-wrap break-words">
              {renderInlineMarkdown(trimmed)}
            </p>,
          );
        });

        flushList(`${idx}-end`);
        return <Fragment key={idx}>{elements}</Fragment>;
      })}
    </div>
  );
}

export function AiAssistantDrawer() {
  const { locale, t } = useI18n();

  const isOpen = useAiStore((s) => s.isOpen);
  const status = useAiStore((s) => s.status);
  const statusLoading = useAiStore((s) => s.statusLoading);
  const messages = useAiStore((s) => s.messages);
  const isStreaming = useAiStore((s) => s.isStreaming);
  const includeContext = useAiStore((s) => s.includeContext);
  const closeDrawer = useAiStore((s) => s.closeDrawer);
  const setIncludeContext = useAiStore((s) => s.setIncludeContext);
  const refreshStatus = useAiStore((s) => s.refreshStatus);
  const sendMessage = useAiStore((s) => s.sendMessage);
  const stopStreaming = useAiStore((s) => s.stopStreaming);
  const resetConversation = useAiStore((s) => s.resetConversation);

  const route = useWorkspaceStore((s) => s.route);
  const peekStack = useWorkspaceStore((s) => s.peekStack);
  const dataVersion = useWorkspaceStore((s) => s.dataVersion);
  const bumpDataVersion = useWorkspaceStore((s) => s.bumpDataVersion);

  const typesById = useSchemaStore((s) => s.typesById);
  const summariesById = useSchemaStore((s) => s.summariesById);
  const countsByTypeId = useSchemaStore((s) => s.countsByTypeId);

  const [input, setInput] = useState('');
  const [activeObject, setActiveObject] = useState<SpaceObject | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [insertedId, setInsertedId] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const activeDailyDateKey =
    peekStack.length === 0 && route.kind === 'daily' ? route.dateKey : null;

  const activeObjectId =
    peekStack.length > 0
      ? peekStack[peekStack.length - 1] ?? null
      : route.kind === 'object'
        ? route.objectId
        : route.kind === 'daily'
          ? dailyNoteIdForDate(route.dateKey)
          : null;

  useEffect(() => {
    if (!isOpen || !activeObjectId) {
      setActiveObject(null);
      return;
    }
    let active = true;
    void objectRepo.getObjectById(activeObjectId).then((loaded) => {
      if (active) setActiveObject(loaded);
    });
    return () => {
      active = false;
    };
  }, [isOpen, activeObjectId, dataVersion]);

  useEffect(() => {
    if (isOpen) {
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [isOpen]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, isOpen]);

  const activeObjectSchema: ObjectTypeSchema | undefined = activeObject
    ? typesById[activeObject.typeId]
    : undefined;

  const activeCollectionSchema: ObjectTypeSchema | undefined =
    !activeObject && route.kind === 'collection' ? typesById[route.typeId] : undefined;

  const chatContext = useMemo<PiChatContext | null>(() => {
    if (activeObject && activeObjectSchema) {
      const properties: Array<{ name: string; value: string }> = [];
      for (const prop of activeObjectSchema.properties) {
        const formatted = formatPropertyForContext(
          prop,
          activeObject.properties[prop.id],
          summariesById,
        );
        if (formatted) {
          properties.push({ name: prop.name, value: formatted });
        }
      }
      return {
        kind: 'object',
        objectId: activeObject.id,
        objectTitle: activeObject.title || t('common.untitled'),
        typeName: activeObjectSchema.name,
        properties,
        bodyMarkdown: activeObject.plainBody,
      };
    }

    if (activeDailyDateKey) {
      return {
        kind: 'object',
        objectId: dailyNoteIdForDate(activeDailyDateKey),
        objectTitle: activeDailyDateKey,
        typeName: typesById[DAILY_NOTE_TYPE_ID]?.name ?? 'Daily Note',
        properties: [],
        bodyMarkdown: '',
      };
    }

    if (activeCollectionSchema) {
      return {
        kind: 'collection',
        collectionName: activeCollectionSchema.pluralName,
        collectionDescription: activeCollectionSchema.description,
        objectCount: countsByTypeId[activeCollectionSchema.id] ?? 0,
        propertyNames: activeCollectionSchema.properties.map((p) => p.name),
      };
    }

    return null;
  }, [
    activeObject,
    activeObjectSchema,
    activeDailyDateKey,
    activeCollectionSchema,
    typesById,
    summariesById,
    countsByTypeId,
    t,
  ]);

  const quickPrompts = useMemo(() => {
    if (chatContext?.kind === 'object') {
      return [
        t('ai.quick.summarize'),
        t('ai.quick.polish'),
        t('ai.quick.actionItems'),
        t('ai.quick.questions'),
      ];
    }
    return [
      t('ai.quick.organize'),
      t('ai.quick.template'),
      t('ai.quick.brainstorm'),
    ];
  }, [chatContext?.kind, t]);

  if (!isOpen || typeof document === 'undefined') return null;

  const handleSubmit = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || isStreaming) return;
    if (!overrideText) setInput('');
    await sendMessage(text, chatContext, locale);
  };

  const handleCopy = async (msg: AiChatMessage) => {
    if (!msg.content) return;
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId((prev) => (prev === msg.id ? null : prev)), 1500);
    } catch {
      // Ignore clipboard write errors
    }
  };

  const canAppendToNote = Boolean(
    (activeObject && activeObjectSchema) ||
      (activeDailyDateKey && typesById[DAILY_NOTE_TYPE_ID]),
  );

  const handleAppendToNote = async (msg: AiChatMessage) => {
    if (!msg.content.trim()) return;

    let target = activeObject;
    let targetSchema = activeObjectSchema;

    if (!target && activeDailyDateKey) {
      const dailySchema = typesById[DAILY_NOTE_TYPE_ID];
      if (!dailySchema) return;
      const { object: created } = await dailyNoteRepo.getOrCreateDailyNote(
        activeDailyDateKey,
        dailySchema,
        { plainBody: msg.content.trim() },
      );
      setActiveObject(created);
      useSchemaStore.getState().upsertSummary({
        id: created.id,
        typeId: created.typeId,
        title: created.title,
        icon: created.icon,
      });
      await useSchemaStore.getState().refreshCounts();
      bumpDataVersion();
      setInsertedId(msg.id);
      setTimeout(() => setInsertedId((prev) => (prev === msg.id ? null : prev)), 1800);
      return;
    }

    if (!target || !targetSchema) return;
    const latest = await objectRepo.getObjectById(target.id);
    if (!latest) return;
    const nextBody = latest.plainBody.trim()
      ? `${latest.plainBody.trimEnd()}\n\n${msg.content.trim()}`
      : msg.content.trim();
    const saved = await objectRepo.updateObject(
      { ...latest, plainBody: nextBody },
      targetSchema,
    );
    setActiveObject(saved);
    bumpDataVersion();
    setInsertedId(msg.id);
    setTimeout(() => setInsertedId((prev) => (prev === msg.id ? null : prev)), 1800);
  };

  const isAvailable = status?.available === true;
  const modelLabel = status?.defaultModel
    ? `${status.defaultModel.provider}/${status.defaultModel.id}`
    : null;

  return createPortal(
    <aside
      aria-label={t('ai.title')}
      className="pointer-events-auto fixed inset-y-0 right-0 z-[55] flex w-[410px] max-w-full flex-col border-l border-[#E7E5E0] bg-white shadow-2xl dark:border-[#312F2A] dark:bg-[#1C1B18]"
    >
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#EFECE6] px-4 py-3 dark:border-[#2A2824]">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#1C1B18] text-amber-400 shadow-xs dark:bg-[#2B2924] dark:ring-1 dark:ring-[#3D3A33]">
            <Sparkles size={15} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="truncate text-sm font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
                {t('ai.title')}
              </h2>
              <span
                className={cn(
                  'h-2 w-2 shrink-0 rounded-full',
                  statusLoading
                    ? 'bg-amber-400'
                    : isAvailable
                      ? 'bg-emerald-500'
                      : 'bg-red-500',
                )}
                title={isAvailable ? t('ai.connected') : t('ai.disconnected')}
              />
            </div>
            <div
              className="truncate font-mono text-[11px] text-[#6E6A61] dark:text-[#A39E93]"
              title={modelLabel ?? status?.error ?? ''}
            >
              {statusLoading && !status
                ? t('ai.checking')
                : modelLabel
                  ? `${modelLabel}${status?.thinkingLevel && status.thinkingLevel !== 'off' ? ` · ${status.thinkingLevel}` : ''}`
                  : t('ai.unavailableShort')}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => void refreshStatus()}
            disabled={statusLoading}
            title={t('ai.syncModelTooltip')}
            className="rounded-lg p-1.5 text-[#6E6A61] transition hover:bg-[#F2EFE9] hover:text-[#1C1B18] disabled:opacity-40 dark:text-[#A39E93] dark:hover:bg-[#2C2A25] dark:hover:text-[#F2F0EB]"
          >
            <RefreshCw size={14} className={cn(statusLoading && 'animate-spin')} />
          </button>
          <button
            type="button"
            onClick={() => void resetConversation()}
            disabled={messages.length === 0 && !isStreaming}
            title={t('ai.newChat')}
            className="rounded-lg p-1.5 text-[#6E6A61] transition hover:bg-[#F2EFE9] hover:text-[#1C1B18] disabled:opacity-35 dark:text-[#A39E93] dark:hover:bg-[#2C2A25] dark:hover:text-[#F2F0EB]"
          >
            <RotateCcw size={14} />
          </button>
          <button
            type="button"
            onClick={closeDrawer}
            aria-label={t('common.close')}
            className="rounded-lg p-1.5 text-[#6E6A61] transition hover:bg-[#F2EFE9] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:bg-[#2C2A25] dark:hover:text-[#F2F0EB]"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Offline / Missing Pi SDK Notice */}
      {status && !status.available && (
        <div className="mx-3 mt-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
          <div className="font-semibold">{t('ai.unavailableTitle')}</div>
          <p className="mt-1 text-[11px] leading-relaxed opacity-90">
            {t('ai.unavailableDesc')}
          </p>
          {status.error && (
            <p className="mt-1 font-mono text-[10px] opacity-75">{status.error}</p>
          )}
        </div>
      )}

      {/* Messages Area */}
      <div ref={scrollRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col justify-center space-y-5 py-6">
            <div className="space-y-1.5 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl border border-[#E7E5E0] bg-[#FAF9F7] text-amber-600 dark:border-[#312F2A] dark:bg-[#23221E] dark:text-amber-400">
                <Sparkles size={20} />
              </div>
              <h3 className="text-sm font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
                {t('ai.emptyTitle')}
              </h3>
              <p className="mx-auto max-w-[300px] text-xs leading-relaxed text-[#6E6A61] dark:text-[#A39E93]">
                {t('ai.emptyDesc')}
              </p>
              {status?.available && status.agentDir && (
                <div className="pt-1 text-[11px] text-[#8C877C] dark:text-[#7D786E]">
                  {t('ai.syncedFrom', { dir: status.agentDir })}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              {quickPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={!isAvailable || isStreaming}
                  onClick={() => void handleSubmit(prompt)}
                  className="flex w-full items-center justify-between rounded-xl border border-[#E7E5E0] bg-[#FAF9F7] px-3 py-2 text-left text-xs text-[#1C1B18] transition hover:border-[#C9C3B8] hover:bg-[#F2EFE9] disabled:opacity-45 dark:border-[#312F2A] dark:bg-[#23221E] dark:text-[#F2F0EB] dark:hover:border-[#46433C] dark:hover:bg-[#2C2A25]"
                >
                  <span className="truncate">{prompt}</span>
                  <ArrowUp size={12} className="shrink-0 rotate-45 text-[#8C877C]" />
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={cn(
                'flex flex-col',
                msg.role === 'user' ? 'items-end' : 'items-start',
              )}
            >
              {msg.role === 'user' ? (
                <div className="max-w-[88%] rounded-2xl rounded-br-md bg-[#1C1B18] px-3.5 py-2 text-[13px] leading-relaxed text-white dark:bg-[#F2F0EB] dark:text-[#1C1B18]">
                  {msg.contextTitle && (
                    <div className="mb-1 inline-flex max-w-full items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-medium opacity-90 dark:bg-black/10">
                      <Paperclip size={10} className="shrink-0" />
                      <span className="truncate">{msg.contextTitle}</span>
                    </div>
                  )}
                  <div className="whitespace-pre-wrap break-words">{msg.content}</div>
                </div>
              ) : (
                <div className="w-full rounded-2xl rounded-bl-md border border-[#EFECE6] bg-[#FAF9F7]/80 px-3.5 py-2.5 dark:border-[#2E2C27] dark:bg-[#23221E]">
                  {msg.error ? (
                    <div className="text-xs text-red-600 dark:text-red-400">
                      {msg.error}
                    </div>
                  ) : msg.content ? (
                    <SimpleMarkdownBody content={msg.content} />
                  ) : (
                    <div className="flex items-center gap-1.5 text-xs text-[#8C877C] dark:text-[#9E998E]">
                      <Loader2 size={12} className="animate-spin" />
                      <span>
                        {msg.thinking ? t('ai.thinking') : t('ai.generating')}
                      </span>
                    </div>
                  )}

                  {/* Streaming pulse or action bar */}
                  {!msg.streaming && msg.content && !msg.error && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#EFECE6] pt-1.5 dark:border-[#312F2A]">
                      <span className="truncate font-mono text-[10px] text-[#9E998E] dark:text-[#7D786E]">
                        {msg.modelLabel ?? ''}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleCopy(msg)}
                          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-[#6E6A61] transition hover:bg-[#EFECE6] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:bg-[#32302A] dark:hover:text-[#F2F0EB]"
                        >
                          {copiedId === msg.id ? (
                            <Check size={11} className="text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Copy size={11} />
                          )}
                          <span>
                            {copiedId === msg.id ? t('ai.copied') : t('ai.copy')}
                          </span>
                        </button>
                        {canAppendToNote && (
                          <button
                            type="button"
                            onClick={() => void handleAppendToNote(msg)}
                            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-amber-700 transition hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/40"
                          >
                            {insertedId === msg.id ? (
                              <Check size={11} className="text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <FilePlus2 size={11} />
                            )}
                            <span>
                              {insertedId === msg.id
                                ? t('ai.inserted')
                                : t('ai.insertToNote')}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Composer */}
      <div className="shrink-0 border-t border-[#EFECE6] bg-[#FAF9F7]/60 p-3 dark:border-[#2A2824] dark:bg-[#161513]">
        {/* Context Attachment Toggle */}
        {chatContext && (
          <div className="mb-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setIncludeContext(!includeContext)}
              className={cn(
                'inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition',
                includeContext
                  ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
                  : 'border-[#E7E5E0] bg-white text-[#8C877C] hover:text-[#1C1B18] dark:border-[#312F2A] dark:bg-[#23221E] dark:text-[#7D786E] dark:hover:text-[#F2F0EB]',
              )}
              title={t('ai.contextToggleTitle')}
            >
              <Paperclip size={11} className="shrink-0" />
              <span className="truncate">
                {chatContext.kind === 'object'
                  ? t('ai.contextObject', {
                      title: chatContext.objectTitle ?? t('common.untitled'),
                    })
                  : t('ai.contextCollection', {
                      name: chatContext.collectionName ?? '',
                    })}
              </span>
            </button>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSubmit();
          }}
          className="flex items-end gap-2 rounded-xl border border-[#E7E5E0] bg-white p-2 focus-within:border-[#1C1B18] dark:border-[#35332D] dark:bg-[#1C1B18] dark:focus-within:border-[#F2F0EB]"
        >
          <textarea
            ref={inputRef}
            rows={2}
            value={input}
            disabled={!isAvailable}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void handleSubmit();
              }
            }}
            placeholder={
              isAvailable ? t('ai.inputPlaceholder') : t('ai.unavailableShort')
            }
            className="max-h-32 min-h-[40px] flex-1 resize-none bg-transparent px-1 py-0.5 text-xs leading-relaxed text-[#1C1B18] placeholder:text-[#9E998E] focus:outline-none disabled:opacity-50 dark:text-[#F2F0EB] dark:placeholder:text-[#6B675E]"
          />

          {isStreaming ? (
            <button
              type="button"
              onClick={() => void stopStreaming()}
              title={t('ai.stop')}
              aria-label={t('ai.stop')}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-600 text-white transition hover:bg-red-700"
            >
              <Square size={12} className="fill-current" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!isAvailable || !input.trim()}
              title={t('ai.send')}
              aria-label={t('ai.send')}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#1C1B18] text-white transition hover:bg-[#33312C] disabled:opacity-35 dark:bg-[#F2F0EB] dark:text-[#1C1B18] dark:hover:bg-[#E0DDD6]"
            >
              <ArrowUp size={15} />
            </button>
          )}
        </form>
      </div>
    </aside>,
    document.body,
  );
}
