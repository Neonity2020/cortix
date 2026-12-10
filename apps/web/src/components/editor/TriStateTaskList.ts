import {
  mergeAttributes,
  parseIndentedBlocks,
  renderNestedMarkdownContent,
  wrappingInputRule,
  type JSONContent,
  type MarkdownLexerConfiguration,
  type MarkdownParseHelpers,
  type MarkdownRendererHelpers,
  type MarkdownToken,
} from '@tiptap/core';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { triggerTaskCelebration } from '@/lib/celebrate';

export type TaskStatus = 'todo' | 'in_progress' | 'done';

export function normalizeTaskStatus(
  rawStatus: unknown,
  rawChecked?: unknown,
): TaskStatus {
  if (rawStatus === 'todo' || rawStatus === 'in_progress' || rawStatus === 'done') {
    return rawStatus;
  }
  if (rawChecked === true || rawChecked === 'true' || rawChecked === '') {
    return 'done';
  }
  return 'todo';
}

export function nextTaskStatus(current: TaskStatus): TaskStatus {
  switch (current) {
    case 'todo':
      return 'in_progress';
    case 'in_progress':
      return 'done';
    case 'done':
      return 'todo';
  }
}

export function taskStatusFromMarker(marker: string): TaskStatus {
  const m = marker.trim().toLowerCase();
  if (m === 'x') return 'done';
  if (m === '/') return 'in_progress';
  return 'todo';
}

export function markdownPrefixForTaskStatus(status: TaskStatus): string {
  switch (status) {
    case 'done':
      return '- [x] ';
    case 'in_progress':
      return '- [/] ';
    case 'todo':
    default:
      return '- [ ] ';
  }
}

function getTaskToggleSvg(status: TaskStatus): string {
  switch (status) {
    case 'in_progress':
      // Outer circular ring + crisp filled right-half progress wedge
      return [
        '<svg viewBox="0 0 18 18" width="16" height="16" aria-hidden="true">',
        '<circle cx="9" cy="9" r="7.2" fill="none" stroke="currentColor" stroke-width="1.8" />',
        '<path d="M9 4.1 A4.9 4.9 0 0 1 9 13.9 Z" fill="currentColor" />',
        '</svg>',
      ].join('');
    case 'done':
      // Solid filled circle + crisp white checkmark
      return [
        '<svg viewBox="0 0 18 18" width="16" height="16" aria-hidden="true">',
        '<circle cx="9" cy="9" r="8" fill="currentColor" />',
        '<path d="M5.4 9.2 L7.9 11.7 L12.8 6.5" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />',
        '</svg>',
      ].join('');
    case 'todo':
    default:
      // Clean hollow circle
      return [
        '<svg viewBox="0 0 18 18" width="16" height="16" aria-hidden="true">',
        '<circle cx="9" cy="9" r="7.2" fill="none" stroke="currentColor" stroke-width="1.75" />',
        '</svg>',
      ].join('');
  }
}

function getTaskStatusLabel(status: TaskStatus): string {
  const isZh =
    typeof document !== 'undefined' &&
    document.documentElement.lang.toLowerCase().startsWith('zh');

  if (isZh) {
    switch (status) {
      case 'todo':
        return '待办 · 点击标记为进行中';
      case 'in_progress':
        return '进行中 · 点击标记为已完成';
      case 'done':
        return '已完成 · 点击恢复为待办';
    }
  }

  switch (status) {
    case 'todo':
      return 'To do · Click to mark in progress';
    case 'in_progress':
      return 'In progress · Click to mark done';
    case 'done':
      return 'Done · Click to reset to to do';
  }
}

const TRI_STATE_TASK_ITEM_INPUT_RE = /^\s*(\[([ xX/])\])\s$/;
const TASK_LINE_START_RE = /^\s*[-+*]\s+\[([ xX/])\]\s+/;
const TASK_LINE_ITEM_RE = /^(\s*)([-+*])\s+\[([ xX/])\]\s+(.*)$/;

interface ParsedTaskToken extends MarkdownToken {
  status?: TaskStatus;
  checked?: boolean;
  nestedTokens?: MarkdownToken[];
}

export const CortixTaskList = TaskList.extend({
  markdownTokenizer: {
    name: 'taskList',
    level: 'block',
    start(src: string) {
      const match = src.match(TASK_LINE_START_RE);
      return match?.index !== undefined ? match.index : -1;
    },
    tokenize(
      src: string,
      _tokens: MarkdownToken[],
      lexer: MarkdownLexerConfiguration,
    ) {
      const parseTaskListContent = (content: string): MarkdownToken[] => {
        const nestedResult = parseIndentedBlocks(
          content,
          {
            itemPattern: TASK_LINE_ITEM_RE,
            extractItemData: (match) => {
              const status = taskStatusFromMarker(match[3] ?? ' ');
              return {
                indentLevel: match[1]?.length ?? 0,
                mainContent: match[4] ?? '',
                status,
                checked: status === 'done',
              };
            },
            createToken: (data, nestedTokens) => ({
              type: 'taskItem',
              raw: '',
              mainContent: data.mainContent,
              indentLevel: data.indentLevel,
              status: data.status,
              checked: data.checked,
              text: data.mainContent,
              tokens: lexer.inlineTokens(data.mainContent),
              nestedTokens,
            }),
            customNestedParser: parseTaskListContent,
          },
          lexer,
        );

        if (nestedResult) {
          const taskListToken: MarkdownToken = {
            type: 'taskList',
            raw: nestedResult.raw,
            items: nestedResult.items,
          };
          const remainder = content.slice(nestedResult.raw.length);
          if (remainder.trim()) {
            return [taskListToken, ...lexer.blockTokens(remainder)];
          }
          return [taskListToken];
        }

        return lexer.blockTokens(content);
      };

      const result = parseIndentedBlocks(
        src,
        {
          itemPattern: TASK_LINE_ITEM_RE,
          extractItemData: (match) => {
            const status = taskStatusFromMarker(match[3] ?? ' ');
            return {
              indentLevel: match[1]?.length ?? 0,
              mainContent: match[4] ?? '',
              status,
              checked: status === 'done',
            };
          },
          createToken: (data, nestedTokens) => ({
            type: 'taskItem',
            raw: '',
            mainContent: data.mainContent,
            indentLevel: data.indentLevel,
            status: data.status,
            checked: data.checked,
            text: data.mainContent,
            tokens: lexer.inlineTokens(data.mainContent),
            nestedTokens,
          }),
          customNestedParser: parseTaskListContent,
        },
        lexer,
      );

      if (!result) return undefined;
      return {
        type: 'taskList',
        raw: result.raw,
        items: result.items,
      };
    },
  },
});

export const CortixTaskItem = TaskItem.extend({
  addAttributes() {
    return {
      status: {
        default: 'todo' as TaskStatus,
        keepOnSplit: false,
        parseHTML: (element: HTMLElement) =>
          normalizeTaskStatus(
            element.getAttribute('data-status'),
            element.getAttribute('data-checked'),
          ),
        renderHTML: (attributes: Record<string, unknown>) => ({
          'data-status': normalizeTaskStatus(attributes.status, attributes.checked),
        }),
      },
      checked: {
        default: false,
        keepOnSplit: false,
        parseHTML: (element: HTMLElement) =>
          normalizeTaskStatus(
            element.getAttribute('data-status'),
            element.getAttribute('data-checked'),
          ) === 'done',
        renderHTML: (attributes: Record<string, unknown>) => ({
          'data-checked':
            normalizeTaskStatus(attributes.status, attributes.checked) === 'done',
        }),
      },
    };
  },

  renderHTML({ node, HTMLAttributes }) {
    const status = normalizeTaskStatus(node.attrs.status, node.attrs.checked);
    return [
      'li',
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        'data-type': this.name,
        'data-status': status,
        'data-checked': status === 'done',
      }),
      ['label', ['span', { class: 'cortix-task-toggle', 'data-status': status }]],
      ['div', 0],
    ];
  },

  parseMarkdown(token: ParsedTaskToken, h: MarkdownParseHelpers) {
    const content: JSONContent[] = [];
    if (token.tokens && token.tokens.length > 0) {
      content.push(h.createNode('paragraph', {}, h.parseInline(token.tokens)));
    } else if (token.text) {
      content.push(
        h.createNode('paragraph', {}, [h.createNode('text', { text: token.text })]),
      );
    } else {
      content.push(h.createNode('paragraph', {}, []));
    }

    if (token.nestedTokens && token.nestedTokens.length > 0) {
      const nestedContent = h.parseChildren(token.nestedTokens);
      content.push(...nestedContent);
    }

    const status = normalizeTaskStatus(token.status, token.checked);
    return h.createNode(
      'taskItem',
      { status, checked: status === 'done' },
      content,
    );
  },

  renderMarkdown(node: JSONContent, h: MarkdownRendererHelpers) {
    const status = normalizeTaskStatus(node.attrs?.status, node.attrs?.checked);
    const prefix = markdownPrefixForTaskStatus(status);
    return renderNestedMarkdownContent(node, h, prefix, undefined, {
      indentMainContent: true,
    });
  },

  addNodeView() {
    return ({ node, HTMLAttributes, getPos, editor }) => {
      const listItem = document.createElement('li');
      const labelWrapper = document.createElement('label');
      const toggleBtn = document.createElement('button');
      const content = document.createElement('div');

      labelWrapper.contentEditable = 'false';
      toggleBtn.type = 'button';
      toggleBtn.className = 'cortix-task-toggle';
      toggleBtn.setAttribute('tabindex', '-1');

      const applyVisualState = (status: TaskStatus) => {
        listItem.dataset.type = this.name;
        listItem.dataset.status = status;
        listItem.dataset.checked = String(status === 'done');
        toggleBtn.dataset.status = status;
        toggleBtn.innerHTML = getTaskToggleSvg(status);
        const label = getTaskStatusLabel(status);
        toggleBtn.setAttribute('aria-label', label);
        toggleBtn.setAttribute('title', label);
      };

      const initialStatus = normalizeTaskStatus(node.attrs.status, node.attrs.checked);
      applyVisualState(initialStatus);

      toggleBtn.addEventListener('mousedown', (event) => {
        event.preventDefault();
      });

      toggleBtn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!editor.isEditable || typeof getPos !== 'function') return;

        let transitionedTo: TaskStatus | null = null;
        editor
          .chain()
          .focus(undefined, { scrollIntoView: false })
          .command(({ tr }) => {
            const position = getPos();
            if (typeof position !== 'number') return false;
            const currentNode = tr.doc.nodeAt(position);
            if (!currentNode) return false;
            const currentStatus = normalizeTaskStatus(
              currentNode.attrs.status,
              currentNode.attrs.checked,
            );
            const next = nextTaskStatus(currentStatus);
            transitionedTo = next;
            tr.setNodeMarkup(position, undefined, {
              ...currentNode.attrs,
              status: next,
              checked: next === 'done',
            });
            return true;
          })
          .run();

        if (transitionedTo === 'done') {
          toggleBtn.classList.remove('cortix-task-pop');
          void toggleBtn.offsetWidth;
          toggleBtn.classList.add('cortix-task-pop');
          triggerTaskCelebration(toggleBtn);
        } else if (transitionedTo === 'in_progress') {
          toggleBtn.classList.remove('cortix-task-pulse');
          void toggleBtn.offsetWidth;
          toggleBtn.classList.add('cortix-task-pulse');
        }
      });

      Object.entries(this.options.HTMLAttributes).forEach(([key, value]) => {
        listItem.setAttribute(key, String(value));
      });
      Object.entries(HTMLAttributes).forEach(([key, value]) => {
        if (value !== null && value !== undefined) {
          listItem.setAttribute(key, String(value));
        }
      });

      labelWrapper.append(toggleBtn);
      listItem.append(labelWrapper, content);

      return {
        dom: listItem,
        contentDOM: content,
        update: (updatedNode) => {
          if (updatedNode.type !== this.type) return false;
          const nextStatus = normalizeTaskStatus(
            updatedNode.attrs.status,
            updatedNode.attrs.checked,
          );
          applyVisualState(nextStatus);
          return true;
        },
      };
    };
  },

  addInputRules() {
    return [
      wrappingInputRule({
        find: TRI_STATE_TASK_ITEM_INPUT_RE,
        type: this.type,
        getAttributes: (match) => {
          const status = taskStatusFromMarker(match[2] ?? ' ');
          return { status, checked: status === 'done' };
        },
      }),
    ];
  },
});
