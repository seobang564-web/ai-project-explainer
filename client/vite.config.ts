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
      // 写 127.0.0.1 而不是 localhost：后端只监听这个地址（见 server/src/index.ts）
      '/api': 'http://127.0.0.1:3001',
    },
  },
})
