import './styles.css';
import { mountHome } from './home/home';
import { mountFind } from './find/find';
import { mountFeed } from './feed/feed';
import { currentSession } from './lib/auth';
import { clear, onboarded } from './lib/store';

// Signed out → main page. First time on this device → find your people. Then the feed.
const app = document.querySelector<HTMLElement>('#app')!;
let cleanup: (() => void) | void;

function show(screen: 'home' | 'find' | 'feed') {
  cleanup?.();
  window.scrollTo(0, 0);
  if (screen === 'home') { clear(); cleanup = mountHome(app, route); }
  else if (screen === 'find') cleanup = mountFind(app, route);
  else cleanup = mountFeed(app, route, () => show('find'));
}
export function route() {
  show(!currentSession() ? 'home' : !onboarded() ? 'find' : 'feed');
}
// The server ended the session (expired, or the account was deleted elsewhere).
window.addEventListener('nearby:signed-out', () => { localStorage.removeItem('nearby.session'); show('home'); });
route();
