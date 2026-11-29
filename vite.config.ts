import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'vendor-codemirror', test: /node_modules\/(@codemirror|@lezer)/ },
            { name: 'vendor-parser', test: /node_modules\/(java-parser|chevrotain|regexp-to-ast)/ },
            { name: 'vendor-ui', test: /node_modules\/(react|react-dom|framer-motion|lucide-react)/ },
          ],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
});
