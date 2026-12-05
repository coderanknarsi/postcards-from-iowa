import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'admin',
  envDir: '..',
  publicDir: 'public',
  plugins: [react()],
  server: {
    port: 5174,
    strictPort: false,
    fs: {
      allow: ['..'],
    },
  },
  preview: {
    port: 4174,
    strictPort: false,
  },
  build: {
    outDir: '../dist-admin',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: 'admin/index.html',
        ops: 'admin/ops.html',
      },
    },
  },
});
