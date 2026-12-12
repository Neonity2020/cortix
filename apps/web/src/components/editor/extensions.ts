import { Extension, type AnyExtension } from '@tiptap/core';
import type { MarkdownExtensionOptions } from '@tiptap/markdown';
import { TableKit } from '@tiptap/extension-table';
import { Placeholder } from '@tiptap/extensions';
import { Markdown } from '@tiptap/markdown';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import { looksLikeMarkdown, maskCjkPunctuationForEmphasis } from '@cortix/core';
import {
  extractAttachmentFilesFromDataTransfer,
  isImageOnlyHtml,
  replaceBase64ImagesInHtml,
} from '@/lib/attachments';
import { AttachmentImage } from './AttachmentImageNode';
import { CodeBlockCopyExtension } from './CodeBlockCopyExtension';
import { CortixTaskItem, CortixTaskList } from './TriStateTaskList';

const PASTE_MARKDOWN_KEY = new PluginKey('cortixPasteMarkdown');
const PASTE_ATTACHMENT_KEY = new PluginKey('cortixPasteAttachment');

export interface AttachmentTransferCallbacks {
  onAttachmentFiles: (files: File[], insertAtPos?: number) => void;
  onHtmlBase64Error?: (err: unknown) => void;
}

/**
 * Intercepts attachment paste (screenshots, browser Copy Image, Finder file
 * copies of images or PDFs, and rich HTML containing inline
 * `data:image/...;base64,...` images) and drag-drop, persisting binary files
 * into the user's attachments directory and referencing them by clean
 * relative links (`attachments/<filename>`).
 */
function createPasteAndDropAttachmentsExtension(callbacks: AttachmentTransferCallbacks) {
  return Extension.create({
    name: 'cortixPasteAndDropAttachments',

    addProseMirrorPlugins() {
      const { editor } = this;
      return [
        new Plugin({
          key: PASTE_ATTACHMENT_KEY,
          props: {
            handlePaste(_view, event) {
              const clipboard = event.clipboardData;
              if (!clipboard) return false;

              const html = clipboard.getData('text/html') ?? '';
              const attachmentFiles = extractAttachmentFilesFromDataTransfer(clipboard);

              // 1. Direct file paste (screenshot, Copy Image, or Finder image/PDF copy)
              if (attachmentFiles.length > 0 && isImageOnlyHtml(html)) {
                event.preventDefault();
                callbacks.onAttachmentFiles(attachmentFiles);
                return true;
              }

              // 2. Rich HTML paste that embeds inline base64 images -> convert to attachment links
              if (html && html.includes('data:image/')) {
                event.preventDefault();
                void replaceBase64ImagesInHtml(html)
                  .then((rewritten) => {
                    if (rewritten !== null) {
                      editor.commands.insertContent(rewritten);
                    }
                  })
                  .catch((err) => {
                    callbacks.onHtmlBase64Error?.(err);
                  });
                return true;
              }

              return false;
            },

            handleDrop(view, event, _slice, moved) {
              if (moved) return false;
              const attachmentFiles = extractAttachmentFilesFromDataTransfer(event.dataTransfer);
              if (attachmentFiles.length === 0) return false;

              event.preventDefault();
              const coords = view.posAtCoords({
                left: event.clientX,
                top: event.clientY,
              });
              callbacks.onAttachmentFiles(attachmentFiles, coords?.pos);
              return true;
            },
          },
        }),
      ];
    },
  });
}

/**
 * Intercepts plain-text paste that looks like Markdown (when not inside a code block
 * or inline code mark and when no rich HTML payload is present) and inserts it as
 * parsed rich blocks via @tiptap/markdown.
 */
const PasteMarkdown = Extension.create({
  name: 'cortixPasteMarkdown',

  addProseMirrorPlugins() {
    const { editor } = this;
    return [
      new Plugin({
        key: PASTE_MARKDOWN_KEY,
        props: {
          handlePaste(_view, event) {
            const clipboard = event.clipboardData;
            if (!clipboard) return false;

            const html = clipboard.getData('text/html');
            if (html && html.trim().length > 0) {
              return false;
            }

            if (editor.isActive('codeBlock') || editor.isActive('code')) {
              return false;
            }

            const text = clipboard.getData('text/plain');
            if (!text || !looksLikeMarkdown(text)) {
              return false;
            }

            editor.commands.insertContent(text, { contentType: 'markdown' });
            return true;
          },
        },
      }),
    ];
  },
});

export function createMarkdownEditorExtensions(
  placeholderText: string,
  attachmentCallbacks: AttachmentTransferCallbacks,
): AnyExtension[] {
  return [
    StarterKit.configure({
      heading: {
        levels: [1, 2, 3],
      },
      // Standard Markdown has no native underline syntax; disabling avoids raw <u> tags.
      underline: false,
      link: {
        openOnClick: false,
        autolink: true,
        linkOnPaste: true,
        defaultProtocol: 'https',
        HTMLAttributes: {
          target: '_blank',
          rel: 'noopener noreferrer',
        },
      },
    }),
    CortixTaskList,
    CortixTaskItem.configure({
      nested: true,
    }),
    TableKit.configure({
      table: {
        resizable: false,
      },
    }),
    AttachmentImage,
    CodeBlockCopyExtension,
    Placeholder.configure({
      placeholder: placeholderText,
    }),
    Markdown.configure({
      indentation: {
        style: 'space',
        size: 2,
      },
      markedOptions: {
        gfm: true,
        breaks: false,
        // CommonMark flanking rules refuse to close emphasis when CJK
        // sentence punctuation sits directly against the closing `**`
        // with text after it (e.g. `**重点。**后续`) — normal Chinese
        // typesetting has no spaces there. Masking CJK punctuation in
        // marked's delimiter-matching copy fixes bold/italic rendering
        // without altering the stored Markdown. See @cortix/core.
        // Cast: marked's setOptions types hooks as a full Hooks class
        // instance, but its runtime only calls hooks?.emStrongMask and
        // tiptap-markdown forwards this object verbatim to setOptions.
        hooks: {
          emStrongMask(src: string) {
            return maskCjkPunctuationForEmphasis(src);
          },
        } as unknown as NonNullable<MarkdownExtensionOptions['markedOptions']>['hooks'],
      },
    }),
    createPasteAndDropAttachmentsExtension(attachmentCallbacks),
    PasteMarkdown,
  ];
}
