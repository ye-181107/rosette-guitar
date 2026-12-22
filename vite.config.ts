import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  server: { port: 5173, strictPort: false },
  // Some tests work through hundreds of sounds, which takes a slow computer a while.
  test: { testTimeout: 30000 },
});
