/// <reference types="vite/client" />

declare module '*.wasm?url' {
  const url: string;
  export default url;
}

declare module 'wa-sqlite/dist/wa-sqlite.mjs' {
  export default function SQLiteESMFactory(options?: {
    locateFile?: (path: string, prefix: string) => string;
  }): Promise<unknown>;
}

declare module 'wa-sqlite/dist/wa-sqlite-async.mjs' {
  export default function SQLiteAsyncESMFactory(options?: {
    locateFile?: (path: string, prefix: string) => string;
  }): Promise<unknown>;
}

declare module 'wa-sqlite/src/examples/AccessHandlePoolVFS.js' {
  export class AccessHandlePoolVFS {
    constructor(directoryPath: string);
    isReady: Promise<void>;
    close?: () => Promise<void>;
  }
}

declare module 'wa-sqlite/src/examples/IDBBatchAtomicVFS.js' {
  export class IDBBatchAtomicVFS {
    constructor(idbDatabaseName?: string);
    close?: () => Promise<void>;
  }
}
