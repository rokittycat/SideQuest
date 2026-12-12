import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // the map renderer is shared with app/ (read only)
  resolve: { alias: { '@map': fileURLToPath(new URL('./map/web', import.meta.url)) } },
  // Only this app's page: app/ and map/ have their own, with path aliases this config does not know.
  optimizeDeps: { entries: ['index.html'] },
})
