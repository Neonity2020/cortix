import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import {
  Check,
  Copy,
  ExternalLink,
  FolderLock,
  ImageOff,
  Loader2,
  Trash2,
} from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { isAttachmentLink } from '@cortix/core';
import {
  getAttachmentStorageVersion,
  requestCustomDirectoryPermission,
  resolveAttachmentUrl,
  subscribeAttachmentStorage,
  type ResolvedAttachmentResult,
} from '@/lib/attachments';
import { cn } from '@/lib/cn';
import { useI18n } from '@/lib/i18n';

export function AttachmentImageView({
  node,
  selected,
  deleteNode,
}: NodeViewProps) {
  const { t } = useI18n();
  const src = typeof node.attrs.src === 'string' ? node.attrs.src : '';
  const alt = typeof node.attrs.alt === 'string' ? node.attrs.alt : '';
  const title = typeof node.attrs.title === 'string' ? node.attrs.title : '';

  const storageVersion = useSyncExternalStore(
    subscribeAttachmentStorage,
    getAttachmentStorageVersion,
    getAttachmentStorageVersion,
  );

  const [resolved, setResolved] = useState<ResolvedAttachmentResult | null>(null);
  const [imgError, setImgError] = useState(false);
  const [copied, setCopied] = useState(false);
  const [authorizing, setAuthorizing] = useState(false);

  useEffect(() => {
    let active = true;
    setImgError(false);

    if (!src) {
      setResolved({ status: 'missing' });
      return () => {
        active = false;
      };
    }

    void resolveAttachmentUrl(src).then((res) => {
      if (!active) return;
      setResolved(res);
    });

    return () => {
      active = false;
    };
  }, [src, storageVersion]);

  const handleCopyPath = async () => {
    if (!src) return;
    try {
      await navigator.clipboard.writeText(src);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard write errors
    }
  };

  const handleAuthorize = async () => {
    if (authorizing) return;
    setAuthorizing(true);
    try {
      await requestCustomDirectoryPermission();
    } finally {
      setAuthorizing(false);
    }
  };

  const isLocalAttachment = isAttachmentLink(src);

  return (
    <NodeViewWrapper
      as="figure"
      className={cn(
        'group/img relative my-3 flex flex-col items-start rounded-xl transition',
        selected && 'ring-2 ring-amber-500/70 ring-offset-2 ring-offset-white dark:ring-offset-[#1C1B18]',
      )}
      data-drag-handle=""
      contentEditable={false}
    >
      {resolved === null ? (
        <div className="flex h-36 w-full max-w-md items-center justify-center gap-2 rounded-xl border border-[#E7E5E0] bg-[#FAF9F7] text-xs text-[#8C877C] dark:border-[#312F2A] dark:bg-[#21201C] dark:text-[#9E998E]">
          <Loader2 size={14} className="animate-spin" />
          <span>{t('editor.image.loading')}</span>
        </div>
      ) : resolved.status === 'needs-permission' ? (
        <div className="flex w-full max-w-md flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
          <div className="flex min-w-0 items-center gap-2">
            <FolderLock size={15} className="shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="min-w-0">
              <div className="font-medium">{t('editor.image.permissionNeeded')}</div>
              <div className="truncate font-mono text-[11px] opacity-80">
                {resolved.folderName}/{src}
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={authorizing}
            onClick={() => void handleAuthorize()}
            className="shrink-0 rounded-lg bg-[#1C1B18] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#33312C] disabled:opacity-50 dark:bg-[#F2F0EB] dark:text-[#1C1B18] dark:hover:bg-[#E0DDD6]"
          >
            {t('editor.image.authorizeFolder')}
          </button>
        </div>
      ) : resolved.status === 'missing' || imgError ? (
        <div className="flex w-full max-w-md items-center justify-between gap-3 rounded-xl border border-[#E7E5E0] bg-[#FAF9F7] px-3.5 py-3 text-xs text-[#6E6A61] dark:border-[#312F2A] dark:bg-[#21201C] dark:text-[#A39E93]">
          <div className="flex min-w-0 items-center gap-2">
            <ImageOff size={15} className="shrink-0 text-[#8C877C]" />
            <div className="min-w-0">
              <div className="font-medium text-[#1C1B18] dark:text-[#F2F0EB]">
                {t('editor.image.notFound')}
              </div>
              <div className="truncate font-mono text-[11px] text-[#8C877C]">{src}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={deleteNode}
            title={t('editor.image.delete')}
            className="shrink-0 rounded-md p-1.5 text-[#8C877C] hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-400"
          >
            <Trash2 size={14} />
          </button>
        </div>
      ) : (
        <div className="relative inline-block max-w-full overflow-hidden rounded-xl border border-[#E7E5E0] bg-[#FAF9F7] dark:border-[#312F2A] dark:bg-[#21201C]">
          <img
            src={resolved.url}
            alt={alt}
            title={title || alt || src}
            draggable={false}
            onError={() => setImgError(true)}
            className="block max-h-[480px] max-w-full rounded-xl object-contain"
          />

          {/* Hover action overlay */}
          <div className="pointer-events-none absolute top-2 right-2 flex items-center gap-1 rounded-lg border border-[#E7E5E0]/90 bg-white/90 p-1 opacity-0 shadow-sm backdrop-blur-xs transition group-hover/img:pointer-events-auto group-hover/img:opacity-100 dark:border-[#3A3731] dark:bg-[#23221E]/90">
            <a
              href={resolved.url}
              target="_blank"
              rel="noopener noreferrer"
              title={t('editor.image.openFull')}
              className="inline-flex h-6 w-6 items-center justify-center rounded text-[#6E6A61] hover:bg-[#EFECE6] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:bg-[#32302A] dark:hover:text-[#F2F0EB]"
            >
              <ExternalLink size={12} />
            </a>
            <button
              type="button"
              onClick={() => void handleCopyPath()}
              title={t('editor.image.copyLink')}
              className="inline-flex h-6 w-6 items-center justify-center rounded text-[#6E6A61] hover:bg-[#EFECE6] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:bg-[#32302A] dark:hover:text-[#F2F0EB]"
            >
              {copied ? <Check size={12} className="text-emerald-600 dark:text-emerald-400" /> : <Copy size={12} />}
            </button>
            <button
              type="button"
              onClick={deleteNode}
              title={t('editor.image.delete')}
              className="inline-flex h-6 w-6 items-center justify-center rounded text-[#6E6A61] hover:bg-red-50 hover:text-red-600 dark:text-[#A39E93] dark:hover:bg-red-950/50 dark:hover:text-red-400"
            >
              <Trash2 size={12} />
            </button>
          </div>
        </div>
      )}

      {isLocalAttachment && (
        <figcaption className="mt-1 max-w-full truncate font-mono text-[11px] text-[#8C877C] dark:text-[#7D786E]">
          {src}
        </figcaption>
      )}
    </NodeViewWrapper>
  );
}
