import { defineConfig } from 'vite';

// The app is bundled into ios/App/App/public by `npx cap sync ios`,
// so every asset path stays relative to the bundle root.
export default defineConfig({
  base: './',
  envDir: '..',
  server: { host: true },
});
