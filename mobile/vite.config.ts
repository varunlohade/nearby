import { defineConfig } from 'vite';

// The app is bundled into ios/App/App/public by `npx cap sync ios`,
// so every asset path stays relative to the bundle root.
// Locally, /api goes to the nearby app server (cd ../app && npm run dev), which
// hosts the social API. The iPhone build calls VITE_API_URL instead.
const proxy = { '/api': { target: 'http://localhost:5173', changeOrigin: false } };

export default defineConfig({
  base: './',
  envDir: '..',
  server: { host: true, port: 5174, proxy },
  preview: { port: 4319, proxy },
});
