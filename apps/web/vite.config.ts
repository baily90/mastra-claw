import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/auth': { target: 'http://localhost:3001', changeOrigin: true },
      '/files': { target: 'http://localhost:3001', changeOrigin: true },
      '/quota': { target: 'http://localhost:3001', changeOrigin: true },
      '/plans': { target: 'http://localhost:3001', changeOrigin: true },
      '/api': { target: 'http://localhost:4111', changeOrigin: true },
    },
  },
})
