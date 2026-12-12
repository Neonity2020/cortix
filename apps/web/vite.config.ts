import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { cortixAttachmentsPlugin } from './vite-attachments-plugin';
import { cortixPiAiPlugin } from './vite-pi-ai-plugin';
import { cortixSyncPlugin } from './vite-sync-plugin';
import { cortixYouTubePlugin } from './vite-youtube-plugin';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    cortixAttachmentsPlugin(),
    cortixPiAiPlugin(),
    cortixYouTubePlugin(),
    cortixSyncPlugin(),
  ],
  resolve: {
    alias: {
      '@': decodeURIComponent(new URL('./src', import.meta.url).pathname),
    },
  },
  server: {
    // `tailscale serve` proxies with the ts.net Host header — Vite 6 rejects unknown hosts by default.
    allowedHosts: ['.ts.net'],
  },
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    exclude: ['wa-sqlite'],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          // Match scoped Tiptap/ProseMirror BEFORE React so `@tiptap/react` never leaks into `vendor-react`
          if (
            id.includes('/prosemirror-') ||
            id.includes('/orderedmap/') ||
            id.includes('/rope-sequence/') ||
            id.includes('/w3c-keyname/')
          ) {
            return 'vendor-prosemirror';
          }
          if (
            id.includes('/@tiptap/') ||
            id.includes('/marked/') ||
            id.includes('/linkifyjs/')
          ) {
            return 'vendor-tiptap';
          }
          // Keep react-day-picker strictly separate from date-fns (used by @cortix/core)
          if (id.includes('/node_modules/react-day-picker/')) {
            return 'vendor-datepicker';
          }
          if (id.includes('/node_modules/date-fns/')) {
            return 'vendor-date';
          }
          if (
            id.includes('/node_modules/react/') ||
            id.includes('/node_modules/react-dom/') ||
            id.includes('/node_modules/scheduler/')
          ) {
            return 'vendor-react';
          }
          if (id.includes('/@tanstack/')) {
            return 'vendor-tanstack';
          }
          if (id.includes('/@radix-ui/')) {
            return 'vendor-radix';
          }
          if (id.includes('/lucide-react/')) {
            return 'vendor-icons';
          }
          if (
            id.includes('/zustand/') ||
            id.includes('/zod/') ||
            id.includes('/ulid/')
          ) {
            return 'vendor-state';
          }
          return undefined;
        },
      },
    },
  },
});
