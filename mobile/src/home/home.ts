import './home.css';
import { mountMontage } from './montage';
import { demoSignIn, missingSetup, signIn, type Provider } from '../lib/auth';

const APPLE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M16.37 12.7c-.02-2.3 1.88-3.4 1.96-3.46-1.07-1.56-2.73-1.78-3.32-1.8-1.41-.15-2.76.83-3.48.83-.72 0-1.83-.81-3-.79-1.55.02-2.97.9-3.77 2.28-1.6 2.79-.41 6.9 1.15 9.16.76 1.1 1.67 2.34 2.86 2.3 1.15-.05 1.58-.74 2.96-.74 1.39 0 1.77.74 2.98.72 1.23-.02 2.01-1.12 2.76-2.23.87-1.28 1.23-2.51 1.25-2.58-.03-.01-2.39-.92-2.35-3.69ZM14.1 5.95c.63-.77 1.06-1.83.94-2.89-.91.04-2.01.61-2.67 1.37-.58.67-1.09 1.75-.96 2.79 1.02.08 2.06-.52 2.69-1.27Z"/></svg>';
const GOOGLE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1Z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"/><path fill="#FBBC05" d="M5.84 14.1A6.6 6.6 0 0 1 5.5 12c0-.73.13-1.44.34-2.1V7.06H2.18A11 11 0 0 0 1 12c0 1.78.43 3.45 1.18 4.94l3.66-2.84Z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.06L5.84 9.9C6.71 7.3 9.14 5.38 12 5.38Z"/></svg>';

export function mountHome(app: HTMLElement, signedInNext: () => void) {
  app.innerHTML = `
    <section class="home" aria-labelledby="home-title">
      <div class="montage" aria-hidden="true">
        <video class="montage-video" muted loop playsinline webkit-playsinline preload="auto" disablepictureinpicture disableremoteplayback></video>
        <div class="montage-shade"></div>
      </div>

      <header class="home-top">
        <div class="montage-bars" title="Jump to a moment"></div>
        <a class="brand" href="./" aria-label="nearby home"><span class="brand-mark" aria-hidden="true"></span><span>nearby</span></a>
      </header>

      <div class="home-body">
        <p class="montage-caption" aria-live="off"></p>
        <h1 id="home-title">See what your <em>people</em> are up to.</h1>
        <p class="home-lede">Parties, concerts, treks, book clubs and family dinners. See what friends and family are doing, and join in.</p>

        <div class="home-auth">
          <button type="button" class="auth-button auth-apple" data-provider="apple">${APPLE}<span>Continue with Apple</span></button>
          <button type="button" class="auth-button auth-google" data-provider="google">${GOOGLE}<span>Continue with Google</span></button>
          <p class="home-status" role="status"></p>
          <button type="button" class="link-button home-demo" data-demo hidden>Look around without signing in</button>
        </div>

        <p class="home-legal">We never post without asking. Friends find you only through contacts you choose to share.<br>
          By continuing you agree to the <a href="#terms">Terms</a> and <a href="#privacy">Privacy Policy</a>.</p>
      </div>
    </section>`;

  const home = app.querySelector<HTMLElement>('.home')!;
  const stopMontage = mountMontage(home);

  const status = home.querySelector<HTMLElement>('.home-status')!;
  const buttons = [...home.querySelectorAll<HTMLButtonElement>('.auth-button')];
  for (const button of buttons) {
    button.addEventListener('click', async () => {
      const provider = button.dataset.provider as Provider;
      const missing = missingSetup(provider);
      if (missing) { status.textContent = missing; status.dataset.tone = 'warn'; return; }
      buttons.forEach(b => (b.disabled = true));
      button.setAttribute('aria-busy', 'true');
      status.textContent = '';
      try {
        await signIn(provider);
        signedInNext();
        return;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        // Closing the sheet is not an error worth shouting about.
        status.textContent = /cancel/i.test(message) ? '' : `Couldn't sign in: ${message}`;
        status.dataset.tone = 'warn';
      } finally {
        buttons.forEach(b => (b.disabled = false));
        button.removeAttribute('aria-busy');
      }
    });
  }
  // Without sign-in keys (browser previews, reviewers) the rest of the app can still be tried.
  const demo = home.querySelector<HTMLButtonElement>('[data-demo]')!;
  demo.hidden = !missingSetup('apple') && !missingSetup('google');
  demo.onclick = async () => {
    demo.disabled = true;
    try { await demoSignIn(); signedInNext(); }
    catch (error) { status.textContent = `Couldn't start the demo: ${(error as Error).message}`; status.dataset.tone = 'warn'; demo.disabled = false; }
  };

  return stopMontage;
}

