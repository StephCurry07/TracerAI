import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // `process.env` in this file only sees variables exported in the shell. Reading
  // the env files explicitly lets frontend/.env carry the backend port, so a
  // second laptop does not need the port exported before `npm run dev`. Real
  // environment variables still win, and only TRACER_* is loaded — no Vite
  // setting or secret from another prefix leaks in here.
  const env = { ...loadEnv(mode, process.cwd(), 'TRACER_'), ...process.env }

  return {
    plugins: [react()],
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
      // Relative /api requests go to the local FastAPI backend. Override the
      // backend port with TRACER_API_PORT (frontend/.env or the shell) when 8000
      // is already taken.
      proxy: {
        '/api': {
          target: `http://127.0.0.1:${env.TRACER_API_PORT || '8000'}`,
          changeOrigin: false,
        },
      },
    },
  }
})
