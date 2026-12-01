import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [tailwindcss()],
  server: {
    allowedHosts: ['.prod-runtime.all-hands.dev'],
  },
  preview: {
    allowedHosts: ['.prod-runtime.all-hands.dev'],
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
  test: {
    environment: 'jsdom',
  },
});
