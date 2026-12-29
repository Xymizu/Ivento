import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import type { IncomingMessage } from 'node:http';

const apiPrefixes = [
  '/auth',
  '/events',
  '/admin',
  '/promotor',
  '/uploads',
  '/media',
  '/orders',
  '/buyer',
  '/webhooks',
  '/scan',
  '/mock-pay',
];
const apiTarget = process.env.API_PROXY_TARGET ?? 'http://localhost:3000';

const proxy = Object.fromEntries(
  apiPrefixes.map((prefix) => [
    prefix,
    {
      target: apiTarget,
      // Navigasi browser ke /events/:id harus dapat halaman SPA, bukan JSON API.
      bypass: (req: IncomingMessage) =>
        req.headers.accept?.includes('text/html') ? '/index.html' : undefined,
    },
  ]),
);

export default defineConfig({
  plugins: [react()],
  server: { proxy },
});
