// Screenshots of the homepage for review: node scripts/shots.mjs
// Serves dist/ with `vite preview`, captures phone and desktop at a few moments.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

// Playwright is not a project dependency; use a global install (NODE_PATH) or npx.
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const port = 4319;
const server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort'], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 2500));
mkdirSync('shots', { recursive: true });
const browser = await chromium.launch();
const errors = [];
const views = [
  { name: 'phone', context: { ...devices['iPhone 15'] } },
  { name: 'desktop', context: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
];
try {
  for (const view of views) {
    const context = await browser.newContext(view.context);
    const page = await context.newPage();
    page.on('console', m => m.type() === 'error' && errors.push(`${view.name}: ${m.text()}`));
    page.on('pageerror', e => errors.push(`${view.name}: ${e.message}`));
    await page.goto(`http://localhost:${port}/`);
    await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2);
    for (const t of [1.2, 7.6, 9.7]) {
      await page.evaluate(t => { const v = document.querySelector('video'); v.pause(); v.currentTime = t; }, t);
      await page.waitForFunction(t => !document.querySelector('video').seeking, t);
      await page.waitForTimeout(600);
      await page.screenshot({ path: `shots/home-${view.name}-${String(t).replace('.', '_')}.png` });
    }
    await context.close();
  }
} finally {
  await browser.close();
  server.kill();
}
console.log(errors.length ? `console errors:\n${errors.join('\n')}` : 'no console errors');
