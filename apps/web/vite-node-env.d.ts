// Minimal Node built-in declarations for Vite config & local server plugins
// (avoids pulling @types/node into browser compilation).

declare const process: {
  env?: Record<string, string | undefined>;
  cwd(): string;
};

declare module 'node:os' {
  export function homedir(): string;
}

declare module 'node:path' {
  export function join(...paths: string[]): string;
  export function resolve(...paths: string[]): string;
  export function relative(from: string, to: string): string;
  export function dirname(p: string): string;
  export function isAbsolute(p: string): boolean;
  export const sep: string;
}

declare module 'node:url' {
  export function pathToFileURL(path: string): URL;
}

declare module 'node:fs' {
  export function existsSync(path: string): boolean;
  export function realpathSync(path: string): string;
  export function readFileSync(path: string, encoding: 'utf-8'): string;
  export function mkdirSync(path: string, options?: { recursive?: boolean }): string | undefined;
  export function writeFileSync(
    path: string,
    data: string,
    options?: { encoding?: string; mode?: number },
  ): void;
  export function chmodSync(path: string, mode: number): void;
}

declare module 'node:crypto' {
  export function randomBytes(size: number): { toString(encoding: 'hex'): string };
  export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean;
}

declare module 'node:sqlite' {
  export interface StatementSyncLike {
    run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
    get(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown[];
  }
  export class DatabaseSync {
    constructor(location: string, options?: { timeout?: number });
    exec(sql: string): void;
    prepare(sql: string): StatementSyncLike;
    close(): void;
  }
}

declare module 'node:fs/promises' {
  export interface FileStatLike {
    isFile(): boolean;
    size: number;
  }
  export function mkdir(path: string, options?: { recursive?: boolean }): Promise<string | undefined>;
  export function writeFile(path: string, data: Uint8Array): Promise<void>;
  export function readFile(path: string): Promise<Uint8Array>;
  export function stat(path: string): Promise<FileStatLike>;
}
