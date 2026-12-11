import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Served by GitHub Pages from a sub path: https://mrhakan.github.io/weather-map-game/
export default defineConfig({
  base: '/weather-map-game/',
  plugins: [react()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
  },
});
