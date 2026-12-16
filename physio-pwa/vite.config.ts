import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Relative base (`./`) ensures the PWA runs cleanly on GitHub Pages subpaths
// (`https://<user>.github.io/<repo>/`) as well as root domains (Cloudflare/Netlify).
export default defineConfig({
  base: './',
  plugins: [react()],
  test: {
    include: ['tests/unit/**/*.test.ts']
  },
  build: {
    outDir: 'dist',
    assetsInlineLimit: 4096,
    rollupOptions: {
      output: {
        manualChunks: {
          pdf: ['pdf-lib']
        }
      }
    }
  }
});
