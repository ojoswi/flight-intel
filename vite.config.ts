import { defineConfig } from 'vite';

// base './' keeps every asset path relative, so the built "dist" folder works
// from any web host or sub-folder (localhost, Vercel, GitHub Pages, IIS…).
export default defineConfig({
  base: './',
  server: { port: 8765, strictPort: true },
  preview: { port: 8765, strictPort: true },
  build: { outDir: 'dist', chunkSizeWarningLimit: 900 },
});
