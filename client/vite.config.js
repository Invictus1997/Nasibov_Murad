import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: true, // щоб сервер був доступний з-поза Docker-контейнера
    port: 5173,
    strictPort: true,
    proxy: {
      // Запити /api йдуть на бекенд. У Docker це http://server:5000, без Docker — localhost:5000
      '/api': {
        target: process.env.API_PROXY_TARGET || 'http://localhost:5000',
        changeOrigin: true,
      },
    },
    watch: { usePolling: process.env.CHOKIDAR_USEPOLLING === 'true' },
  },
});
