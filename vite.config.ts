import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
// '/' is for local run/testing and '/Crochet-Editor/' is for Github Pages build
export default defineConfig(({ command, isPreview }) => ({
  plugins: [react(), tailwindcss()],
  // base: '/Crochet-Editor/',
  base: command === 'build' || isPreview ? '/Crochet-Editor/' : '/',
  test: {
    setupFiles: ['src/utils/test-setup.ts'],
    exclude: ['e2e/**', 'node_modules/**'],
    coverage: {
      provider: 'istanbul',
      reporter: ['text', 'html', 'lcov'],
      thresholds: { lines: 80 },
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.test.{ts,tsx}',
        'src/test/**',
        'src/utils/test-utils.ts',
        'src/main.tsx',             // tylko montowanie aplikacji
        'src/layout/layout.worker.ts', // klej z przeglądarką, sprawdzany w E2E
        'src/ui/test-helpers.tsx', // helper do testów UI, nie jest częścią logiki
        'src/**/*.d.ts',
      ],
    },
  },
}))
