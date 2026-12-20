import { resolve } from 'node:path';
import { defineConfig, normalizePath } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import pkg from './package.json' with { type: 'json' };
import { RELEASE_NOTES } from './src/lib/releaseNotes.js';

if (RELEASE_NOTES[0]?.version !== pkg.version) {
  throw new Error('The latest release notes must match the package version.');
}

const ocrAsset = (...parts) => normalizePath(resolve('node_modules', ...parts));

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    viteStaticCopy({
      targets: [
        { src: ocrAsset('tesseract.js', 'dist', 'worker.min.js'), dest: 'ocr' },
        { src: ocrAsset('tesseract.js-core', 'tesseract-core-lstm.wasm.js'), dest: 'ocr' },
        { src: ocrAsset('tesseract.js-core', 'tesseract-core-simd-lstm.wasm.js'), dest: 'ocr' },
        { src: ocrAsset('@tesseract.js-data', 'eng', '4.0.0_best_int', 'eng.traineddata.gz'), dest: 'ocr' },
        { src: ocrAsset('tesseract.js-core', 'LICENSE'), dest: 'ocr', rename: 'LICENSE.txt' }
      ]
    }),
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icon.svg', 'apple-icon-180.png', 'apple-touch-icon.png', 'favicon-64.png'],
      manifest: {
        name: 'TripSplit — Travel Expense Splitter',
        short_name: 'TripSplit',
        description: 'Split trip expenses with friends. Import bank statements, auto-classify, flag personal spends.',
        theme_color: '#0b0f14',
        background_color: '#0b0f14',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        icons: [
          { src: 'app-icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'app-icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'app-icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,mjs,woff2}'],
        globIgnores: ['ocr/**', '**/opencv-*.js', '**/index.min-*.js', '**/maplibre-gl-*.js'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallbackDenylist: [/^\/__\//]
      }
    })
  ],
  build: { chunkSizeWarningLimit: 1500 }
});
