import { defineConfig } from 'vite';

export default defineConfig({
  clearScreen: false,
  server: { port: 1420, strictPort: true, watch: { ignored: ['**/src-tauri/**'] } },
  // Windows shows the page with Edge, macOS and Linux with WebKit.
  build: { target: ['chrome120', 'safari17'], assetsInlineLimit: 0 },
});
