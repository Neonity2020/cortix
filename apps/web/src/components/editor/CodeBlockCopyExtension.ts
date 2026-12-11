import { Extension } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';

const CODE_BLOCK_COPY_KEY = new PluginKey('cortixCodeBlockCopy');

const COPY_ICON_SVG = [
  '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">',
  '<rect width="14" height="14" x="8" y="8" rx="2" ry="2" />',
  '<path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />',
  '</svg>',
].join('');

const CHECK_ICON_SVG = [
  '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">',
  '<path d="M20 6 9 17l-5-5" />',
  '</svg>',
].join('');

function isZhLocale(): boolean {
  return (
    typeof document !== 'undefined' &&
    document.documentElement.lang.toLowerCase().startsWith('zh')
  );
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }

  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}

/**
 * Enhances StarterKit's `codeBlock` node with a non-editable top header bar
 * containing the language badge and a one-click Copy button, while keeping
 * StarterKit's Markdown serialization, shortcuts, and input rules intact.
 */
export const CodeBlockCopyExtension = Extension.create({
  name: 'cortixCodeBlockCopy',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: CODE_BLOCK_COPY_KEY,
        props: {
          nodeViews: {
            codeBlock(initialNode) {
              let currentNode: ProseMirrorNode = initialNode;
              let resetTimer: ReturnType<typeof setTimeout> | null = null;
              let isCopied = false;

              const wrapper = document.createElement('div');
              wrapper.className = 'cortix-codeblock';

              const header = document.createElement('div');
              header.className = 'cortix-codeblock-header';
              header.contentEditable = 'false';

              const langBadge = document.createElement('span');
              langBadge.className = 'cortix-codeblock-lang';

              const copyBtn = document.createElement('button');
              copyBtn.type = 'button';
              copyBtn.className = 'cortix-codeblock-copy';
              copyBtn.setAttribute('tabindex', '-1');

              const pre = document.createElement('pre');
              const code = document.createElement('code');
              pre.append(code);

              header.append(langBadge, copyBtn);
              wrapper.append(header, pre);

              const renderCopyButton = (copied: boolean) => {
                isCopied = copied;
                const zh = isZhLocale();
                const label = copied
                  ? zh
                    ? '已复制'
                    : 'Copied'
                  : zh
                    ? '复制'
                    : 'Copy';
                const aria = copied
                  ? zh
                    ? '代码已复制'
                    : 'Code copied'
                  : zh
                    ? '复制代码'
                    : 'Copy code';

                copyBtn.dataset.copied = String(copied);
                copyBtn.setAttribute('aria-label', aria);
                copyBtn.setAttribute('title', aria);
                copyBtn.innerHTML = `${copied ? CHECK_ICON_SVG : COPY_ICON_SVG}<span>${label}</span>`;
              };

              const syncNodeAttrs = (node: ProseMirrorNode) => {
                const lang =
                  typeof node.attrs.language === 'string' && node.attrs.language.trim()
                    ? node.attrs.language.trim()
                    : '';
                wrapper.dataset.language = lang;
                langBadge.textContent = lang || 'code';
                code.className = lang ? `language-${lang}` : '';
              };

              syncNodeAttrs(currentNode);
              renderCopyButton(false);

              copyBtn.addEventListener('mousedown', (event) => {
                event.preventDefault();
                event.stopPropagation();
              });

              copyBtn.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();

                const text = currentNode.textContent;
                void copyTextToClipboard(text).then((ok) => {
                  if (!ok) return;
                  if (resetTimer !== null) {
                    clearTimeout(resetTimer);
                  }
                  renderCopyButton(true);
                  resetTimer = setTimeout(() => {
                    resetTimer = null;
                    renderCopyButton(false);
                  }, 1600);
                });
              });

              return {
                dom: wrapper,
                contentDOM: code,
                update(updatedNode) {
                  if (updatedNode.type !== currentNode.type) return false;
                  currentNode = updatedNode;
                  syncNodeAttrs(updatedNode);
                  if (!isCopied) {
                    renderCopyButton(false);
                  }
                  return true;
                },
                stopEvent(event) {
                  const target = event.target;
                  return target instanceof Node && header.contains(target);
                },
                ignoreMutation(mutation) {
                  if (mutation.type === 'selection') return false;
                  return (
                    mutation.target === header ||
                    header.contains(mutation.target)
                  );
                },
                destroy() {
                  if (resetTimer !== null) {
                    clearTimeout(resetTimer);
                    resetTimer = null;
                  }
                },
              };
            },
          },
        },
      }),
    ];
  },
});
