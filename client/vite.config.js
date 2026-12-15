import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// The dev server (port 5173) forwards the API, live updates and the sample packs to the Node server on port 4000.
const API = process.env.API_URL || 'http://localhost:4000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': API,
      '/samples': API,
      '/socket.io': { target: API, ws: true },
    },
  },
  build: { chunkSizeWarningLimit: 1500 },
});
