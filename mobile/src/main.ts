import './styles.css';
import { mountHome } from './home/home';
import { mountFind } from './find/find';
import { mountFeed } from './feed/feed';
import { currentSession } from './lib/auth';
import { get } from './lib/store';

// Signed out → homepage. Signed in for the first time → find your people. Then the feed.
const app = document.querySelector<HTMLElement>('#app')!;
let cleanup: (() => void) | void;

export function route() {
  cleanup?.();
  window.scrollTo(0, 0);
  const findAgain = localStorage.getItem('nearby.findAgain');
  if (!currentSession()) cleanup = mountHome(app, route);
  else if (!get().onboarded || findAgain) { localStorage.removeItem('nearby.findAgain'); cleanup = mountFind(app, route); }
  else cleanup = mountFeed(app, route);
}
route();
