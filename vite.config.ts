import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ isSsrBuild }) => ({
  plugins: [react(), tailwindcss()],
  // Only this app's page: app/ and map/ have their own, with path aliases this config does not know.
  optimizeDeps: { entries: ['index.html'] },
  // the sim host bundle (dist-host) needs no favicon or map files
  build: { copyPublicDir: !isSsrBuild },
}))
