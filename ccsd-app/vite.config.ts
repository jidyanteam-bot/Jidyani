import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The page is opened from file:// on both platforms (that is where v1 keeps its data), and browsers refuse
// module scripts there, so the bundle is one classic deferred script.
export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(process.env.APP_VERSION || '3.0.0') },
  plugins: [react(), {
    name: 'classic-script', enforce: 'post',
    transformIndexHtml: (html: string) => html.replace(/<script type="module" crossorigin/g, '<script defer').replace(/<link rel="stylesheet" crossorigin/g, '<link rel="stylesheet"'),
  }],
  build: {
    target: ['chrome87'], modulePreload: false, cssCodeSplit: false, chunkSizeWarningLimit: 4000, assetsInlineLimit: 0,
    rollupOptions: { output: { format: 'iife', entryFileNames: 'app.js', assetFileNames: 'assets/[name][extname]' } },
  },
  test: { environment: 'node' },
} as any);
