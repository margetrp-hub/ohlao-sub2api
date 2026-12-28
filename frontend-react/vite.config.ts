import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

// Dual-plane asset isolation (plan §5.1):
// Production builds emit assets under /react/assets/* so Go FrontendServer can
// serve React 19 and Vue 3 side-by-side without asset collisions.
// Use `pnpm run build:embed` to emit directly into ../backend/internal/web/dist/react.
export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/react/' : '/',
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
}))
