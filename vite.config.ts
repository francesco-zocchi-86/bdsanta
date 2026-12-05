/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');

  return {
    base: env.VITE_BASE_PATH || './',
    plugins: [
      react(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icons/icon-192.svg', 'icons/icon-512.svg', '404.html'],
        manifest: {
          name: 'ANDREACALM™ AI — Patience Enhancement Kit',
          short_name: 'ANDREACALM',
          description: 'AI-Powered Patience & Vocal Headroom Console (BDSanta 2026)',
          theme_color: '#0b1016',
          background_color: '#0b1016',
          display: 'standalone',
          orientation: 'portrait-primary',
          start_url: './',
          scope: './',
          icons: [
            {
              src: 'icons/icon-192.svg',
              sizes: '192x192',
              type: 'image/svg+xml',
              purpose: 'any',
            },
            {
              src: 'icons/icon-192.svg',
              sizes: '192x192',
              type: 'image/svg+xml',
              purpose: 'maskable',
            },
            {
              src: 'icons/icon-512.svg',
              sizes: '512x512',
              type: 'image/svg+xml',
              purpose: 'any',
            },
            {
              src: 'icons/icon-512.svg',
              sizes: '512x512',
              type: 'image/svg+xml',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,json,woff2}'],
          runtimeCaching: [
            {
              urlPattern: /\/audio\/.*\.(mp3|wav|ogg|m4a)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'andreacalm-audio-v1',
                expiration: {
                  maxEntries: 150,
                  maxAgeSeconds: 60 * 60 * 24 * 60,
                },
              },
            },
          ],
        },
      }),
    ],
    test: {
      environment: 'node',
    },
  };
});
