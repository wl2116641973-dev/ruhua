import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    sourcemap: false,
    // Cache Three independently of changes to the village and interaction code.
    rollupOptions: { output: { manualChunks: { three: ['three'], grove: ['./src/world/GroveModels.ts'] } } },
    chunkSizeWarningLimit: 900,
  },
  server: {
    port: 5173,
    open: false,
  },
});
