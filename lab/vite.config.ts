import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// The test bench of the 3D engine. It is not part of the product.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  cacheDir: fileURLToPath(new URL('../node_modules/.vite-lab', import.meta.url)),
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
  server: { port: 5310, strictPort: true, fs: { allow: [fileURLToPath(new URL('..', import.meta.url))] } },
})
