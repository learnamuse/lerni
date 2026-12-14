import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    base: './',
    plugins: [react(), tailwindcss()],
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
        'react': path.resolve(__dirname, 'node_modules/react'),
        'react-dom': path.resolve(__dirname, 'node_modules/react-dom'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          // Split stable vendor code into long-term-cacheable chunks, and keep every chunk under
          // ~80 KB: on some Iranian networks transfers to GitHub Pages stall after ~95 KB.
          // (react-dom is one ~190 KB module and cannot be split by the bundler.)
          manualChunks(id: string) {
            const p = id.replace(/\\/g, '/');
            if (p.includes('/node_modules/')) {
              if (/\/node_modules\/(react|react-dom|scheduler)\//.test(p)) return 'vendor-react';
              // motion-dom's animation/render/value/utils/projection import each other, so they must
              // share a chunk; splitting across that cycle crashes at startup (TDZ). Everything else
              // only imports into this core, so it can live in a second chunk without a cycle.
              const md = p.match(/\/node_modules\/motion-dom\/dist\/es\/([^/]+)\//);
              const core = ['animation', 'render', 'value', 'utils', 'projection', 'frameloop', 'stats', 'events'];
              if ((md && core.includes(md[1])) || /\/node_modules\/motion-utils\//.test(p)) return 'vendor-motion-core';
              if (/\/node_modules\/(motion|framer-motion|motion-dom)\//.test(p)) return 'vendor-motion';
              // One icon chunk instead of a sub-1 KB chunk per icon shared between lazy sections.
              if (/\/node_modules\/lucide-react\//.test(p)) return 'vendor-icons';
              return undefined;
            }
            // Each translation file is ~45 KB minified: give each its own chunk.
            const locale = p.match(/\/src\/locales\/([a-z]+)\.json$/);
            if (locale) return `locale-${locale[1]}`;
            if (p.endsWith('/src/utils/storage.ts') || p.endsWith('/src/utils/themeColors.ts')) return 'app-storage';
            if (p.endsWith('/src/utils/dateUtils.ts') || p.endsWith('/src/utils/motion.ts')) return 'app-helpers';
            return undefined;
          },
          // Fold tiny shared chunks (helpers, small modals) into their importers: fewer requests
          // through the CDN on a cold start, each of which can time out on its own.
          experimentalMinChunkSize: 20_000,
        },
      },
    },
    optimizeDeps: {
      include: ['react', 'react-dom', 'motion/react', 'lucide-react'],
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
