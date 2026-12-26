import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const apiPrefixes = ['/auth', '/events', '/admin', '/orders', '/webhooks', '/scan'];

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: Object.fromEntries(apiPrefixes.map((prefix) => [prefix, 'http://localhost:3000'])),
  },
});
