import { Image as ImageIcon, ImageOff, Trash2, Upload } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { useI18n, type TranslationKey } from '@/lib/i18n';
import {
  extractImageFilesFromDataTransfer,
  getAttachmentStorageVersion,
  resolveAttachmentUrl,
  saveImageAttachment,
  subscribeAttachmentStorage,
} from '@/lib/attachments';
import { extractAttachmentFilename, type PropertySchema } from '@cortix/core';
import type { PropertyEditorProps } from './TextCell';

/**
 * Resolves a stored image value (`attachments/<filename>` or an http(s) URL)
 * into a displayable URL, re-resolving whenever attachment storage changes
 * (e.g. the user connects a custom folder or grants permission).
 */
export function useResolvedImageUrl(src: string): string | null {
  const [url, setUrl] = useState<string | null>(null);
  const [storageVersion, setStorageVersion] = useState(() => getAttachmentStorageVersion());

  useEffect(
    () =>
      subscribeAttachmentStorage(() => {
        setStorageVersion(getAttachmentStorageVersion());
      }),
    [],
  );

  useEffect(() => {
    let alive = true;
    if (!src) {
      setUrl(null);
      return;
    }
    setUrl(null);
    void resolveAttachmentUrl(src).then((result) => {
      if (alive && result.status === 'ok') setUrl(result.url);
    });
    return () => {
      alive = false;
    };
  }, [src, storageVersion]);

  return url;
}

function errorMessageKey(error: unknown): TranslationKey {
  const message = error instanceof Error ? error.message : '';
  switch (message) {
    case 'IMAGE_TOO_LARGE':
      return 'cells.imageTooLarge';
    case 'EMPTY_IMAGE':
      return 'cells.imageEmpty';
    case 'UNSUPPORTED_IMAGE_TYPE':
      return 'cells.unsupportedImageType';
    default:
      return 'cells.uploadImage';
  }
}

export function ImageCell({
  value,
  mode,
  readOnly = false,
  onChange,
}: PropertyEditorProps<PropertySchema<'image'>>) {
  const { t } = useI18n();
  const strValue = typeof value === 'string' ? value : '';
  const resolvedUrl = useResolvedImageUrl(strValue);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hoverRef = useRef(false);
  const [uploading, setUploading] = useState(false);
  const [errorKey, setErrorKey] = useState<TranslationKey | null>(null);
  const [dragging, setDragging] = useState(false);

  const filename = strValue ? (extractAttachmentFilename(strValue) ?? strValue) : '';

  const uploadFile = useCallback(
    async (file: File | Blob) => {
      setUploading(true);
      setErrorKey(null);
      try {
        const saved = await saveImageAttachment(file);
        onChange(saved.relativePath);
      } catch (err) {
        setErrorKey(errorMessageKey(err));
      } finally {
        setUploading(false);
      }
    },
    [onChange],
  );

  // Paste an image straight from the clipboard while hovering this field
  // (or when the field itself has keyboard focus). Pastes aimed at text
  // inputs or the markdown editor are left untouched, as is any paste the
  // editor has already handled.
  useEffect(() => {
    if (readOnly) return;
    const onDocumentPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented || uploading) return;
      const activeElement = document.activeElement;
      const targeted =
        hoverRef.current ||
        (activeElement !== null && (containerRef.current?.contains(activeElement) ?? false));
      if (!targeted) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.isContentEditable ||
          target.closest?.('[contenteditable]') ||
          /^(INPUT|TEXTAREA)$/.test(target.tagName))
      ) {
        return;
      }
      const files = extractImageFilesFromDataTransfer(e.clipboardData);
      if (files.length === 0) return;
      e.preventDefault();
      void uploadFile(files[0]!);
    };
    document.addEventListener('paste', onDocumentPaste);
    return () => document.removeEventListener('paste', onDocumentPaste);
  }, [readOnly, uploading, uploadFile]);

  const handleMouseEnter = () => {
    hoverRef.current = true;
  };

  const handleMouseLeave = () => {
    hoverRef.current = false;
  };

  const openPicker = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (uploading) return;
    fileInputRef.current?.click();
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset so selecting the same file again still fires a change event.
    e.target.value = '';
    if (file) void uploadFile(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    if (readOnly || uploading) return;
    const file = Array.from(e.dataTransfer.files).find((f) => f.type.startsWith('image/'));
    if (file) void uploadFile(file);
  };

  const fileInput = (
    <input
      ref={fileInputRef}
      type="file"
      accept="image/*"
      className="hidden"
      aria-label={t('cells.uploadImage')}
      onChange={handleFileInputChange}
    />
  );

  const missingPreview = (className?: string) => (
    <span
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-md border border-dashed border-[#D8D3C8] bg-[#FAF9F7] text-[#A8A296] dark:border-[#3A3731] dark:bg-[#23221E] dark:text-[#6B675E]',
        className,
      )}
      title={filename || t('cells.imageMissing')}
    >
      <ImageOff size={14} className="shrink-0" />
      <span className="max-w-full truncate px-1 text-[10px]">{filename || '—'}</span>
    </span>
  );

  if (readOnly) {
    if (!strValue) {
      return <span className="text-xs text-[#A8A296] dark:text-[#6B675E]">—</span>;
    }
    if (!resolvedUrl) {
      return missingPreview(mode === 'field' ? 'h-24 w-36' : 'h-9 w-14');
    }
    return (
      <img
        src={resolvedUrl}
        alt={filename}
        title={filename}
        className={cn(
          'rounded-md border border-[#E7E5E0] object-cover dark:border-[#3A3731]',
          mode === 'field' ? 'h-24 w-36' : 'h-9 w-14',
        )}
      />
    );
  }

  if (mode === 'field') {
    return (
      <div className="flex flex-col gap-1.5">
        <div
          ref={containerRef}
          tabIndex={0}
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
          className={cn(
            'flex flex-wrap items-start gap-2 rounded-lg border border-dashed p-2 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18]/25 dark:focus-visible:ring-[#F2F0EB]/30',
            dragging
              ? 'border-[#1C1B18] bg-[#F2EFE9] dark:border-[#F2F0EB] dark:bg-[#2E2C27]'
              : 'border-[#E7E5E0] dark:border-[#35332D]',
          )}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
        >
          {strValue ? (
            resolvedUrl ? (
              <img
                src={resolvedUrl}
                alt={filename}
                title={filename}
                className="h-28 w-auto max-w-56 rounded-md border border-[#E7E5E0] object-contain dark:border-[#3A3731]"
              />
            ) : (
              missingPreview('h-28 w-44')
            )
          ) : (
            <span className="flex h-28 w-44 items-center justify-center rounded-md bg-[#FAF9F7] text-[#A8A296] dark:bg-[#23221E] dark:text-[#6B675E]">
              <ImageIcon size={22} />
            </span>
          )}
          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              onClick={openPicker}
              disabled={uploading}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E7E5E0] bg-white px-2 py-1 text-xs font-medium text-[#1C1B18] transition hover:bg-[#F2EFE9] disabled:opacity-50 dark:border-[#35332D] dark:bg-[#23221E] dark:text-[#F2F0EB] dark:hover:bg-[#2E2C27]"
            >
              <Upload size={12} />
              {uploading
                ? t('cells.uploadingImage')
                : strValue
                  ? t('cells.replaceImage')
                  : t('cells.uploadImage')}
            </button>
            {strValue && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onChange(null);
                }}
                disabled={uploading}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-red-600 transition hover:bg-red-50 disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-950/40"
              >
                <Trash2 size={12} />
                {t('cells.removeImage')}
              </button>
            )}
            <span className="text-[11px] text-[#A8A296] dark:text-[#6B675E]">
              {t('cells.dropImageHint')}
            </span>
          </div>
        </div>
        {errorKey && (
          <span className="text-[10px] font-medium text-red-600 dark:text-red-400">
            {t(errorKey)}
          </span>
        )}
        {fileInput}
      </div>
    );
  }

  // Table cell mode
  if (!strValue) {
    return (
      <div
        ref={containerRef}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        className="flex h-full items-center"
        onDrop={handleDrop}
      >
        <button
          type="button"
          onClick={openPicker}
          disabled={uploading}
          className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-xs text-[#A8A296] transition hover:bg-[#F2EFE9]/70 hover:text-[#6E6A61] disabled:opacity-50 dark:text-[#6B675E] dark:hover:bg-[#2C2A25]/70 dark:hover:text-[#A39E93]"
          title={t('cells.uploadImage')}
        >
          <Upload size={12} />
          <span>{uploading ? t('cells.uploadingImage') : t('cells.uploadImage')}</span>
        </button>
        {errorKey && (
          <span className="ml-1 text-[10px] font-medium text-red-600 dark:text-red-400">
            {t(errorKey)}
          </span>
        )}
        {fileInput}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className="group/image flex h-full items-center gap-1"
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
    >
      {resolvedUrl ? (
        <img
          src={resolvedUrl}
          alt={filename}
          title={filename}
          className="h-9 w-14 shrink-0 rounded border border-[#E7E5E0] object-cover dark:border-[#3A3731]"
        />
      ) : (
        missingPreview('h-9 w-14 shrink-0')
      )}
      <div className="flex shrink-0 items-center">
        <button
          type="button"
          onClick={openPicker}
          disabled={uploading}
          className="rounded p-1 text-[#8C877C] transition hover:bg-[#E7E5E0] disabled:opacity-50 max-md:inline-flex md:opacity-0 md:group-hover/image:opacity-100 dark:text-[#9E998E] dark:hover:bg-[#35332D]"
          title={t('cells.replaceImage')}
          aria-label={t('cells.replaceImage')}
        >
          <Upload size={11} />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onChange(null);
          }}
          disabled={uploading}
          className="rounded p-1 text-[#8C877C] transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50 max-md:inline-flex md:opacity-0 md:group-hover/image:opacity-100 dark:text-[#9E998E] dark:hover:bg-red-950/40 dark:hover:text-red-400"
          title={t('cells.removeImage')}
          aria-label={t('cells.removeImage')}
        >
          <Trash2 size={11} />
        </button>
      </div>
      {errorKey && (
        <span className="text-[10px] font-medium text-red-600 dark:text-red-400">
          {t(errorKey)}
        </span>
      )}
      {fileInput}
    </div>
  );
}
