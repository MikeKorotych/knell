import { defineConfig } from 'vite';
export default defineConfig({
  root: import.meta.dirname, publicDir: 'public',
  build: { target: 'es2022', outDir: 'dist/client', emptyOutDir: true, assetsDir: 'build', chunkSizeWarningLimit: 1500 },
  server: { fs: { strict: true } },
});
