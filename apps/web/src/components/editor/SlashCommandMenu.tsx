import type { Editor } from '@tiptap/core';
import {
  CheckSquare,
  Code2,
  Heading1,
  Heading2,
  Heading3,
  ImagePlus,
  List,
  ListOrdered,
  Minus,
  Quote,
  Table,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/cn';
import { useI18n, type TranslationKey } from '@/lib/i18n';

export interface SlashTriggerState {
  range: { from: number; to: number };
  query: string;
  coords: { left: number; top: number; bottom: number };
}

export interface SlashCommandRunContext {
  onPickAttachment?: () => void;
}

export interface SlashCommandItem {
  id: string;
  labelKey: TranslationKey;
  descKey: TranslationKey;
  keywords: string[];
  icon: LucideIcon;
  shortcut?: string;
  run: (
    editor: Editor,
    range: { from: number; to: number },
    ctx?: SlashCommandRunContext,
  ) => void;
}

export const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    id: 'h1',
    labelKey: 'editor.slash.h1',
    descKey: 'editor.slash.h1Desc',
    keywords: ['h1', 'heading', 'title', '标题', '一级'],
    icon: Heading1,
    shortcut: '#',
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).setHeading({ level: 1 }).run();
    },
  },
  {
    id: 'h2',
    labelKey: 'editor.slash.h2',
    descKey: 'editor.slash.h2Desc',
    keywords: ['h2', 'heading', 'subtitle', '标题', '二级'],
    icon: Heading2,
    shortcut: '##',
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).setHeading({ level: 2 }).run();
    },
  },
  {
    id: 'h3',
    labelKey: 'editor.slash.h3',
    descKey: 'editor.slash.h3Desc',
    keywords: ['h3', 'heading', 'section', '标题', '三级'],
    icon: Heading3,
    shortcut: '###',
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).setHeading({ level: 3 }).run();
    },
  },
  {
    id: 'bullet',
    labelKey: 'editor.slash.bulletList',
    descKey: 'editor.slash.bulletListDesc',
    keywords: ['ul', 'bullet', 'list', '无序', '列表'],
    icon: List,
    shortcut: '-',
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).toggleBulletList().run();
    },
  },
  {
    id: 'ordered',
    labelKey: 'editor.slash.orderedList',
    descKey: 'editor.slash.orderedListDesc',
    keywords: ['ol', 'ordered', 'number', 'list', '有序', '编号'],
    icon: ListOrdered,
    shortcut: '1.',
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).toggleOrderedList().run();
    },
  },
  {
    id: 'task',
    labelKey: 'editor.slash.taskList',
    descKey: 'editor.slash.taskListDesc',
    keywords: ['todo', 'task', 'check', 'checkbox', '待办', '任务', '勾选'],
    icon: CheckSquare,
    shortcut: '[]',
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).toggleTaskList().run();
    },
  },
  {
    id: 'quote',
    labelKey: 'editor.slash.blockquote',
    descKey: 'editor.slash.blockquoteDesc',
    keywords: ['quote', 'blockquote', 'callout', '引用'],
    icon: Quote,
    shortcut: '>',
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).toggleBlockquote().run();
    },
  },
  {
    id: 'code',
    labelKey: 'editor.slash.codeBlock',
    descKey: 'editor.slash.codeBlockDesc',
    keywords: ['code', 'fence', 'snippet', '代码', '代码块'],
    icon: Code2,
    shortcut: '```',
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).toggleCodeBlock().run();
    },
  },
  {
    id: 'table',
    labelKey: 'editor.slash.table',
    descKey: 'editor.slash.tableDesc',
    keywords: ['table', 'grid', '表格'],
    icon: Table,
    run: (editor, range) => {
      editor
        .chain()
        .focus()
        .deleteRange(range)
        .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
        .run();
    },
  },
  {
    id: 'image',
    labelKey: 'editor.slash.image',
    descKey: 'editor.slash.imageDesc',
    keywords: ['img', 'image', 'photo', 'picture', 'attachment', '图片', '照片', '附件'],
    icon: ImagePlus,
    run: (editor, range, ctx) => {
      editor.chain().focus().deleteRange(range).run();
      ctx?.onPickAttachment?.();
    },
  },
  {
    id: 'divider',
    labelKey: 'editor.slash.divider',
    descKey: 'editor.slash.dividerDesc',
    keywords: ['hr', 'divider', 'line', 'rule', '分隔线', '分割线'],
    icon: Minus,
    shortcut: '---',
    run: (editor, range) => {
      editor.chain().focus().deleteRange(range).setHorizontalRule().run();
    },
  },
];

export function filterSlashCommands(
  query: string,
  translateLabel: (key: TranslationKey) => string,
): SlashCommandItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return SLASH_COMMANDS;
  return SLASH_COMMANDS.filter((item) => {
    const label = translateLabel(item.labelKey).toLowerCase();
    const desc = translateLabel(item.descKey).toLowerCase();
    return (
      label.includes(q) ||
      desc.includes(q) ||
      item.keywords.some((kw) => kw.toLowerCase().includes(q))
    );
  });
}

/**
 * Inspects editor selection to determine whether a slash command trigger (`/query`)
 * is active at the cursor.
 */
export function detectSlashTrigger(editor: Editor): SlashTriggerState | null {
  const { state, view } = editor;
  const { selection } = state;
  if (!selection.empty) return null;
  if (editor.isActive('codeBlock') || editor.isActive('code')) return null;

  const { $from } = selection;
  const parent = $from.parent;
  if (!parent.isTextblock) return null;

  const textBefore = parent.textBetween(0, $from.parentOffset, '\uFFFC', '\uFFFC');
  const match = /(?:^|\s)\/([^\s/]*)$/.exec(textBefore);
  if (!match) return null;

  const query = match[1] ?? '';
  const slashOffsetInParent = textBefore.length - query.length - 1;
  const from = $from.start() + slashOffsetInParent;
  const to = selection.from;

  try {
    const coords = view.coordsAtPos(to);
    return {
      range: { from, to },
      query,
      coords: {
        left: coords.left,
        top: coords.top,
        bottom: coords.bottom,
      },
    };
  } catch {
    return null;
  }
}

interface SlashCommandMenuProps {
  trigger: SlashTriggerState;
  items: SlashCommandItem[];
  selectedIndex: number;
  onSelectIndex: (index: number) => void;
  onExecute: (item: SlashCommandItem) => void;
  onDismiss: () => void;
}

export function SlashCommandMenu({
  trigger,
  items,
  selectedIndex,
  onSelectIndex,
  onExecute,
  onDismiss,
}: SlashCommandMenuProps) {
  const { t } = useI18n();
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onDismiss();
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    return () => window.removeEventListener('pointerdown', handlePointerDown);
  }, [onDismiss]);

  useEffect(() => {
    const activeEl = menuRef.current?.querySelector<HTMLElement>(
      `[data-slash-index="${selectedIndex}"]`,
    );
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  const positionStyle = useMemo(() => {
    const menuWidth = 264;
    const menuMaxHeight = 300;
    const margin = 8;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 768;

    const left = Math.max(margin, Math.min(trigger.coords.left, vw - menuWidth - margin));
    const spaceBelow = vh - trigger.coords.bottom - margin;
    const openUpward = spaceBelow < 180 && trigger.coords.top > menuMaxHeight;
    const top = openUpward
      ? Math.max(margin, trigger.coords.top - Math.min(menuMaxHeight, items.length * 46 + 44))
      : Math.min(vh - margin - 120, trigger.coords.bottom + 6);

    return { left, top };
  }, [trigger.coords, items.length]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={menuRef}
      style={positionStyle}
      role="listbox"
      aria-label={t('editor.slash.menuAria')}
      className="fixed z-[70] max-h-[300px] w-[264px] max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl border border-[#E7E5E0] bg-white p-1.5 shadow-xl dark:border-[#312F2A] dark:bg-[#23221E]"
    >
      <div className="px-2 py-1 text-[10px] font-semibold tracking-wider text-[#8C877C] uppercase">
        {t('editor.slash.insertBlock')}
      </div>
      {items.length === 0 ? (
        <div className="px-2 py-3 text-center text-xs text-[#8C877C]">
          {t('editor.slash.noResults')}
        </div>
      ) : (
        items.map((item, idx) => {
          const Icon = item.icon;
          const isSelected = idx === selectedIndex;
          return (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={isSelected}
              data-slash-index={idx}
              onMouseDown={(e) => {
                // Keep focus inside ProseMirror so command applies seamlessly
                e.preventDefault();
                onExecute(item);
              }}
              onMouseEnter={() => onSelectIndex(idx)}
              className={cn(
                'flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition',
                isSelected
                  ? 'bg-[#F2EFE9] text-[#1C1B18] dark:bg-[#2E2C27] dark:text-[#F2F0EB]'
                  : 'text-[#1C1B18] hover:bg-[#FAF9F7] dark:text-[#F2F0EB] dark:hover:bg-[#292722]',
              )}
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#E7E5E0] bg-white text-[#6E6A61] dark:border-[#3A3731] dark:bg-[#1C1B18] dark:text-[#A39E93]">
                <Icon size={14} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-medium">{t(item.labelKey)}</div>
                <div className="truncate text-[11px] text-[#8C877C] dark:text-[#9E998E]">
                  {t(item.descKey)}
                </div>
              </div>
              {item.shortcut && (
                <kbd className="shrink-0 rounded border border-[#E7E5E0] bg-[#FAF9F7] px-1.5 py-0.5 font-mono text-[10px] text-[#8C877C] dark:border-[#3A3731] dark:bg-[#1C1B18] dark:text-[#9E998E]">
                  {item.shortcut}
                </kbd>
              )}
            </button>
          );
        })
      )}
    </div>,
    document.body,
  );
}
