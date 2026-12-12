import * as Popover from '@radix-ui/react-popover';
import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import {
  Bold,
  CheckSquare,
  Code,
  Code2,
  Columns3,
  ExternalLink,
  Heading1,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Pencil,
  Quote,
  Redo2,
  Rows3,
  Strikethrough,
  Table,
  Trash2,
  Undo2,
  Unlink,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { isAttachmentLink, normalizeUrl } from '@cortix/core';
import { resolveAttachmentUrl } from '@/lib/attachments';
import { cn } from '@/lib/cn';
import { useI18n } from '@/lib/i18n';

interface EditorToolbarProps {
  editor: Editor;
  onInsertAttachment?: () => void;
}

interface ToolbarButtonProps {
  active?: boolean;
  disabled?: boolean;
  title: string;
  onClick: () => void;
  children: ReactNode;
}

function ToolbarButton({
  active = false,
  disabled = false,
  title,
  onClick,
  children,
}: ToolbarButtonProps) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(e) => {
        // Preserve editor focus & selection when clicking toolbar buttons
        e.preventDefault();
      }}
      onClick={onClick}
      className={cn(
        'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#6E6A61] transition dark:text-[#A39E93]',
        active
          ? 'bg-[#1C1B18] text-white dark:bg-[#F2F0EB] dark:text-[#1C1B18]'
          : 'hover:bg-[#EFECE6] hover:text-[#1C1B18] dark:hover:bg-[#32302A] dark:hover:text-[#F2F0EB]',
        disabled && 'pointer-events-none opacity-35',
      )}
    >
      {children}
    </button>
  );
}

function ToolbarDivider() {
  return (
    <span
      className="mx-0.5 h-4 w-px shrink-0 bg-[#E7E5E0] dark:bg-[#312F2A]"
      aria-hidden="true"
    />
  );
}

export function EditorToolbar({ editor, onInsertAttachment }: EditorToolbarProps) {
  const { t } = useI18n();
  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false);
  const [linkUrlDraft, setLinkUrlDraft] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      canUndo: e.can().chain().focus().undo().run(),
      canRedo: e.can().chain().focus().redo().run(),
      isH1: e.isActive('heading', { level: 1 }),
      isH2: e.isActive('heading', { level: 2 }),
      isH3: e.isActive('heading', { level: 3 }),
      isBold: e.isActive('bold'),
      isItalic: e.isActive('italic'),
      isStrike: e.isActive('strike'),
      isCode: e.isActive('code'),
      isLink: e.isActive('link'),
      linkHref: (e.getAttributes('link').href as string | undefined) ?? '',
      isBulletList: e.isActive('bulletList'),
      isOrderedList: e.isActive('orderedList'),
      isTaskList: e.isActive('taskList'),
      isBlockquote: e.isActive('blockquote'),
      isCodeBlock: e.isActive('codeBlock'),
      isTable: e.isActive('table'),
    }),
  });

  // Attachment links (e.g. inserted PDFs) store a relative `attachments/...`
  // path that only becomes openable once resolved to a blob/server URL.
  const [resolvedLinkHref, setResolvedLinkHref] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const href = state.linkHref;
    if (!href || !isAttachmentLink(href)) {
      setResolvedLinkHref(null);
      return;
    }
    setResolvedLinkHref(null);
    void resolveAttachmentUrl(href).then((result) => {
      if (alive && result.status === 'ok') setResolvedLinkHref(result.url);
    });
    return () => {
      alive = false;
    };
  }, [state.linkHref]);

  const openLinkPopover = () => {
    setLinkUrlDraft(state.linkHref);
    setLinkError(null);
    setLinkPopoverOpen(true);
  };

  const handleApplyLink = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = linkUrlDraft.trim();
    if (!trimmed) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      setLinkPopoverOpen(false);
      setLinkError(null);
      return;
    }

    const normalized = normalizeUrl(trimmed);
    if (!normalized) {
      setLinkError(t('cells.invalidUrl'));
      return;
    }

    if (editor.state.selection.empty && !editor.isActive('link')) {
      editor
        .chain()
        .focus()
        .insertContent({
          type: 'text',
          text: trimmed,
          marks: [{ type: 'link', attrs: { href: normalized } }],
        })
        .run();
    } else {
      editor
        .chain()
        .focus()
        .extendMarkRange('link')
        .setLink({ href: normalized })
        .run();
    }

    setLinkPopoverOpen(false);
    setLinkError(null);
  };

  const handleRemoveLink = () => {
    editor.chain().focus().extendMarkRange('link').unsetLink().run();
    setLinkPopoverOpen(false);
    setLinkError(null);
  };

  return (
    <div className="border-b border-[#EFECE6] bg-[#FAF9F7]/80 dark:border-[#2A2824] dark:bg-[#21201C]/80">
      {/* Main Formatting Bar */}
      <div className="flex items-center gap-0.5 overflow-x-auto px-2 py-1.5">
        <ToolbarButton
          title={t('editor.toolbar.undo')}
          disabled={!state.canUndo}
          onClick={() => editor.chain().focus().undo().run()}
        >
          <Undo2 size={14} />
        </ToolbarButton>
        <ToolbarButton
          title={t('editor.toolbar.redo')}
          disabled={!state.canRedo}
          onClick={() => editor.chain().focus().redo().run()}
        >
          <Redo2 size={14} />
        </ToolbarButton>

        <ToolbarDivider />

        <ToolbarButton
          title={t('editor.toolbar.h1')}
          active={state.isH1}
          onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
        >
          <Heading1 size={14} />
        </ToolbarButton>
        <ToolbarButton
          title={t('editor.toolbar.h2')}
          active={state.isH2}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        >
          <Heading2 size={14} />
        </ToolbarButton>
        <ToolbarButton
          title={t('editor.toolbar.h3')}
          active={state.isH3}
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
        >
          <Heading3 size={14} />
        </ToolbarButton>

        <ToolbarDivider />

        <ToolbarButton
          title={t('editor.toolbar.bold')}
          active={state.isBold}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <Bold size={14} />
        </ToolbarButton>
        <ToolbarButton
          title={t('editor.toolbar.italic')}
          active={state.isItalic}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <Italic size={14} />
        </ToolbarButton>
        <ToolbarButton
          title={t('editor.toolbar.strike')}
          active={state.isStrike}
          onClick={() => editor.chain().focus().toggleStrike().run()}
        >
          <Strikethrough size={14} />
        </ToolbarButton>
        <ToolbarButton
          title={t('editor.toolbar.inlineCode')}
          active={state.isCode}
          onClick={() => editor.chain().focus().toggleCode().run()}
        >
          <Code size={14} />
        </ToolbarButton>

        <Popover.Root
          open={linkPopoverOpen}
          onOpenChange={(open) => {
            if (open) {
              openLinkPopover();
            } else {
              setLinkPopoverOpen(false);
            }
          }}
        >
          <Popover.Trigger asChild>
            <button
              type="button"
              title={t('editor.toolbar.link')}
              aria-label={t('editor.toolbar.link')}
              aria-pressed={state.isLink}
              onMouseDown={(e) => e.preventDefault()}
              className={cn(
                'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#6E6A61] transition dark:text-[#A39E93]',
                state.isLink
                  ? 'bg-[#1C1B18] text-white dark:bg-[#F2F0EB] dark:text-[#1C1B18]'
                  : 'hover:bg-[#EFECE6] hover:text-[#1C1B18] dark:hover:bg-[#32302A] dark:hover:text-[#F2F0EB]',
              )}
            >
              <Link2 size={14} />
            </button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              align="start"
              sideOffset={6}
              className="z-[70] w-72 max-w-[calc(100vw-1rem)] rounded-xl border border-[#E7E5E0] bg-white p-3 shadow-xl dark:border-[#312F2A] dark:bg-[#23221E]"
            >
              <form onSubmit={handleApplyLink} className="space-y-2">
                <div className="text-xs font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
                  {state.isLink ? t('editor.link.editTitle') : t('editor.link.insertTitle')}
                </div>
                <input
                  type="text"
                  autoFocus
                  value={linkUrlDraft}
                  onChange={(e) => {
                    setLinkUrlDraft(e.target.value);
                    if (linkError) setLinkError(null);
                  }}
                  placeholder={t('editor.link.placeholder')}
                  className="w-full rounded-md border border-[#E7E5E0] bg-white px-2.5 py-1.5 text-xs text-[#1C1B18] focus:border-[#1C1B18] focus:outline-none dark:border-[#3A3731] dark:bg-[#1C1B18] dark:text-[#F2F0EB] dark:focus:border-[#F2F0EB]"
                />
                {linkError && <p className="text-[11px] text-red-600 dark:text-red-400">{linkError}</p>}
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  {state.isLink ? (
                    <button
                      type="button"
                      onClick={handleRemoveLink}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                    >
                      <Unlink size={12} />
                      <span>{t('editor.link.remove')}</span>
                    </button>
                  ) : (
                    <span />
                  )}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setLinkPopoverOpen(false)}
                      className="rounded-md px-2 py-1 text-xs text-[#6E6A61] hover:bg-[#F2EFE9] dark:text-[#A39E93] dark:hover:bg-[#2C2A25]"
                    >
                      {t('common.cancel')}
                    </button>
                    <button
                      type="submit"
                      className="rounded-md bg-[#1C1B18] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#33312C] dark:bg-[#F2F0EB] dark:text-[#1C1B18] dark:hover:bg-[#E0DDD6]"
                    >
                      {t('editor.link.apply')}
                    </button>
                  </div>
                </div>
              </form>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>

        <ToolbarDivider />

        <ToolbarButton
          title={t('editor.toolbar.bulletList')}
          active={state.isBulletList}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        >
          <List size={14} />
        </ToolbarButton>
        <ToolbarButton
          title={t('editor.toolbar.orderedList')}
          active={state.isOrderedList}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
        >
          <ListOrdered size={14} />
        </ToolbarButton>
        <ToolbarButton
          title={t('editor.toolbar.taskList')}
          active={state.isTaskList}
          onClick={() => editor.chain().focus().toggleTaskList().run()}
        >
          <CheckSquare size={14} />
        </ToolbarButton>

        <ToolbarDivider />

        <ToolbarButton
          title={t('editor.toolbar.blockquote')}
          active={state.isBlockquote}
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
        >
          <Quote size={14} />
        </ToolbarButton>
        <ToolbarButton
          title={t('editor.toolbar.codeBlock')}
          active={state.isCodeBlock}
          onClick={() => editor.chain().focus().toggleCodeBlock().run()}
        >
          <Code2 size={14} />
        </ToolbarButton>
        <ToolbarButton
          title={t('editor.toolbar.table')}
          active={state.isTable}
          onClick={() => {
            if (!state.isTable) {
              editor
                .chain()
                .focus()
                .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                .run();
            }
          }}
        >
          <Table size={14} />
        </ToolbarButton>
        <ToolbarButton
          title={t('editor.toolbar.divider')}
          onClick={() => editor.chain().focus().setHorizontalRule().run()}
        >
          <Minus size={14} />
        </ToolbarButton>
        {onInsertAttachment && (
          <ToolbarButton
            title={t('editor.toolbar.image')}
            onClick={onInsertAttachment}
          >
            <ImagePlus size={14} />
          </ToolbarButton>
        )}
      </div>

      {/* Contextual Link Quick Bar */}
      {state.isLink && state.linkHref && !linkPopoverOpen && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EFECE6] bg-white/80 px-3 py-1.5 text-xs dark:border-[#2A2824] dark:bg-[#1C1B18]/80">
          <a
            href={resolvedLinkHref ?? state.linkHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-w-0 items-center gap-1 text-sky-700 hover:underline dark:text-sky-400"
            title={state.linkHref}
          >
            <ExternalLink size={12} className="shrink-0" />
            <span className="max-w-[260px] truncate">{state.linkHref}</span>
          </a>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={openLinkPopover}
              className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium text-[#6E6A61] hover:bg-[#F2EFE9] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:bg-[#2C2A25] dark:hover:text-[#F2F0EB]"
            >
              <Pencil size={11} />
              <span>{t('common.edit')}</span>
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleRemoveLink}
              className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
            >
              <Unlink size={11} />
              <span>{t('editor.link.remove')}</span>
            </button>
          </div>
        </div>
      )}

      {/* Contextual Table Actions Bar */}
      {state.isTable && (
        <div className="flex flex-wrap items-center gap-1 border-t border-[#EFECE6] bg-white/80 px-3 py-1.5 text-[11px] text-[#6E6A61] dark:border-[#2A2824] dark:bg-[#1C1B18]/80 dark:text-[#A39E93]">
          <span className="mr-1 font-semibold text-[#8C877C] uppercase">
            {t('editor.table.label')}
          </span>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().addRowAfter().run()}
            className="inline-flex items-center gap-1 rounded px-2 py-0.5 hover:bg-[#F2EFE9] hover:text-[#1C1B18] dark:hover:bg-[#2C2A25] dark:hover:text-[#F2F0EB]"
          >
            <Rows3 size={12} />
            <span>{t('editor.table.addRow')}</span>
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().deleteRow().run()}
            className="inline-flex items-center gap-1 rounded px-2 py-0.5 hover:bg-[#F2EFE9] hover:text-[#1C1B18] dark:hover:bg-[#2C2A25] dark:hover:text-[#F2F0EB]"
          >
            <span>{t('editor.table.deleteRow')}</span>
          </button>
          <ToolbarDivider />
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().addColumnAfter().run()}
            className="inline-flex items-center gap-1 rounded px-2 py-0.5 hover:bg-[#F2EFE9] hover:text-[#1C1B18] dark:hover:bg-[#2C2A25] dark:hover:text-[#F2F0EB]"
          >
            <Columns3 size={12} />
            <span>{t('editor.table.addCol')}</span>
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().deleteColumn().run()}
            className="inline-flex items-center gap-1 rounded px-2 py-0.5 hover:bg-[#F2EFE9] hover:text-[#1C1B18] dark:hover:bg-[#2C2A25] dark:hover:text-[#F2F0EB]"
          >
            <span>{t('editor.table.deleteCol')}</span>
          </button>
          <ToolbarDivider />
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().deleteTable().run()}
            className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
          >
            <Trash2 size={12} />
            <span>{t('editor.table.deleteTable')}</span>
          </button>
        </div>
      )}
    </div>
  );
}
