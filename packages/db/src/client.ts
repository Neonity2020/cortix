export type PersistenceBackend = 'OPFS' | 'IndexedDB' | 'Memory';

export interface DbWorkerRequest {
  id: number;
  op: 'init' | 'exec' | 'query' | 'transaction' | 'getBackendInfo' | 'reset';
  payload?: unknown;
}

export interface DbWorkerResponse {
  id: number;
  ok: boolean;
  result?: unknown;
  error?: string;
}

export interface SqlStatement {
  sql: string;
  params?: (string | number | null)[];
}

class SqliteWorkerClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<
    number,
    { resolve: (val: unknown) => void; reject: (err: Error) => void }
  >();
  private initPromise: Promise<{ backend: PersistenceBackend }> | null = null;

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(new URL('./sqlite-worker.ts', import.meta.url), {
      type: 'module',
    });

    worker.onmessage = (event: MessageEvent<DbWorkerResponse>) => {
      const msg = event.data;
      const entry = this.pending.get(msg.id);
      if (!entry) return;
      this.pending.delete(msg.id);
      if (msg.ok) {
        entry.resolve(msg.result);
      } else {
        entry.reject(new Error(msg.error ?? 'Unknown SQLite worker error'));
      }
    };

    worker.onerror = (err) => {
      const error = new Error(err.message || 'SQLite worker crashed');
      for (const entry of this.pending.values()) {
        entry.reject(error);
      }
      this.pending.clear();
    };

    this.worker = worker;
    return worker;
  }

  private send<T>(op: DbWorkerRequest['op'], payload?: unknown): Promise<T> {
    const worker = this.ensureWorker();
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: resolve as (val: unknown) => void,
        reject,
      });
      worker.postMessage({ id, op, payload } satisfies DbWorkerRequest);
    });
  }

  async init(schemaSql: string): Promise<{ backend: PersistenceBackend }> {
    if (!this.initPromise) {
      this.initPromise = this.send<{ backend: PersistenceBackend }>('init', {
        schemaSql,
      }).catch((err) => {
        this.initPromise = null;
        throw err;
      });
    }
    return this.initPromise;
  }

  async exec(sql: string, params: (string | number | null)[] = []): Promise<void> {
    await this.send('exec', { sql, params });
  }

  async query<T = Record<string, unknown>>(
    sql: string,
    params: (string | number | null)[] = [],
  ): Promise<T[]> {
    return this.send<T[]>('query', { sql, params });
  }

  async transaction(statements: SqlStatement[]): Promise<void> {
    await this.send('transaction', { statements });
  }

  async getBackendInfo(): Promise<{ backend: PersistenceBackend }> {
    return this.send<{ backend: PersistenceBackend }>('getBackendInfo');
  }

  async reset(schemaSql: string): Promise<{ backend: PersistenceBackend }> {
    return this.send<{ backend: PersistenceBackend }>('reset', { schemaSql });
  }
}

export const dbClient = new SqliteWorkerClient();
