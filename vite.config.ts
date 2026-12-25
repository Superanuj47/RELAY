import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { relaySyncPlugin } from './vite-plugin-relay-sync';

const isMobileHttps = process.env.RELAY_HTTPS === '1';

export default defineConfig({
  plugins: isMobileHttps
    ? [react(), tailwindcss(), basicSsl()]
    : [react(), tailwindcss(), relaySyncPlugin(5173, 5174)],
  server: {
    port: isMobileHttps ? 5174 : 5173,
    host: true,
    proxy: isMobileHttps
      ? {
          '/api/relay': {
            target: 'http://127.0.0.1:5173',
            changeOrigin: false,
          },
        }
      : undefined,
  },
});
