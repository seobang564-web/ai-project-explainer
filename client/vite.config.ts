import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // 开发时把 /api 请求转发给后端，前端代码里只写相对路径 /api/...
    proxy: {
      '/api': 'http://localhost:3001',
    },
  },
})
