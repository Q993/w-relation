import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

/**
 * Vite 工程配置。
 * - `test` 字段由 Vitest 提供：jsdom 环境 + 全局 setup（matchMedia/ResizeObserver 垫片）。
 */
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
});
