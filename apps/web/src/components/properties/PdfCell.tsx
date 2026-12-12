import { ExternalLink, FileText, FileWarning, Trash2, Upload } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { useI18n, type TranslationKey } from '@/lib/i18n';
import {
  extractPdfFilesFromDataTransfer,
  getAttachmentStorageVersion,
  requestCustomDirectoryPermission,
  resolveAttachmentUrl,
  savePdfAttachment,
  subscribeAttachmentStorage,
} from '@/lib/attachments';
import {
  extractAttachmentFilename,
  formatUrlDisplay,
  type PropertySchema,
} from '@cortix/core';
import type { PropertyEditorProps } from './TextCell';

type PdfResolveState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ok'; url: string }
  | { status: 'needs-permission'; folderName: string }
  | { status: 'missing' };

/**
 * Resolves a stored PDF value (`attachments/<filename>.pdf` or an http(s) URL)
 * into a displayable/openable URL, re-resolving whenever attachment storage changes.
 */
function useResolvedPdfAttachment(src: string): PdfResolveState {
  const [state, setState] = useState<PdfResolveState>(
    src ? { status: 'loading' } : { status: 'idle' },
  );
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
      setState({ status: 'idle' });
      return;
    }
    setState({ status: 'loading' });
    void resolveAttachmentUrl(src).then((result) => {
      if (!alive) return;
      if (result.status === 'ok') {
        setState({ status: 'ok', url: result.url });
      } else if (result.status === 'needs-permission') {
        setState({ status: 'needs-permission', folderName: result.folderName });
      } else {
        setState({ status: 'missing' });
      }
    });
    return () => {
      alive = false;
    };
  }, [src, storageVersion]);

  return state;
}

function pdfErrorMessageKey(error: unknown): TranslationKey {
  const message = error instanceof Error ? error.message : '';
  switch (message) {
    case 'PDF_TOO_LARGE':
      return 'cells.pdfTooLarge';
    case 'EMPTY_PDF':
      return 'cells.pdfEmpty';
    case 'UNSUPPORTED_PDF_TYPE':
      return 'cells.unsupportedPdfType';
    default:
      return 'cells.uploadPdf';
  }
}

export function PdfCell({
  value,
  mode,
  readOnly = false,
  onChange,
}: PropertyEditorProps<PropertySchema<'pdf'>>) {
  const { t } = useI18n();
  const strValue = typeof value === 'string' ? value : '';
  const resolved = useResolvedPdfAttachment(strValue);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hoverRef = useRef(false);
  const [uploading, setUploading] = useState(false);
  const [errorKey, setErrorKey] = useState<TranslationKey | null>(null);
  const [dragging, setDragging] = useState(false);

  const displayLabel = strValue
    ? (extractAttachmentFilename(strValue) ?? formatUrlDisplay(strValue))
    : '';

  const uploadFile = useCallback(
    async (file: File | Blob) => {
      setUploading(true);
      setErrorKey(null);
      try {
        const saved = await savePdfAttachment(file);
        onChange(saved.relativePath);
      } catch (err) {
        setErrorKey(pdfErrorMessageKey(err));
      } finally {
        setUploading(false);
      }
    },
    [onChange],
  );

  // Paste a PDF file straight from the clipboard while hovering this field
  // (or when the field itself has keyboard focus). Pastes aimed at text
  // inputs or the markdown editor are left untouched.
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
      const files = extractPdfFilesFromDataTransfer(e.clipboardData);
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
    const pdfs = extractPdfFilesFromDataTransfer(e.dataTransfer);
    if (pdfs.length > 0) {
      void uploadFile(pdfs[0]!);
    } else if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      setErrorKey('cells.unsupportedPdfType');
    }
  };

  const fileInput = (
    <input
      ref={fileInputRef}
      type="file"
      accept="application/pdf,.pdf"
      className="hidden"
      aria-label={t('cells.uploadPdf')}
      onChange={handleFileInputChange}
    />
  );

  const missingBadge = (compact = false) => (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1 rounded-md border border-dashed border-[#D8D3C8] bg-[#FAF9F7] px-1.5 py-0.5 text-[11px] text-[#A8A296] dark:border-[#3A3731] dark:bg-[#23221E] dark:text-[#6B675E]',
        compact && 'text-[10px]',
      )}
      title={
        resolved.status === 'needs-permission'
          ? t('cells.pdfUnlockFolder', { folder: resolved.folderName })
          : displayLabel || t('cells.pdfMissing')
      }
    >
      <FileWarning size={12} className="shrink-0" />
      <span className="truncate">{displayLabel || t('cells.pdfMissing')}</span>
    </span>
  );

  if (readOnly) {
    if (!strValue) {
      return <span className="text-xs text-[#A8A296] dark:text-[#6B675E]">—</span>;
    }
    if (resolved.status === 'loading') {
      return (
        <span className="inline-flex max-w-full items-center gap-1 rounded-md bg-[#F2EFE9] px-1.5 py-0.5 text-[11px] font-medium text-[#6E6A61] dark:bg-[#2C2A25] dark:text-[#A39E93]">
          <FileText size={11} className="shrink-0" />
          <span className="truncate">{displayLabel}</span>
        </span>
      );
    }
    if (resolved.status !== 'ok') {
      return missingBadge(true);
    }
    return (
      <a
        href={resolved.url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        className="inline-flex max-w-full items-center gap-1 rounded-md bg-rose-50/90 px-1.5 py-0.5 text-[11px] font-medium text-rose-700 hover:bg-rose-100 hover:underline dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-950/80"
        title={displayLabel}
      >
        <FileText size={11} className="shrink-0" />
        <span className="truncate">{displayLabel}</span>
        <ExternalLink size={10} className="shrink-0 opacity-70" />
      </a>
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
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={cn(
            'flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed px-2.5 py-2 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18]/25 dark:focus-visible:ring-[#F2F0EB]/30',
            dragging
              ? 'border-[#1C1B18] bg-[#F2EFE9] dark:border-[#F2F0EB] dark:bg-[#2E2C27]'
              : 'border-[#E7E5E0] dark:border-[#35332D]',
          )}
        >
          {strValue ? (
            <>
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                  <FileText size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  {resolved.status === 'ok' ? (
                    <a
                      href={resolved.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex max-w-full items-center gap-1 text-xs font-medium text-rose-700 hover:underline dark:text-rose-300"
                      title={displayLabel}
                    >
                      <span className="truncate">{displayLabel}</span>
                      <ExternalLink size={11} className="shrink-0 opacity-70" />
                    </a>
                  ) : (
                    <div
                      className="truncate text-xs font-medium text-[#4A4740] dark:text-[#C5C0B6]"
                      title={displayLabel}
                    >
                      {displayLabel}
                    </div>
                  )}
                  {resolved.status === 'needs-permission' && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void requestCustomDirectoryPermission();
                      }}
                      className="mt-0.5 block text-[11px] font-medium text-amber-700 hover:underline dark:text-amber-300"
                    >
                      {t('cells.pdfUnlockFolder', { folder: resolved.folderName })}
                    </button>
                  )}
                  {resolved.status === 'missing' && (
                    <div className="mt-0.5 text-[11px] text-[#A8A296] dark:text-[#6B675E]">
                      {t('cells.pdfMissing')}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                {resolved.status === 'ok' && (
                  <a
                    href={resolved.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E7E5E0] bg-white px-2 py-1 text-xs font-medium text-[#1C1B18] transition hover:bg-[#F2EFE9] dark:border-[#35332D] dark:bg-[#23221E] dark:text-[#F2F0EB] dark:hover:bg-[#2E2C27]"
                    title={t('cells.openPdf')}
                  >
                    <ExternalLink size={12} />
                    <span>{t('cells.openPdf')}</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={openPicker}
                  disabled={uploading}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E7E5E0] bg-white px-2 py-1 text-xs font-medium text-[#1C1B18] transition hover:bg-[#F2EFE9] disabled:opacity-50 dark:border-[#35332D] dark:bg-[#23221E] dark:text-[#F2F0EB] dark:hover:bg-[#2E2C27]"
                >
                  <Upload size={12} />
                  <span>{uploading ? t('cells.uploadingPdf') : t('cells.replacePdf')}</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setErrorKey(null);
                    onChange(null);
                  }}
                  disabled={uploading}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-red-600 transition hover:bg-red-50 disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-950/40"
                  title={t('cells.removePdf')}
                >
                  <Trash2 size={12} />
                  <span>{t('cells.removePdf')}</span>
                </button>
              </div>
            </>
          ) : (
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={openPicker}
                disabled={uploading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E5E0] bg-white px-2.5 py-1 text-xs font-medium text-[#1C1B18] transition hover:bg-[#F2EFE9] disabled:opacity-50 dark:border-[#35332D] dark:bg-[#23221E] dark:text-[#F2F0EB] dark:hover:bg-[#2E2C27]"
              >
                <Upload size={12} />
                <span>{uploading ? t('cells.uploadingPdf') : t('cells.uploadPdf')}</span>
              </button>
              <span className="text-[11px] text-[#A8A296] dark:text-[#6B675E]">
                {t('cells.dropPdfHint')}
              </span>
            </div>
          )}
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
        tabIndex={0}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={cn(
          'flex h-full items-center px-1',
          dragging && 'bg-[#F2EFE9]/80 dark:bg-[#2E2C27]/80',
        )}
      >
        <button
          type="button"
          onClick={openPicker}
          disabled={uploading}
          className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-xs text-[#A8A296] transition hover:bg-[#F2EFE9]/70 hover:text-[#6E6A61] disabled:opacity-50 dark:text-[#6B675E] dark:hover:bg-[#2C2A25]/70 dark:hover:text-[#A39E93]"
          title={t('cells.uploadPdf')}
        >
          <Upload size={12} />
          <span>{uploading ? t('cells.uploadingPdf') : t('cells.uploadPdf')}</span>
        </button>
        {errorKey && (
          <span className="ml-1 truncate text-[10px] font-medium text-red-600 dark:text-red-400">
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
      tabIndex={0}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
      className="group/pdf flex h-full items-center justify-between gap-1 px-1.5"
    >
      <div className="min-w-0 flex-1">
        {resolved.status === 'ok' ? (
          <a
            href={resolved.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex max-w-full items-center gap-1 text-[13px] font-medium text-rose-700 hover:underline dark:text-rose-300"
            title={displayLabel}
          >
            <FileText size={12} className="shrink-0" />
            <span className="truncate">{displayLabel}</span>
            <ExternalLink size={10} className="shrink-0 opacity-70" />
          </a>
        ) : resolved.status === 'loading' ? (
          <span className="inline-flex max-w-full items-center gap-1 text-[13px] text-[#6E6A61] dark:text-[#A39E93]">
            <FileText size={12} className="shrink-0" />
            <span className="truncate">{displayLabel}</span>
          </span>
        ) : (
          missingBadge(true)
        )}
      </div>

      <div className="flex shrink-0 items-center">
        <button
          type="button"
          onClick={openPicker}
          disabled={uploading}
          className="rounded p-1 text-[#8C877C] transition hover:bg-[#E7E5E0] disabled:opacity-50 max-md:inline-flex md:opacity-0 md:group-hover/pdf:opacity-100 dark:text-[#9E998E] dark:hover:bg-[#35332D]"
          title={t('cells.replacePdf')}
          aria-label={t('cells.replacePdf')}
        >
          <Upload size={11} />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setErrorKey(null);
            onChange(null);
          }}
          disabled={uploading}
          className="rounded p-1 text-[#8C877C] transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50 max-md:inline-flex md:opacity-0 md:group-hover/pdf:opacity-100 dark:text-[#9E998E] dark:hover:bg-red-950/40 dark:hover:text-red-400"
          title={t('cells.removePdf')}
          aria-label={t('cells.removePdf')}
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
