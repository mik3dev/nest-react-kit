import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Load environment variables from the monorepo root .env (shared with
// @repo/api) so VITE_* variables stay in a single place.
const monorepoRoot = resolve(fileURLToPath(new URL('.', import.meta.url)), '../..');

export default defineConfig({
  plugins: [tailwindcss(), react()],
  envDir: monorepoRoot,
  server: {
    port: 5173,
  },
});
