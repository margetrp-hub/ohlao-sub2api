import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  plugins: [react()],
  resolve: {
    dedupe: ['react', 'react-dom', 'lucide-react'],
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@embedded-studio': fileURLToPath(new URL('../apps/studio/src', import.meta.url)),
      '@embedded-haolema': fileURLToPath(new URL('../apps/haolema/src', import.meta.url)),
    },
  },
  server: {
    fs: {
      allow: ['.', '../docs/legal', '../apps/studio/src', '../apps/haolema/src'],
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/__tests__/setup.ts'],
    globals: true,
    css: false,
  },
})
