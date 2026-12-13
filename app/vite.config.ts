import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const here = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: false,
      injectRegister: 'auto',
      workbox: {
        globPatterns: ['**/*.{js,css,html,json,woff2,png,webmanifest}'],
        maximumFileSizeToCacheInBytes: 3_000_000,
        navigateFallback: null,
        ignoreURLParametersMatching: [/.*/], // ?mode=, ?select= deep links still load offline
      },
    }),
  ],
  resolve: {
    alias: {
      '@map': resolve(here, '../map/web'),
      '@vendor': resolve(here, 'src/vendor/questline'),
    },
    dedupe: ['three'], // map/web/render3d imports three; resolve it from app/node_modules
  },
  server: { fs: { allow: [resolve(here, '..')] } },
  build: {
    rollupOptions: {
      input: { index: resolve(here, 'index.html'), nibiru: resolve(here, 'nibiru/index.html') },
    },
  },
  test: {
    environment: 'happy-dom',
    // vitest's 5 s default is wall-clock per test. With ~12 workers on 32 files, tests that do heavy work (parity replay, crowd fields,
    // onboarding) occasionally exceed it only because the machine is busy. Their assertions are exact; only the limit moves.
    testTimeout: 30000,
    setupFiles: ['./src/test-setup.ts'],
    // the planner's TS port is tested against the Python fixtures from a clean clone (algorithms/engine/*.test.ts)
    include: ['src/**/*.test.{ts,tsx}', '../algorithms/engine/*.test.ts'],
  },
})
