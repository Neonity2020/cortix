import { Node, mergeAttributes } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { isBase64ImageDataUrl, normalizeAttachmentPath } from '@cortix/core';
import { AttachmentImageView } from './AttachmentImageView';

export interface SetImageOptions {
  src: string;
  alt?: string;
  title?: string;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    image: {
      /**
       * Inserts an image block referencing a saved attachment link or external URL.
       * Inline base64 `data:` URIs are strictly rejected.
       */
      setImage: (options: SetImageOptions) => ReturnType;
    };
  }
}

function sanitizeImageSrc(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Never store inline base64 data URIs in the document
  if (isBase64ImageDataUrl(trimmed) || /^data:/i.test(trimmed)) {
    return null;
  }
  const normalizedAttachment = normalizeAttachmentPath(trimmed);
  if (normalizedAttachment) {
    return normalizedAttachment;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export const AttachmentImage = Node.create({
  name: 'image',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      src: {
        default: null,
      },
      alt: {
        default: '',
      },
      title: {
        default: null,
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'img[src]',
        getAttrs: (element) => {
          if (!(element instanceof HTMLElement)) return false;
          const src = sanitizeImageSrc(element.getAttribute('src'));
          if (!src) return false;
          return {
            src,
            alt: element.getAttribute('alt') ?? '',
            title: element.getAttribute('title'),
          };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return ['img', mergeAttributes(HTMLAttributes)];
  },

  markdownTokenName: 'image',

  parseMarkdown: (token, helpers) => {
    const src = sanitizeImageSrc(token.href);
    if (!src) return [];
    return helpers.createNode('image', {
      src,
      alt: typeof token.text === 'string' ? token.text : '',
      title: typeof token.title === 'string' ? token.title : null,
    });
  },

  renderMarkdown: (node) => {
    const src = sanitizeImageSrc(node.attrs?.src);
    if (!src) return '';
    const alt = typeof node.attrs?.alt === 'string' ? node.attrs.alt : '';
    const title = typeof node.attrs?.title === 'string' ? node.attrs.title : '';
    const escapedAlt = alt.replace(/([[\]])/g, '\\$1');
    if (title) {
      const escapedTitle = title.replace(/"/g, '\\"');
      return `![${escapedAlt}](${src} "${escapedTitle}")`;
    }
    return `![${escapedAlt}](${src})`;
  },

  addCommands() {
    return {
      setImage:
        (options) =>
        ({ commands }) => {
          const src = sanitizeImageSrc(options.src);
          if (!src) return false;
          return commands.insertContent({
            type: this.name,
            attrs: {
              src,
              alt: options.alt ?? '',
              title: options.title ?? null,
            },
          });
        },
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(AttachmentImageView);
  },
});
