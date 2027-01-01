import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Backend port the /api proxy forwards to. 8000 is the documented default, so a
// plain `npm run dev` keeps matching the guides. Override it when that port is
// already taken on the machine:
//
//   TRACER_API_PORT=8001 npm run dev
const apiPort = process.env.TRACER_API_PORT ?? '8000'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    // The seven shared fixtures stay in one canonical place at the repository root
    // (FRONTEND.md §5). The dev server may read them, nothing else.
    fs: {
      allow: [fileURLToPath(new URL('..', import.meta.url))],
    },
    // Relative /api requests go to the local FastAPI backend.
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${apiPort}`,
        changeOrigin: false,
      },
    },
  },
})
