import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative asset paths, so the built app also works from a sub-folder.
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  test: { include: ['tests/**/*.test.ts'] },
});
