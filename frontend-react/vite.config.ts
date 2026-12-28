import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

// Batch 0-1: standalone build. When wired into the Go embed (plan §5.2) the
// outDir becomes ../backend/internal/web/dist/react with emptyOutDir:false so
// the Vue dist is never wiped; that switch is a separate PR, not done here.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5174,
    fs: {
      allow: ['.', '../docs/legal'],
    },
    // Local dev convenience only: proxy API + gateway to a running backend.
    // Production is same-origin behind the Go FrontendServer, no proxy.
    proxy: {
      '/api': 'http://localhost:8080',
      '/v1': 'http://localhost:8080',
    },
  },
  preview: { port: 4174 },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
  },
})
