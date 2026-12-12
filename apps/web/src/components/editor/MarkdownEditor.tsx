import { EditorContent, useEditor } from '@tiptap/react';
import { Code2, Loader2, Sparkles } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent as ReactClipboardEvent,
  type DragEvent as ReactDragEvent,
} from 'react';
import {
  attachmentKindForFile,
  normalizeEditorMarkdown,
  type AttachmentKind,
} from '@cortix/core';
import {
  extractAttachmentFilesFromDataTransfer,
  saveAttachmentFile,
  type SavedAttachment,
} from '@/lib/attachments';
import { cn } from '@/lib/cn';
import { useI18n } from '@/lib/i18n';
import { EditorToolbar } from './EditorToolbar';
import { createMarkdownEditorExtensions } from './extensions';
import {
  SlashCommandMenu,
  detectSlashTrigger,
  filterSlashCommands,
  type SlashCommandItem,
  type SlashTriggerState,
} from './SlashCommandMenu';

type EditorMode = 'rich' | 'source';

interface ImageStatusNotice {
  kind: 'saving' | 'saved' | 'error';
  message: string;
}

interface SavedAttachmentItem {
  saved: SavedAttachment;
  kind: AttachmentKind;
  label: string;
}

interface MarkdownEditorProps {
  value: string;
  onChange: (markdown: string) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  placeholder?: string;
}

export function MarkdownEditor({
  value,
  onChange,
  onFocus,
  onBlur,
  placeholder,
}: MarkdownEditorProps) {
  const { t } = useI18n();
  const [mode, setMode] = useState<EditorMode>('rich');
  const [isFocused, setIsFocused] = useState(false);
  const [slashTrigger, setSlashTrigger] = useState<SlashTriggerState | null>(null);
  const [slashSelectedIndex, setSlashSelectedIndex] = useState(0);
  const [imageNotice, setImageNotice] = useState<ImageStatusNotice | null>(null);

  const normalizedInitial = useMemo(() => normalizeEditorMarkdown(value), [value]);
  const lastEmittedRef = useRef<string>(normalizedInitial);
  const valueRef = useRef<string>(value);
  const modeRef = useRef<EditorMode>(mode);
  const onChangeRef = useRef(onChange);
  const onFocusRef = useRef(onFocus);
  const onBlurRef = useRef(onBlur);
  const tRef = useRef(t);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  valueRef.current = value;
  modeRef.current = mode;
  onChangeRef.current = onChange;
  onFocusRef.current = onFocus;
  onBlurRef.current = onBlur;
  tRef.current = t;

  const showTransientNotice = useCallback(
    (notice: ImageStatusNotice, durationMs?: number) => {
      if (noticeTimerRef.current) {
        clearTimeout(noticeTimerRef.current);
        noticeTimerRef.current = null;
      }
      setImageNotice(notice);
      if (durationMs && durationMs > 0) {
        noticeTimerRef.current = setTimeout(() => {
          setImageNotice(null);
          noticeTimerRef.current = null;
        }, durationMs);
      }
    },
    [],
  );

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) {
        clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const formatImageError = useCallback((err: unknown): string => {
    const translate = tRef.current;
    if (err instanceof Error) {
      if (err.message === 'IMAGE_TOO_LARGE' || err.message === 'FILE_TOO_LARGE') {
        return translate('editor.image.errorTooLarge');
      }
      if (
        err.message === 'UNSUPPORTED_IMAGE_TYPE' ||
        err.message === 'UNSUPPORTED_ATTACHMENT_TYPE'
      ) {
        return translate('editor.image.errorUnsupported');
      }
      if (err.message === 'EMPTY_IMAGE' || err.message === 'EMPTY_FILE') {
        return translate('editor.image.errorEmpty');
      }
    }
    return translate('editor.image.errorSaveFailed');
  }, []);

  const openAttachmentFilePicker = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const editorRef = useRef<ReturnType<typeof useEditor>>(null);

  const handleAttachmentFiles = useCallback(
    async (files: File[], insertAtPos?: number) => {
      if (files.length === 0) return;

      showTransientNotice({
        kind: 'saving',
        message: tRef.current('editor.image.saving'),
      });

      const savedList: SavedAttachmentItem[] = [];
      try {
        for (const file of files) {
          const kind = attachmentKindForFile(file.name, file.type);
          if (!kind) continue;
          const saved = await saveAttachmentFile(file);
          savedList.push({ saved, kind, label: file.name || saved.alt });
        }
      } catch (err) {
        showTransientNotice(
          { kind: 'error', message: formatImageError(err) },
          4000,
        );
        return;
      }

      if (savedList.length === 0) return;

      if (modeRef.current === 'rich' && editorRef.current) {
        // Images become image nodes; PDFs become link-marked text so they
        // round-trip through Markdown as ordinary `[name](attachments/...pdf)`
        // links and stay clickable in rendered output.
        const nodes = savedList.map((item) =>
          item.kind === 'image'
            ? {
                type: 'image' as const,
                attrs: {
                  src: item.saved.relativePath,
                  alt: item.saved.alt,
                  title: null,
                },
              }
            : {
                type: 'text' as const,
                text: item.label,
                marks: [{ type: 'link' as const, attrs: { href: item.saved.relativePath } }],
              },
        );

        if (typeof insertAtPos === 'number') {
          editorRef.current
            .chain()
            .focus()
            .insertContentAt(insertAtPos, nodes)
            .run();
        } else {
          editorRef.current.chain().focus().insertContent(nodes).run();
        }
      } else {
        // Source mode: insert clean relative Markdown links at caret —
        // images as `![alt](...)`, PDFs as `[filename](...)`.
        const snippet = savedList
          .map((item) => {
            if (item.kind === 'image') {
              const escapedAlt = item.saved.alt.replace(/([[\]])/g, '\\$1');
              return `![${escapedAlt}](${item.saved.relativePath})`;
            }
            const escapedLabel = item.label.replace(/([[\]])/g, '\\$1');
            return `[${escapedLabel}](${item.saved.relativePath})`;
          })
          .join('\n\n');

        const el = textareaRef.current;
        const current = valueRef.current;
        const start = el ? el.selectionStart : current.length;
        const end = el ? el.selectionEnd : current.length;
        const before = current.slice(0, start);
        const after = current.slice(end);
        const prefix = before.length > 0 && !before.endsWith('\n') ? '\n' : '';
        const suffix = after.length > 0 && !after.startsWith('\n') ? '\n' : '';
        const next = `${before}${prefix}${snippet}${suffix}${after}`;

        lastEmittedRef.current = normalizeEditorMarkdown(next);
        onChangeRef.current(next);

        if (el) {
          const nextCaret = before.length + prefix.length + snippet.length;
          requestAnimationFrame(() => {
            el.focus();
            el.setSelectionRange(nextCaret, nextCaret);
          });
        }
      }

      const last = savedList[savedList.length - 1]!;
      showTransientNotice(
        {
          kind: 'saved',
          message:
            savedList.length === 1
              ? tRef.current('editor.image.savedOne', { path: last.saved.relativePath })
              : tRef.current('editor.image.savedMany', { count: savedList.length }),
        },
        3000,
      );
    },
    [formatImageError, showTransientNotice],
  );

  const handleAttachmentFilesRef = useRef(handleAttachmentFiles);
  handleAttachmentFilesRef.current = handleAttachmentFiles;

  const resolvedPlaceholder = placeholder ?? t('editor.placeholder');
  const extensions = useMemo(
    () =>
      createMarkdownEditorExtensions(resolvedPlaceholder, {
        onAttachmentFiles: (files, pos) => {
          void handleAttachmentFilesRef.current(files, pos);
        },
        onHtmlBase64Error: (err) => {
          showTransientNotice(
            { kind: 'error', message: formatImageError(err) },
            4000,
          );
        },
      }),
    [resolvedPlaceholder, formatImageError, showTransientNotice],
  );

  const slashItems = useMemo(
    () => (slashTrigger ? filterSlashCommands(slashTrigger.query, t) : []),
    [slashTrigger, t],
  );

  // Keep refs so ProseMirror's synchronous handleKeyDown always reads fresh slash menu state
  const slashStateRef = useRef<{
    trigger: SlashTriggerState | null;
    items: SlashCommandItem[];
    selectedIndex: number;
  }>({
    trigger: null,
    items: [],
    selectedIndex: 0,
  });

  useEffect(() => {
    const clamped =
      slashItems.length > 0 ? Math.min(slashSelectedIndex, slashItems.length - 1) : 0;
    if (clamped !== slashSelectedIndex) {
      setSlashSelectedIndex(clamped);
    }
    slashStateRef.current = {
      trigger: slashTrigger,
      items: slashItems,
      selectedIndex: clamped,
    };
  }, [slashTrigger, slashItems, slashSelectedIndex]);

  const editor = useEditor(
    {
      extensions,
      content: normalizedInitial,
      contentType: 'markdown',
      editorProps: {
        attributes: {
          class:
            'cortix-md min-h-[220px] px-4 py-3.5 text-sm leading-relaxed text-[#1C1B18] focus:outline-none dark:text-[#F2F0EB]',
        },
        handleKeyDown(_view, event) {
          const current = slashStateRef.current;
          if (!current.trigger) return false;

          if (event.key === 'Escape') {
            event.preventDefault();
            setSlashTrigger(null);
            return true;
          }

          if (current.items.length === 0) return false;

          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setSlashSelectedIndex((prev) => (prev + 1) % current.items.length);
            return true;
          }

          if (event.key === 'ArrowUp') {
            event.preventDefault();
            setSlashSelectedIndex(
              (prev) => (prev - 1 + current.items.length) % current.items.length,
            );
            return true;
          }

          if (event.key === 'Enter' || event.key === 'Tab') {
            event.preventDefault();
            const chosen = current.items[current.selectedIndex];
            if (chosen && editorRef.current) {
              chosen.run(editorRef.current, current.trigger.range, {
                onPickAttachment: openAttachmentFilePicker,
              });
              setSlashTrigger(null);
            }
            return true;
          }

          return false;
        },
        handleClick(_view, _pos, event) {
          // Support Cmd/Ctrl + Click to open links directly from WYSIWYG mode
          if (event.metaKey || event.ctrlKey) {
            const target = event.target as HTMLElement | null;
            const anchor = target?.closest('a');
            if (anchor?.href) {
              window.open(anchor.href, '_blank', 'noopener,noreferrer');
              return true;
            }
          }
          return false;
        },
      },
      onFocus() {
        setIsFocused(true);
        onFocusRef.current?.();
      },
      onBlur() {
        setIsFocused(false);
        onBlurRef.current?.();
      },
      onUpdate({ editor: e }) {
        const nextMd = normalizeEditorMarkdown(e.getMarkdown());
        if (nextMd !== lastEmittedRef.current) {
          lastEmittedRef.current = nextMd;
          onChangeRef.current(nextMd);
        }
        const detected = detectSlashTrigger(e);
        setSlashTrigger(detected);
        if (detected) {
          setSlashSelectedIndex(0);
        }
      },
      onSelectionUpdate({ editor: e }) {
        const detected = detectSlashTrigger(e);
        setSlashTrigger(detected);
      },
    },
    [extensions],
  );

  editorRef.current = editor;

  // Sync external value changes (e.g., source mode edit or DB reload while unfocused) into Tiptap
  useEffect(() => {
    if (!editor) return;
    const incoming = normalizeEditorMarkdown(value);
    if (incoming !== lastEmittedRef.current) {
      lastEmittedRef.current = incoming;
      editor.commands.setContent(incoming, {
        contentType: 'markdown',
        emitUpdate: false,
      });
    }
  }, [editor, value]);

  const handleSwitchMode = useCallback(
    (nextMode: EditorMode) => {
      if (nextMode === mode) return;
      if (nextMode === 'rich' && editor) {
        const incoming = normalizeEditorMarkdown(value);
        lastEmittedRef.current = incoming;
        editor.commands.setContent(incoming, {
          contentType: 'markdown',
          emitUpdate: false,
        });
      }
      setSlashTrigger(null);
      setMode(nextMode);
    },
    [editor, mode, value],
  );

  const handleExecuteSlashItem = useCallback(
    (item: SlashCommandItem) => {
      if (!editor || !slashTrigger) return;
      item.run(editor, slashTrigger.range, {
        onPickAttachment: openAttachmentFilePicker,
      });
      setSlashTrigger(null);
    },
    [editor, slashTrigger, openAttachmentFilePicker],
  );

  const handleSourcePaste = useCallback(
    (e: ReactClipboardEvent<HTMLTextAreaElement>) => {
      const files = extractAttachmentFilesFromDataTransfer(e.clipboardData);
      if (files.length === 0) return;
      e.preventDefault();
      void handleAttachmentFiles(files);
    },
    [handleAttachmentFiles],
  );

  const handleSourceDrop = useCallback(
    (e: ReactDragEvent<HTMLTextAreaElement>) => {
      const files = extractAttachmentFilesFromDataTransfer(e.dataTransfer);
      if (files.length === 0) return;
      e.preventDefault();
      void handleAttachmentFiles(files);
    },
    [handleAttachmentFiles],
  );

  return (
    <div className="space-y-2">
      {/* Hidden file input for Toolbar attachment button and /image slash command */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,application/pdf"
        multiple
        className="hidden"
        onChange={(e) => {
          const picked = e.target.files ? Array.from(e.target.files) : [];
          e.target.value = '';
          if (picked.length > 0) {
            void handleAttachmentFiles(picked);
          }
        }}
      />

      {/* Header + Status + Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-xs font-semibold tracking-wide text-[#6E6A61] uppercase dark:text-[#A39E93]">
            {t('detail.notes')}
          </span>
          {imageNotice ? (
            <span
              className={cn(
                'inline-flex max-w-[280px] items-center gap-1 truncate rounded-full px-2 py-0.5 text-[11px] font-medium',
                imageNotice.kind === 'saving' &&
                  'bg-[#F2EFE9] text-[#6E6A61] dark:bg-[#2C2A25] dark:text-[#A39E93]',
                imageNotice.kind === 'saved' &&
                  'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
                imageNotice.kind === 'error' &&
                  'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300',
              )}
              title={imageNotice.message}
            >
              {imageNotice.kind === 'saving' && (
                <Loader2 size={11} className="shrink-0 animate-spin" />
              )}
              <span className="truncate">{imageNotice.message}</span>
            </span>
          ) : (
            mode === 'rich' && (
              <span className="hidden text-[11px] text-[#9E998E] sm:inline dark:text-[#7D786E]">
                {t('editor.slashHint')}
              </span>
            )
          )}
        </div>

        <div className="inline-flex rounded-md border border-[#E7E5E0] bg-[#FAF9F7] p-0.5 text-[11px] dark:border-[#312F2A] dark:bg-[#21201C]">
          <button
            type="button"
            onClick={() => handleSwitchMode('rich')}
            className={cn(
              'inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium transition',
              mode === 'rich'
                ? 'bg-white text-[#1C1B18] shadow-2xs dark:bg-[#2E2C27] dark:text-[#F2F0EB]'
                : 'text-[#6E6A61] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:text-[#F2F0EB]',
            )}
          >
            <Sparkles size={11} />
            <span>{t('editor.modeRich')}</span>
          </button>
          <button
            type="button"
            onClick={() => handleSwitchMode('source')}
            className={cn(
              'inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium transition',
              mode === 'source'
                ? 'bg-white text-[#1C1B18] shadow-2xs dark:bg-[#2E2C27] dark:text-[#F2F0EB]'
                : 'text-[#6E6A61] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:text-[#F2F0EB]',
            )}
          >
            <Code2 size={11} />
            <span>{t('editor.modeSource')}</span>
          </button>
        </div>
      </div>

      {/* Editor Surface */}
      {mode === 'rich' ? (
        <div
          className={cn(
            'overflow-hidden rounded-xl border bg-white transition dark:bg-[#1C1B18]',
            isFocused
              ? 'border-[#1C1B18] dark:border-[#E0DDD6]'
              : 'border-[#E7E5E0] dark:border-[#312F2A]',
          )}
        >
          {editor && (
            <EditorToolbar
              editor={editor}
              onInsertAttachment={openAttachmentFilePicker}
            />
          )}
          <EditorContent editor={editor} />

          {slashTrigger && (
            <SlashCommandMenu
              trigger={slashTrigger}
              items={slashItems}
              selectedIndex={slashSelectedIndex}
              onSelectIndex={setSlashSelectedIndex}
              onExecute={handleExecuteSlashItem}
              onDismiss={() => setSlashTrigger(null)}
            />
          )}
        </div>
      ) : (
        <textarea
          ref={textareaRef}
          value={value}
          onFocus={() => {
            setIsFocused(true);
            onFocus?.();
          }}
          onBlur={() => {
            setIsFocused(false);
            onBlur?.();
          }}
          onPaste={handleSourcePaste}
          onDrop={handleSourceDrop}
          onChange={(e) => {
            const next = e.target.value;
            lastEmittedRef.current = normalizeEditorMarkdown(next);
            onChange(next);
          }}
          rows={10}
          placeholder={t('editor.sourcePlaceholder')}
          className="min-h-[240px] w-full resize-y rounded-xl border border-[#E7E5E0] bg-[#FAF9F7]/40 p-3.5 font-mono text-[13px] leading-relaxed text-[#1C1B18] placeholder:text-[#A8A296] focus:border-[#1C1B18] focus:bg-white focus:outline-none dark:border-[#312F2A] dark:bg-[#21201C]/70 dark:text-[#F2F0EB] dark:placeholder:text-[#6B675E] dark:focus:border-[#E0DDD6] dark:focus:bg-[#1C1B18]"
        />
      )}
    </div>
  );
}
