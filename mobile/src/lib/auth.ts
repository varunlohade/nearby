// Sign in with Apple and Google through one Capacitor plugin.
// On iOS both use the native sheets. On the web (dev server) they use popups
// and need the client IDs below; without them the buttons say what is missing.
//
// Client IDs come from ../.env (see .env.example):
//   VITE_GOOGLE_WEB_CLIENT_ID  Google Cloud → Credentials → OAuth client (Web)
//   VITE_GOOGLE_IOS_CLIENT_ID  Google Cloud → Credentials → OAuth client (iOS)
//   VITE_APPLE_SERVICE_ID      Apple Developer → Identifiers → Services ID (web only)
//   VITE_APPLE_REDIRECT_URL    The Services ID return URL (web only)
//
// The provider's ID token goes to the server once (POST /api/social/session),
// which verifies it against Apple's or Google's keys and returns our own session.

import { Capacitor } from '@capacitor/core';
import { SocialLogin } from '@capgo/capacitor-social-login';
import { api, setToken, token } from './api';

export type Provider = 'apple' | 'google';
type SessionProvider = Provider | 'demo';

export interface Session {
  provider: SessionProvider;
  id: string;
  name: string | null;
}

const env = import.meta.env;
const native = Capacitor.isNativePlatform();
const platform = Capacitor.getPlatform();
const SESSION_KEY = 'nearby.session';

/** What is missing before a provider can be used on this platform, or null when it is ready. */
export function missingSetup(provider: Provider): string | null {
  if (provider === 'google') {
    if (!env.VITE_GOOGLE_WEB_CLIENT_ID) return 'Google sign-in needs VITE_GOOGLE_WEB_CLIENT_ID.';
    if (platform === 'ios' && !env.VITE_GOOGLE_IOS_CLIENT_ID) return 'Google sign-in on iPhone needs VITE_GOOGLE_IOS_CLIENT_ID.';
    return null;
  }
  if (platform === 'ios') return null; // Native Sign in with Apple needs only the app capability.
  if (!env.VITE_APPLE_SERVICE_ID || !env.VITE_APPLE_REDIRECT_URL) return 'Apple sign-in on the web needs VITE_APPLE_SERVICE_ID and VITE_APPLE_REDIRECT_URL.';
  return null;
}

let ready: Promise<void> | null = null;
function init() {
  ready ??= SocialLogin.initialize({
    google: missingSetup('google') ? undefined : {
      webClientId: env.VITE_GOOGLE_WEB_CLIENT_ID,
      iOSClientId: env.VITE_GOOGLE_IOS_CLIENT_ID,
      iOSServerClientId: env.VITE_GOOGLE_WEB_CLIENT_ID,
      mode: 'online',
    },
    apple: missingSetup('apple') ? undefined : {
      clientId: native ? undefined : env.VITE_APPLE_SERVICE_ID,
      redirectUrl: native ? '' : env.VITE_APPLE_REDIRECT_URL,
    },
  });
  return ready;
}

export async function signIn(provider: Provider): Promise<Session> {
  const missing = missingSetup(provider);
  if (missing) throw new Error(missing);
  await init();
  let session: Session;
  if (provider === 'google') {
    const { result } = await SocialLogin.login({ provider: 'google', options: { scopes: ['email', 'profile'] } });
    if (result.responseType !== 'online') throw new Error('Google returned no profile.');
    session = await exchange(provider, result.idToken, result.profile.name);
  } else {
    const { result } = await SocialLogin.login({ provider: 'apple', options: { scopes: ['email', 'name'] } });
    // Apple sends the name only on the very first sign-in, so keep it.
    const name = [result.profile.givenName, result.profile.familyName].filter(Boolean).join(' ') || null;
    session = await exchange(provider, result.idToken, name);
  }
  return session;
}

async function exchange(provider: SessionProvider, idToken: string | null, name: string | null, demoId?: string): Promise<Session> {
  if (provider !== 'demo' && !idToken) throw new Error('The sign-in sheet returned no ID token.');
  const result = await api<{ token: string; user: { id: string; name: string } }>('session', { body: { provider, idToken, name, demoId } });
  setToken(result.token);
  const session: Session = { provider, id: result.user.id, name: result.user.name };
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return session;
}

/** Development servers accept a demo account, so the app can be tried before the sign-in keys exist. */
export function demoSignIn() {
  const id = localStorage.getItem('nearby.demoId') ?? crypto.randomUUID().slice(0, 8);
  localStorage.setItem('nearby.demoId', id);
  return exchange('demo', null, 'You (demo)', id);
}

export function currentSession(): Session | null {
  if (!token()) return null;
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null'); } catch { return null; }
}

export async function signOut() {
  const session = currentSession();
  localStorage.removeItem(SESSION_KEY);
  setToken(null);
  if (session && session.provider !== 'demo') {
    const provider = session.provider;
    await init().then(() => SocialLogin.logout({ provider })).catch(() => {});
  }
}
