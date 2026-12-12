import {
  ATTACHMENT_LINK_PREFIX,
  MAX_ATTACHMENT_BYTES,
  attachmentKindForFile,
  buildAttachmentFilename,
  deriveImageAltText,
  extractAttachmentFilename,
  isAttachmentLink,
  mimeTypeForAttachmentFilename,
  normalizeAttachmentPath,
  parseBase64ImageDataUrl,
  generateId,
} from '@cortix/core';

export type AttachmentBackendKind =
  | 'custom-folder'
  | 'user-dir'
  | 'opfs'
  | 'indexeddb';

export type DirectoryPermissionState = 'granted' | 'prompt' | 'denied';

export interface AttachmentStorageStatus {
  activeBackend: AttachmentBackendKind;
  locationLabel: string;
  canPickCustomFolder: boolean;
  customFolderName: string | null;
  customFolderPermission: DirectoryPermissionState | null;
  localBridgeAvailable: boolean;
  localBridgeDisplayDir: string | null;
}

export interface SavedAttachment {
  /** Relative Markdown link, e.g. `attachments/20260417-120000-shot-abcd1234.png` */
  relativePath: string;
  filename: string;
  alt: string;
  mimeType: string;
  size: number;
  backend: AttachmentBackendKind;
  locationLabel: string;
  /** Ready-to-render URL (`blob:` or `/attachments/...`) for immediate display */
  previewUrl: string;
}

export type ResolvedAttachmentResult =
  | { status: 'ok'; url: string }
  | { status: 'needs-permission'; folderName: string }
  | { status: 'missing' };

// Minimal File System Access API extensions (not always in standard TS lib.dom)
interface PermissionDescriptorLike {
  mode?: 'read' | 'readwrite';
}

interface DirectoryHandleWithPermission extends FileSystemDirectoryHandle {
  queryPermission?: (desc?: PermissionDescriptorLike) => Promise<DirectoryPermissionState>;
  requestPermission?: (desc?: PermissionDescriptorLike) => Promise<DirectoryPermissionState>;
}

interface WindowWithDirectoryPicker extends Window {
  showDirectoryPicker?: (options?: {
    id?: string;
    mode?: 'read' | 'readwrite';
    startIn?: string;
  }) => Promise<DirectoryHandleWithPermission>;
}

const IDB_NAME = 'cortix-attachments-v1';
const IDB_VERSION = 1;
const STORE_HANDLES = 'handles';
const STORE_BLOBS = 'blobs';
const CUSTOM_DIR_KEY = 'custom-root-dir';
const ATTACHMENTS_SUBDIR = 'attachments';

interface LocalBridgeProbe {
  available: boolean;
  dir: string | null;
  displayDir: string | null;
}

let bridgeProbePromise: Promise<LocalBridgeProbe> | null = null;
let cachedCustomDirHandle: DirectoryHandleWithPermission | null | undefined = undefined;
const objectUrlCache = new Map<string, string>();
const listeners = new Set<() => void>();
let storageVersion = 0;

function notifyStorageChanged(): void {
  storageVersion += 1;
  for (const listener of listeners) {
    listener();
  }
}

export function getAttachmentStorageVersion(): number {
  return storageVersion;
}

export function subscribeAttachmentStorage(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function supportsCustomFolderPicker(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as WindowWithDirectoryPicker).showDirectoryPicker === 'function'
  );
}

// ---------------------------------------------------------------------------
// IndexedDB helpers (persists custom directory handle & fallback blobs)
// ---------------------------------------------------------------------------

function openAttachmentsIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_HANDLES)) {
          db.createObjectStore(STORE_HANDLES);
        }
        if (!db.objectStoreNames.contains(STORE_BLOBS)) {
          db.createObjectStore(STORE_BLOBS);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  const db = await openAttachmentsIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet(storeName: string, key: string, value: unknown): Promise<void> {
  const db = await openAttachmentsIdb();
  if (!db) return;
  await new Promise<void>((resolve, reject) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
    } catch (err) {
      reject(err);
    }
  });
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  const db = await openAttachmentsIdb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

// ---------------------------------------------------------------------------
// Tier 1: User-selected local folder (File System Access API)
// ---------------------------------------------------------------------------

async function getStoredCustomDirHandle(): Promise<DirectoryHandleWithPermission | null> {
  if (cachedCustomDirHandle !== undefined) {
    return cachedCustomDirHandle;
  }
  const handle = await idbGet<DirectoryHandleWithPermission>(STORE_HANDLES, CUSTOM_DIR_KEY);
  cachedCustomDirHandle = handle ?? null;
  return cachedCustomDirHandle;
}

async function queryDirPermission(
  handle: DirectoryHandleWithPermission,
  mode: 'read' | 'readwrite',
): Promise<DirectoryPermissionState> {
  if (typeof handle.queryPermission === 'function') {
    try {
      return await handle.queryPermission({ mode });
    } catch {
      return 'prompt';
    }
  }
  return 'granted';
}

export async function pickCustomAttachmentsDirectory(): Promise<AttachmentStorageStatus | null> {
  const picker = (window as WindowWithDirectoryPicker).showDirectoryPicker;
  if (typeof picker !== 'function') {
    throw new Error('UNSUPPORTED_DIRECTORY_PICKER');
  }

  try {
    const handle = await picker({
      id: 'cortix-attachments',
      mode: 'readwrite',
    });
    // Ensure the `attachments` subdirectory exists right away
    await handle.getDirectoryHandle(ATTACHMENTS_SUBDIR, { create: true });
    cachedCustomDirHandle = handle;
    await idbSet(STORE_HANDLES, CUSTOM_DIR_KEY, handle);
    notifyStorageChanged();
    return getAttachmentStorageStatus();
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return null;
    }
    throw err;
  }
}

export async function requestCustomDirectoryPermission(): Promise<boolean> {
  const handle = await getStoredCustomDirHandle();
  if (!handle) return false;

  if (typeof handle.requestPermission === 'function') {
    try {
      const result = await handle.requestPermission({ mode: 'readwrite' });
      if (result === 'granted') {
        notifyStorageChanged();
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }
  return true;
}

export async function clearCustomAttachmentsDirectory(): Promise<AttachmentStorageStatus> {
  cachedCustomDirHandle = null;
  await idbDelete(STORE_HANDLES, CUSTOM_DIR_KEY);
  notifyStorageChanged();
  return getAttachmentStorageStatus();
}

async function writeToDirectoryHandle(
  rootHandle: DirectoryHandleWithPermission,
  filename: string,
  blob: Blob,
): Promise<void> {
  const attachmentsDir = await rootHandle.getDirectoryHandle(ATTACHMENTS_SUBDIR, {
    create: true,
  });
  const fileHandle = await attachmentsDir.getFileHandle(filename, {
    create: true,
  });
  const writable = await fileHandle.createWritable();
  try {
    await writable.write(blob);
  } finally {
    await writable.close();
  }
}

async function readFromDirectoryHandle(
  rootHandle: DirectoryHandleWithPermission,
  filename: string,
): Promise<File | null> {
  try {
    const attachmentsDir = await rootHandle.getDirectoryHandle(ATTACHMENTS_SUBDIR);
    const fileHandle = await attachmentsDir.getFileHandle(filename);
    return await fileHandle.getFile();
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Tier 2: Local user-directory Vite bridge (~/.cortix/attachments)
// ---------------------------------------------------------------------------

export async function probeLocalAttachmentBridge(): Promise<LocalBridgeProbe> {
  if (bridgeProbePromise) return bridgeProbePromise;

  bridgeProbePromise = (async () => {
    if (typeof fetch === 'undefined') {
      return { available: false, dir: null, displayDir: null };
    }
    try {
      const res = await fetch('/__cortix_attachments/status', {
        method: 'GET',
        cache: 'no-store',
      });
      if (!res.ok) {
        return { available: false, dir: null, displayDir: null };
      }
      const data = (await res.json()) as Partial<{
        available: boolean;
        dir: string;
        displayDir: string;
      }>;
      if (data.available === true) {
        return {
          available: true,
          dir: typeof data.dir === 'string' ? data.dir : null,
          displayDir:
            typeof data.displayDir === 'string'
              ? data.displayDir
              : '~/.cortix/attachments',
        };
      }
      return { available: false, dir: null, displayDir: null };
    } catch {
      return { available: false, dir: null, displayDir: null };
    }
  })();

  return bridgeProbePromise;
}

async function uploadToLocalBridge(
  filename: string,
  blob: Blob,
  mimeType: string,
): Promise<{ displayDir: string }> {
  const res = await fetch('/__cortix_attachments/upload', {
    method: 'POST',
    headers: {
      'Content-Type': mimeType || 'application/octet-stream',
      'X-Cortix-Filename': filename,
    },
    body: blob,
  });

  if (!res.ok) {
    let message = `Attachment upload failed (${res.status})`;
    try {
      const errJson = (await res.json()) as { error?: string };
      if (errJson.error) message = errJson.error;
    } catch {
      // Ignore parse error
    }
    throw new Error(message);
  }

  const data = (await res.json()) as { displayDir?: string };
  return { displayDir: data.displayDir ?? '~/.cortix/attachments' };
}

// ---------------------------------------------------------------------------
// Tier 3: Browser OPFS (Origin Private File System) + IndexedDB Blob fallback
// ---------------------------------------------------------------------------

async function getOpfsAttachmentsDir(
  create: boolean,
): Promise<FileSystemDirectoryHandle | null> {
  if (
    typeof navigator === 'undefined' ||
    !('storage' in navigator) ||
    typeof navigator.storage.getDirectory !== 'function'
  ) {
    return null;
  }
  try {
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle(ATTACHMENTS_SUBDIR, { create });
  } catch {
    return null;
  }
}

async function writeToOpfs(filename: string, blob: Blob): Promise<boolean> {
  const dir = await getOpfsAttachmentsDir(true);
  if (!dir) return false;
  try {
    const fileHandle = await dir.getFileHandle(filename, {
      create: true,
    });
    if (typeof fileHandle.createWritable !== 'function') {
      return false;
    }
    const writable = await fileHandle.createWritable();
    try {
      await writable.write(blob);
    } finally {
      await writable.close();
    }
    return true;
  } catch {
    return false;
  }
}

async function readFromOpfs(filename: string): Promise<File | null> {
  const dir = await getOpfsAttachmentsDir(false);
  if (!dir) return null;
  try {
    const fileHandle = await dir.getFileHandle(filename);
    return await fileHandle.getFile();
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export async function getAttachmentStorageStatus(): Promise<AttachmentStorageStatus> {
  const [customHandle, bridge] = await Promise.all([
    getStoredCustomDirHandle(),
    probeLocalAttachmentBridge(),
  ]);

  const canPickCustomFolder = supportsCustomFolderPicker();
  const customPermission = customHandle
    ? await queryDirPermission(customHandle, 'readwrite')
    : null;

  if (customHandle) {
    return {
      activeBackend: 'custom-folder',
      locationLabel: `${customHandle.name}/${ATTACHMENTS_SUBDIR}`,
      canPickCustomFolder,
      customFolderName: customHandle.name,
      customFolderPermission: customPermission,
      localBridgeAvailable: bridge.available,
      localBridgeDisplayDir: bridge.displayDir,
    };
  }

  if (bridge.available) {
    return {
      activeBackend: 'user-dir',
      locationLabel: bridge.displayDir ?? '~/.cortix/attachments',
      canPickCustomFolder,
      customFolderName: null,
      customFolderPermission: null,
      localBridgeAvailable: true,
      localBridgeDisplayDir: bridge.displayDir,
    };
  }

  const hasOpfs = (await getOpfsAttachmentsDir(false)) !== null ||
    (typeof navigator !== 'undefined' &&
      'storage' in navigator &&
      typeof navigator.storage.getDirectory === 'function');

  return {
    activeBackend: hasOpfs ? 'opfs' : 'indexeddb',
    locationLabel: hasOpfs ? 'OPFS / attachments' : 'IndexedDB / attachments',
    canPickCustomFolder,
    customFolderName: null,
    customFolderPermission: null,
    localBridgeAvailable: false,
    localBridgeDisplayDir: null,
  };
}

/**
 * Persists a pasted, dropped, or selected image or PDF into the active user
 * attachment storage and returns a clean relative Markdown link
 * (`attachments/<filename>`). Never encodes or returns base64 data URIs.
 * Throws `EMPTY_FILE` / `FILE_TOO_LARGE` / `UNSUPPORTED_ATTACHMENT_TYPE`.
 */
export async function saveAttachmentFile(
  file: File | Blob,
  options?: { name?: string },
): Promise<SavedAttachment> {
  if (file.size <= 0) {
    throw new Error('EMPTY_FILE');
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    throw new Error('FILE_TOO_LARGE');
  }

  const originalName =
    options?.name ?? (file instanceof File && file.name ? file.name : undefined);
  const mimeType =
    file.type && (file.type.startsWith('image/') || file.type === 'application/pdf')
      ? file.type
      : mimeTypeForAttachmentFilename(originalName ?? 'image.png');

  if (!attachmentKindForFile(originalName ?? '', mimeType)) {
    throw new Error('UNSUPPORTED_ATTACHMENT_TYPE');
  }

  const filename = buildAttachmentFilename({
    originalName,
    mimeType,
    id: generateId('att'),
  });
  const relativePath = `${ATTACHMENT_LINK_PREFIX}${filename}`;
  const alt = deriveImageAltText(originalName);

  // Cache immediate blob URL so editor displays the image with zero flicker
  const immediatePreviewUrl = URL.createObjectURL(file);
  objectUrlCache.set(relativePath, immediatePreviewUrl);

  // Tier 1: User-selected local folder via File System Access API
  const customHandle = await getStoredCustomDirHandle();
  if (customHandle) {
    let perm = await queryDirPermission(customHandle, 'readwrite');
    if (perm !== 'granted' && typeof customHandle.requestPermission === 'function') {
      try {
        perm = await customHandle.requestPermission({ mode: 'readwrite' });
      } catch {
        perm = 'denied';
      }
    }
    if (perm === 'granted') {
      await writeToDirectoryHandle(customHandle, filename, file);
      notifyStorageChanged();
      return {
        relativePath,
        filename,
        alt,
        mimeType,
        size: file.size,
        backend: 'custom-folder',
        locationLabel: `${customHandle.name}/${ATTACHMENTS_SUBDIR}`,
        previewUrl: immediatePreviewUrl,
      };
    }
  }

  // Tier 2: Local user-directory attachments bridge (~/.cortix/attachments)
  const bridge = await probeLocalAttachmentBridge();
  if (bridge.available) {
    const uploaded = await uploadToLocalBridge(filename, file, mimeType);
    return {
      relativePath,
      filename,
      alt,
      mimeType,
      size: file.size,
      backend: 'user-dir',
      locationLabel: uploaded.displayDir,
      previewUrl: immediatePreviewUrl,
    };
  }

  // Tier 3: Browser OPFS (Origin Private File System) -> IndexedDB Blob fallback
  const wroteOpfs = await writeToOpfs(filename, file);
  if (wroteOpfs) {
    return {
      relativePath,
      filename,
      alt,
      mimeType,
      size: file.size,
      backend: 'opfs',
      locationLabel: 'OPFS / attachments',
      previewUrl: immediatePreviewUrl,
    };
  }

  await idbSet(STORE_BLOBS, filename, file);
  return {
    relativePath,
    filename,
    alt,
    mimeType,
    size: file.size,
    backend: 'indexeddb',
    locationLabel: 'IndexedDB / attachments',
    previewUrl: immediatePreviewUrl,
  };
}

/**
 * Saves an attachment restricted to a single {@link AttachmentKind} (`'image'`
 * or `'pdf'`), mapping generic errors to kind-specific error codes.
 */
async function saveTypedAttachment(
  file: File | Blob,
  expectedKind: 'image' | 'pdf',
  errorCodes: { empty: string; tooLarge: string; unsupported: string },
  options?: { name?: string },
): Promise<SavedAttachment> {
  const originalName =
    options?.name ?? (file instanceof File && file.name ? file.name : undefined);
  const actualKind = attachmentKindForFile(originalName ?? '', file.type ?? '');
  if (actualKind !== null && actualKind !== expectedKind) {
    throw new Error(errorCodes.unsupported);
  }
  try {
    return await saveAttachmentFile(file, options);
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === 'EMPTY_FILE') throw new Error(errorCodes.empty);
      if (err.message === 'FILE_TOO_LARGE') throw new Error(errorCodes.tooLarge);
      if (err.message === 'UNSUPPORTED_ATTACHMENT_TYPE') {
        throw new Error(errorCodes.unsupported);
      }
    }
    throw err;
  }
}

/**
 * Image-only variant of {@link saveAttachmentFile} kept for image fields
 * (e.g. covers): rejects PDFs and maps generic error codes back to the
 * legacy `EMPTY_IMAGE` / `IMAGE_TOO_LARGE` / `UNSUPPORTED_IMAGE_TYPE` codes.
 */
export async function saveImageAttachment(
  file: File | Blob,
  options?: { name?: string },
): Promise<SavedAttachment> {
  return saveTypedAttachment(
    file,
    'image',
    {
      empty: 'EMPTY_IMAGE',
      tooLarge: 'IMAGE_TOO_LARGE',
      unsupported: 'UNSUPPORTED_IMAGE_TYPE',
    },
    options,
  );
}

/**
 * PDF-only variant of {@link saveAttachmentFile} for PDF attachment fields
 * (e.g. Book PDF): rejects non-PDFs and maps generic error codes to
 * `EMPTY_PDF` / `PDF_TOO_LARGE` / `UNSUPPORTED_PDF_TYPE`.
 */
export async function savePdfAttachment(
  file: File | Blob,
  options?: { name?: string },
): Promise<SavedAttachment> {
  return saveTypedAttachment(
    file,
    'pdf',
    {
      empty: 'EMPTY_PDF',
      tooLarge: 'PDF_TOO_LARGE',
      unsupported: 'UNSUPPORTED_PDF_TYPE',
    },
    options,
  );
}

/**
 * Converts an inline `data:image/...;base64,...` URI into a real binary attachment file
 * so copied rich HTML never leaks base64 strings into Markdown notes.
 */
export async function saveBase64ImageDataUrl(
  dataUrl: string,
  alt?: string,
): Promise<SavedAttachment | null> {
  const parsed = parseBase64ImageDataUrl(dataUrl);
  if (!parsed) return null;
  const copy = new Uint8Array(parsed.bytes.byteLength);
  copy.set(parsed.bytes);
  const blob = new Blob([copy.buffer], { type: parsed.mimeType });
  return saveImageAttachment(blob, { name: alt });
}

/**
 * Resolves an image `src` (either `attachments/<filename>` or an external URL)
 * into a displayable `<img src>` URL without mutating the stored Markdown link.
 */
export async function resolveAttachmentUrl(src: string): Promise<ResolvedAttachmentResult> {
  const trimmed = src.trim();
  if (!trimmed) return { status: 'missing' };

  if (!isAttachmentLink(trimmed)) {
    return { status: 'ok', url: trimmed };
  }

  const normalized = normalizeAttachmentPath(trimmed);
  const filename = extractAttachmentFilename(trimmed);
  if (!normalized || !filename) {
    return { status: 'missing' };
  }

  const cached = objectUrlCache.get(normalized);
  if (cached) {
    return { status: 'ok', url: cached };
  }

  // 1. Check user-selected local directory (if connected)
  let needsCustomPermissionFolder: string | null = null;
  const customHandle = await getStoredCustomDirHandle();
  if (customHandle) {
    const perm = await queryDirPermission(customHandle, 'read');
    if (perm === 'granted') {
      const file = await readFromDirectoryHandle(customHandle, filename);
      if (file) {
        const url = URL.createObjectURL(file);
        objectUrlCache.set(normalized, url);
        return { status: 'ok', url };
      }
    } else {
      needsCustomPermissionFolder = customHandle.name;
    }
  }

  // 2. Check local user-directory bridge (/attachments/<filename>)
  const bridge = await probeLocalAttachmentBridge();
  if (bridge.available) {
    const serverUrl = `/attachments/${encodeURIComponent(filename)}`;
    try {
      const headRes = await fetch(serverUrl, { method: 'HEAD' });
      if (headRes.ok) {
        objectUrlCache.set(normalized, serverUrl);
        return { status: 'ok', url: serverUrl };
      }
    } catch {
      // Fall through to browser storage
    }
  }

  // 3. Check OPFS attachments/
  const opfsFile = await readFromOpfs(filename);
  if (opfsFile) {
    const url = URL.createObjectURL(opfsFile);
    objectUrlCache.set(normalized, url);
    return { status: 'ok', url };
  }

  // 4. Check IndexedDB Blob store
  const idbBlob = await idbGet<Blob>(STORE_BLOBS, filename);
  if (idbBlob) {
    const url = URL.createObjectURL(idbBlob);
    objectUrlCache.set(normalized, url);
    return { status: 'ok', url };
  }

  if (needsCustomPermissionFolder) {
    return { status: 'needs-permission', folderName: needsCustomPermissionFolder };
  }

  return { status: 'missing' };
}

function extractAttachmentFiles(
  dt: DataTransfer | null,
  acceptKind: (kind: ReturnType<typeof attachmentKindForFile>) => boolean,
): File[] {
  if (!dt) return [];

  const files: File[] = [];
  const seen = new Set<string>();

  const pushIfAccepted = (file: File | null) => {
    if (!file) return;
    if (!acceptKind(attachmentKindForFile(file.name, file.type))) return;
    const dedupKey = `${file.name}:${file.size}:${file.type}:${file.lastModified}`;
    if (seen.has(dedupKey)) return;
    seen.add(dedupKey);
    files.push(file);
  };

  if (dt.items && dt.items.length > 0) {
    for (let i = 0; i < dt.items.length; i += 1) {
      const item = dt.items[i]!;
      if (item.kind === 'file') {
        pushIfAccepted(item.getAsFile());
      }
    }
  }

  if (dt.files && dt.files.length > 0) {
    for (let i = 0; i < dt.files.length; i += 1) {
      pushIfAccepted(dt.files[i] ?? null);
    }
  }

  return files;
}

/**
 * Extracts supported attachment files (images and PDFs) from a
 * ClipboardEvent / DragEvent DataTransfer.
 */
export function extractAttachmentFilesFromDataTransfer(dt: DataTransfer | null): File[] {
  return extractAttachmentFiles(dt, (kind) => kind !== null);
}

/**
 * Extracts image files from a ClipboardEvent / DragEvent DataTransfer.
 */
export function extractImageFilesFromDataTransfer(dt: DataTransfer | null): File[] {
  return extractAttachmentFiles(dt, (kind) => kind === 'image');
}

/**
 * Extracts PDF files from a ClipboardEvent / DragEvent DataTransfer.
 */
export function extractPdfFilesFromDataTransfer(dt: DataTransfer | null): File[] {
  return extractAttachmentFiles(dt, (kind) => kind === 'pdf');
}

/**
 * Checks whether clipboard HTML is merely a single image wrapper (e.g., Chrome "Copy Image")
 * rather than rich multi-block document content with text.
 */
export function isImageOnlyHtml(html: string): boolean {
  if (!html.trim()) return true;
  if (typeof DOMParser === 'undefined') return false;
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const textContent = (doc.body.textContent ?? '').trim();
    const imgs = doc.body.querySelectorAll('img');
    return imgs.length > 0 && textContent.length === 0;
  } catch {
    return false;
  }
}

/**
 * Rewrites any inline `<img src="data:image/...;base64,...">` tags inside pasted HTML
 * into saved attachment links (`attachments/<filename>`). Returns `null` if no base64
 * images were present.
 */
export async function replaceBase64ImagesInHtml(html: string): Promise<string | null> {
  if (!html.includes('data:image/')) return null;
  if (typeof DOMParser === 'undefined') return null;

  const doc = new DOMParser().parseFromString(html, 'text/html');
  const imgs = Array.from(doc.body.querySelectorAll('img'));
  let replaced = false;

  for (const img of imgs) {
    const src = img.getAttribute('src') ?? '';
    if (!src.trim().toLowerCase().startsWith('data:image/')) continue;
    const alt = img.getAttribute('alt') ?? undefined;
    const saved = await saveBase64ImageDataUrl(src, alt);
    if (saved) {
      img.setAttribute('src', saved.relativePath);
      if (!img.getAttribute('alt')) {
        img.setAttribute('alt', saved.alt);
      }
      replaced = true;
    } else {
      img.remove();
      replaced = true;
    }
  }

  return replaced ? doc.body.innerHTML : null;
}
