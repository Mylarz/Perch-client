import { defineConfig } from 'vite';

const isProd = !process.env.TAURI_DEBUG;

export default defineConfig({
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: {
      ignored: ['**/src-tauri/**'],
    },
  },
  envPrefix: ['VITE_', 'TAURI_'],
  build: {
    target: ['es2021', 'chrome100', 'safari13'],
    minify: isProd ? 'terser' : false,
    sourcemap: !isProd,
    terserOptions: isProd ? {
      compress: {
        drop_console: true,
        drop_debugger: true,
        passes: 2,
      },
      mangle: {
        toplevel: true,
      },
      format: {
        comments: false,
      },
    } : undefined,
  },
});
