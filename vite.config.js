import { defineConfig } from 'vite'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  // GitHub Pages project site
  base: '/library-bookshelf/',
  build: {
    rollupOptions: {
      input: {
        main: resolve(root, 'index.html'),
        sources: resolve(root, 'sources.html'),
      },
    },
  },
})
