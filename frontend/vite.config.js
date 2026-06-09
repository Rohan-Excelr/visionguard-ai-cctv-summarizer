import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  base: '/static/ui/',
  server: {
    port: 5173,
    proxy: {
      '/upload': 'http://127.0.0.1:5000',
      '/upload_url': 'http://127.0.0.1:5000',
      '/process': 'http://127.0.0.1:5000',
      '/download': 'http://127.0.0.1:5000',
      '/api': 'http://127.0.0.1:5000',
      '/video_feed': 'http://127.0.0.1:5000',
      '/process_live': 'http://127.0.0.1:5000',
      '/static/uploads': 'http://127.0.0.1:5000',
      '/static/frames': 'http://127.0.0.1:5000',
      '/static/evidence': 'http://127.0.0.1:5000'
    }
  },
  build: {
    outDir: path.resolve(__dirname, '../static/ui'),
    emptyOutDir: true,
    manifest: false,
    rollupOptions: {
      output: {
        entryFileNames: 'assets/app.js',
        chunkFileNames: 'assets/[name].js',
        assetFileNames: 'assets/[name][extname]'
      }
    }
  }
});
