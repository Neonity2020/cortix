import type { Plugin } from 'vite';
import { createSyncHubHandler, type SyncHubHandler } from '../desktop/src/syncHub';

/**
 * Local-hub sync bridge for Vite dev and preview servers.
 * Shares the exact stateless `node:sqlite` hub handler with the Electron desktop server.
 */
export function cortixSyncPlugin(): Plugin {
  let handler: SyncHubHandler | null = null;
  const getHandler = () => {
    if (!handler) {
      handler = createSyncHubHandler();
    }
    return handler;
  };

  return {
    name: 'cortix-local-sync-hub',
    configureServer(server) {
      const active = getHandler();
      server.middlewares.use((req, res, next) => {
        void active.middleware(req, res, next);
      });
    },
    configurePreviewServer(server) {
      const active = getHandler();
      server.middlewares.use((req, res, next) => {
        void active.middleware(req, res, next);
      });
    },
  };
}
