import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
<<<<<<< HEAD
// '/' is for local run/testing and '/Crochet-Editor/' is for Github Pages build
export default defineConfig(({ command }) => ({
  plugins: [react()],
  base: command === 'build' ? '/Crochet-Editor/' : '/'
}))
=======
export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: '/Crochet-Editor/',
  test: {
    coverage: {
      provider: 'istanbul',
    },
  },
})
>>>>>>> cab6be918919c4a7fa69b8847b30928ef2a94297
