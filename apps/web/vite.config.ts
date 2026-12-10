import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { cortixAttachmentsPlugin } from './vite-attachments-plugin';
import { cortixPiAiPlugin } from './vite-pi-ai-plugin';

export default defineConfig({
  plugins: [react(), tailwindcss(), cortixAttachmentsPlugin(), cortixPiAiPlugin()],
  resolve: {
    alias: {
      '@': decodeURIComponent(new URL('./src', import.meta.url).pathname),
    },
  },
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    exclude: ['wa-sqlite'],
  },
});
