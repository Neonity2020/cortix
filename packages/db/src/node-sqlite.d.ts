declare module 'node:sqlite' {
  export class DatabaseSync {
    constructor(location: string, options?: { timeout?: number });
    exec(sql: string): void;
    close(): void;
    prepare(sql: string): {
      run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
      get(...params: unknown[]): unknown;
      all(...params: unknown[]): unknown[];
    };
  }
}
