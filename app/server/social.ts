// Social API for the iPhone app (mobile/): accounts from Sign in with Apple or
// Google, friends found through contacts, and plans that friends and family see.
//
// Trust rules
// - An account exists only after the server has checked the Apple or Google ID
//   token against that provider's published keys (issuer, audience, expiry).
// - Contacts arrive as salted SHA-256 codes of normalised numbers and emails;
//   names never leave the phone. Codes of short numbers can be guessed by brute
//   force, so they are treated as personal data: kept per user, deleted with it.
// - The email code comes from the verified token, so it is trusted. The phone
//   code is typed by the user and NOT verified (no SMS yet), so two people only
//   become friends when each has the other in their contacts (mutual match).
// - Family is the author's choice: a family-only plan reaches the people its
//   author marked as family, and nobody else.
//
// Redis layout (see store.ts):
//   suser:<uid>        User
//   semail             hash  code -> uid     (verified email codes)
//   sphone             hash  code -> uid     (self-declared phone codes, first claim wins)
//   scontacts:<uid>    string[]              (the user's contact codes)
//   sfriends:<uid>     string[]              (mutual matches, kept in both directions)
//   sfamily:<uid>      string[]              (uids this user marked as family)
//   splans             hash  id -> Plan

import { createHash, createHmac, createPublicKey, randomBytes, timingSafeEqual, verify as verifySignature, type JsonWebKey } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { allow, clientIp, getStore } from './store.js';

type Next = (error?: unknown) => void;
export type Visibility = 'family' | 'friends' | 'everyone';
export type Circle = 'family' | 'friends' | 'nearby';

export interface User { id: string; name: string; area: string; tone: string; provider: string; created: number; phone?: string; email?: string }
export interface Plan {
  id: string; author: string; kind: string; title: string; area: string; startsAt: string;
  visibility: Visibility; photo?: string; going: string[]; createdAt: string;
}

export interface SocialConfig {
  secret: string;
  googleAudiences: string[];   // Google OAuth client IDs (iOS and web)
  appleAudiences: string[];    // iOS bundle ID and the web Services ID
  allowDemo: boolean;          // local development only: accounts without a provider token
  seedDemo?: boolean;          // with allowDemo: add the demo people and plans (server/social-demo.ts)
}

const SALT = 'nearby.v1:';
const TONES = ['talk', 'sport', 'culture', 'social', 'wellness', 'help'];
const PLAN_KINDS = ['party', 'concert', 'trek', 'bookclub', 'dinner', 'meetup', 'sport', 'chill'];
const PHOTOS = ['party', 'concert', 'trek', 'bookclub', 'dinner', 'meetup', 'run', 'campfire', 'toast', 'books'];
const SESSION_DAYS = 60;
// The sample number (+91 99999 00000) that demo accounts use on development servers.
const DEMO_PHONE_CODE = createHash('sha256').update(SALT + '9999900000').digest('hex');

export const codeOf = (value: string) => createHash('sha256').update(SALT + value).digest('hex');
const isCode = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const clean = (value: unknown, max: number) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';

// ---------------------------------------------------------------- ID tokens

interface Provider { issuer: string[]; jwks: string }
const PROVIDERS: Record<'google' | 'apple', Provider> = {
  google: { issuer: ['https://accounts.google.com', 'accounts.google.com'], jwks: 'https://www.googleapis.com/oauth2/v3/certs' },
  apple: { issuer: ['https://appleid.apple.com'], jwks: 'https://appleid.apple.com/auth/keys' },
};

type Jwk = JsonWebKey & { kid?: string };
const keyCache = new Map<string, { keys: Jwk[]; until: number }>();
let fetchKeys = async (url: string): Promise<Jwk[]> => {
  const cached = keyCache.get(url);
  if (cached && cached.until > Date.now()) return cached.keys;
  const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`Key fetch failed (${response.status})`);
  const keys = ((await response.json()) as { keys: Jwk[] }).keys;
  keyCache.set(url, { keys, until: Date.now() + 3600_000 });
  return keys;
};
/** Tests swap in their own key source. */
export function setKeySource(source: (url: string) => Promise<Jwk[]>) { fetchKeys = source; }

export interface Identity { sub: string; email?: string; name?: string }

/** Verifies an RS256 ID token from Apple or Google and returns who it is for. */
export async function verifyIdToken(provider: 'google' | 'apple', token: string, audiences: string[], now = Date.now()): Promise<Identity> {
  if (!audiences.length) throw new Error(`${provider} sign-in is not configured on the server`);
  const [h, p, s] = token.split('.');
  if (!h || !p || !s) throw new Error('Malformed token');
  const header = JSON.parse(Buffer.from(h, 'base64url').toString()) as { alg?: string; kid?: string };
  if (header.alg !== 'RS256') throw new Error('Unexpected token algorithm');
  const conf = PROVIDERS[provider];
  const jwk = (await fetchKeys(conf.jwks)).find(k => k.kid === header.kid);
  if (!jwk) throw new Error('Unknown signing key');
  const ok = verifySignature('RSA-SHA256', Buffer.from(`${h}.${p}`), createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(s, 'base64url'));
  if (!ok) throw new Error('Bad token signature');
  const claims = JSON.parse(Buffer.from(p, 'base64url').toString()) as Record<string, unknown>;
  if (!conf.issuer.includes(String(claims.iss))) throw new Error('Wrong token issuer');
  const aud = Array.isArray(claims.aud) ? claims.aud.map(String) : [String(claims.aud)];
  if (!aud.some(a => audiences.includes(a))) throw new Error('Token is for another app');
  if (typeof claims.exp !== 'number' || claims.exp * 1000 < now - 60_000) throw new Error('Token expired');
  if (typeof claims.sub !== 'string' || !claims.sub) throw new Error('Token has no subject');
  const verified = claims.email_verified === true || claims.email_verified === 'true';
  return {
    sub: claims.sub,
    email: verified && typeof claims.email === 'string' ? claims.email.toLowerCase() : undefined,
    name: typeof claims.name === 'string' ? claims.name : undefined,
  };
}

// ---------------------------------------------------------------- sessions

function sessionToken(uid: string, secret: string, now = Date.now()) {
  const body = `${uid}.${Math.floor(now / 1000) + SESSION_DAYS * 86400}`;
  return `${body}.${createHmac('sha256', secret).update('social:' + body).digest('base64url')}`;
}
export function sessionUser(header: string | undefined, secret: string, now = Date.now()): string | null {
  const m = /^Bearer (u[a-f0-9]{24})\.(\d+)\.([\w-]{43})$/.exec(header ?? '');
  if (!m) return null;
  const expected = createHmac('sha256', secret).update(`social:${m[1]}.${m[2]}`).digest('base64url');
  if (expected.length !== m[3].length || !timingSafeEqual(Buffer.from(expected), Buffer.from(m[3]))) return null;
  return Number(m[2]) * 1000 > now ? m[1] : null;
}

// ---------------------------------------------------------------- rules

/** May `viewer` see `plan`? Friends must be mutual; family is the author's list. */
export function canSee(plan: Plan, viewer: User, ctx: { friends: Set<string>; authorFamily: (author: string) => Set<string> }) {
  if (plan.author === viewer.id) return true;
  const friend = ctx.friends.has(plan.author);
  if (plan.visibility === 'family') return friend && ctx.authorFamily(plan.author).has(viewer.id);
  if (plan.visibility === 'friends') return friend;
  const sameArea = !!viewer.area && plan.area.toLowerCase() === viewer.area.toLowerCase();
  return friend || sameArea;
}

function nextPlanTime(value: unknown) {
  const t = Date.parse(String(value));
  if (!Number.isFinite(t)) throw new Error('Pick when it happens');
  if (t < Date.now() - 6 * 3600_000 || t > Date.now() + 90 * 86400_000) throw new Error('Plans can be up to 90 days ahead');
  return new Date(t).toISOString();
}

// ---------------------------------------------------------------- data access

const store = () => getStore();
const user = (id: string) => store().get<User>('suser:' + id);
const list = async (key: string) => (await store().get<string[]>(key)) ?? [];

async function addFriend(a: string, b: string) {
  for (const [x, y] of [[a, b], [b, a]]) {
    const friends = await list('sfriends:' + x);
    if (!friends.includes(y)) await store().set('sfriends:' + x, [...friends, y]);
  }
}

/** The codes that identify a user to others: verified email and claimed phone. */
const ownCodes = (u: User) => [u.email, u.phone].filter(Boolean) as string[];

async function uploadContacts(me: User, codes: string[]) {
  await store().set('scontacts:' + me.id, codes);
  const [emails, phones] = await Promise.all([store().hgetall<string>('semail'), store().hgetall<string>('sphone')]);
  const matched = new Map<string, string>(); // uid -> the contact code that matched
  for (const c of codes) { const uid = emails[c] ?? phones[c]; if (uid && uid !== me.id && !matched.has(uid)) matched.set(uid, c); }
  const mine = ownCodes(me);
  const mutual: string[] = [];
  const codeFor: Record<string, string> = {};
  let waiting = 0;
  for (const [uid, c] of matched) {
    const theirs = new Set(await list('scontacts:' + uid));
    if (mine.some(own => theirs.has(own))) { mutual.push(uid); codeFor[uid] = c; await addFriend(me.id, uid); }
    else waiting++;
  }
  return { mutual, waiting, codeFor };
}

async function publicPeople(ids: Iterable<string>, viewer: User, friends: Set<string>, family: Set<string>) {
  const out: Record<string, { name: string; tone: string; area: string; circle: Circle | 'me' }> = {};
  for (const id of new Set(ids)) {
    const u = id === viewer.id ? viewer : await user(id);
    if (!u) continue;
    out[id] = { name: u.name, tone: u.tone, area: u.area,
      circle: id === viewer.id ? 'me' : family.has(id) ? 'family' : friends.has(id) ? 'friends' : 'nearby' };
  }
  return out;
}

async function feed(me: User) {
  const friends = new Set(await list('sfriends:' + me.id));
  const myFamily = new Set(await list('sfamily:' + me.id));
  const all = Object.values(await store().hgetall<Plan>('splans'));
  const now = Date.now();
  const families = new Map<string, Set<string>>();
  for (const author of new Set(all.map(p => p.author))) families.set(author, new Set(await list('sfamily:' + author)));
  const plans = all
    .filter(p => Date.parse(p.startsAt) > now - 6 * 3600_000)
    .filter(p => canSee(p, me, { friends, authorFamily: a => families.get(a) ?? new Set() }))
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
    .slice(0, 200);
  const people = await publicPeople([me.id, ...friends, ...plans.flatMap(p => [p.author, ...p.going])], me, friends, myFamily);
  return { me: { id: me.id, name: me.name, area: me.area, tone: me.tone, hasPhone: !!me.phone }, people, plans };
}

async function deleteAccount(me: User) {
  const s = store();
  for (const f of await list('sfriends:' + me.id)) await s.set('sfriends:' + f, (await list('sfriends:' + f)).filter(x => x !== me.id));
  if (me.email) await s.hdel('semail', me.email);
  if (me.phone && (await s.hget<string>('sphone', me.phone)) === me.id) await s.hdel('sphone', me.phone);
  const plans = await s.hgetall<Plan>('splans');
  for (const p of Object.values(plans)) {
    if (p.author === me.id) await s.hdel('splans', p.id);
    else if (p.going.includes(me.id)) await s.hset('splans', p.id, { ...p, going: p.going.filter(x => x !== me.id) });
  }
  await s.del('suser:' + me.id, 'scontacts:' + me.id, 'sfriends:' + me.id, 'sfamily:' + me.id);
}

// ---------------------------------------------------------------- HTTP

async function readJson(req: IncomingMessage, limit: number): Promise<Record<string, unknown>> {
  let raw = '';
  for await (const chunk of req) { raw += chunk; if (raw.length > limit) throw Object.assign(new Error('Request too large'), { status: 413 }); }
  return raw ? JSON.parse(raw) : {};
}

// The iPhone app's web view runs at capacitor://localhost; the dev server on localhost.
const allowedOrigin = (origin: string) => /^(capacitor|ionic):\/\/localhost$|^https?:\/\/localhost(:\d+)?$|^https:\/\/[\w.-]+\.vercel\.app$/.test(origin);

export function socialConfigFromEnv(env: Record<string, string | undefined>): SocialConfig {
  const split = (v?: string) => (v ?? '').split(',').map(s => s.trim()).filter(Boolean);
  const secret = env.SOCIAL_SECRET || env.IDENTITY_SECRET || env.NEXCONN_APP_SECRET || '';
  if (!secret && env.VERCEL) console.warn('[social] No SOCIAL_SECRET: sessions end when the function restarts.');
  return {
    secret: secret || randomBytes(32).toString('hex'),
    googleAudiences: split(env.GOOGLE_CLIENT_IDS),
    appleAudiences: split(env.APPLE_AUDIENCES),
    allowDemo: env.SOCIAL_ALLOW_DEMO === '1' || (!env.VERCEL && env.NODE_ENV !== 'production'),
    seedDemo: env.SOCIAL_DEMO_SEED !== '0',
  };
}

export function socialApi(config: SocialConfig) {
  if (config.allowDemo && config.seedDemo) void import('./social-demo.js').then(m => m.seedDemo(store())).catch(error => console.error('[social] demo seed', error));
  return async (req: IncomingMessage, res: ServerResponse, next: Next) => {
    const url = new URL(req.url ?? '/', 'http://local');
    const path = url.pathname;
    if (!path.startsWith('/api/social/')) return next();
    const origin = String(req.headers.origin ?? '');
    const cors: Record<string, string> = allowedOrigin(origin)
      ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE', Vary: 'Origin' }
      : {};
    const send = (status: number, data: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors });
      res.end(JSON.stringify(data));
    };
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }

    try {
      const route = path.slice('/api/social/'.length);
      const ip = clientIp(req.headers);

      // Sign in: exchange a provider ID token for a session.
      if (route === 'session' && req.method === 'POST') {
        if (!(await allow('social-session:' + ip, 30, 600))) return send(429, { error: 'Too many sign-ins, try again in a few minutes' });
        const body = await readJson(req, 8000);
        const provider = String(body.provider);
        let identity: Identity;
        if (provider === 'google') identity = await verifyIdToken('google', String(body.idToken ?? ''), config.googleAudiences);
        else if (provider === 'apple') identity = await verifyIdToken('apple', String(body.idToken ?? ''), config.appleAudiences);
        else if (provider === 'demo' && config.allowDemo) identity = { sub: clean(body.demoId, 40) || randomBytes(8).toString('hex') };
        else return send(400, { error: 'Unknown sign-in provider' });
        const uid = 'u' + createHash('sha256').update(`${provider}:${identity.sub}`).digest('hex').slice(0, 24);
        let u = await user(uid);
        const name = clean(body.name, 40) || identity.name || u?.name || (identity.email ? identity.email.split('@')[0] : 'New friend');
        if (!u) u = { id: uid, name, area: '', tone: TONES[parseInt(uid.slice(1, 3), 16) % TONES.length], provider, created: Date.now() };
        else if (clean(body.name, 40)) u.name = name; // Apple sends the name only on first sign-in
        if (identity.email) {
          u.email = codeOf(identity.email);
          await store().hset('semail', u.email, uid);
        }
        await store().set('suser:' + uid, u);
        return send(200, { token: sessionToken(uid, config.secret), user: { id: uid, name: u.name } });
      }

      const uid = sessionUser(req.headers.authorization, config.secret);
      if (!uid) return send(401, { error: 'Sign in again' });
      const me = await user(uid);
      if (!me) return send(401, { error: 'Account not found' });
      if (!(await allow('social:' + uid, 240, 60))) return send(429, { error: 'Slow down a little' });

      if (route === 'feed' && req.method === 'GET') return send(200, await feed(me));

      // Profile: name, area, own phone code.
      if (route === 'me' && req.method === 'PUT') {
        const body = await readJson(req, 4000);
        if (typeof body.name === 'string' && clean(body.name, 40).length >= 2) me.name = clean(body.name, 40);
        if (typeof body.area === 'string') me.area = clean(body.area, 40);
        if (config.allowDemo && body.phone === DEMO_PHONE_CODE) me.phone = body.phone; // shared by every demo account, never indexed
        else if (isCode(body.phone) && body.phone !== me.phone) {
          const holder = await store().hget<string>('sphone', body.phone);
          if (holder && holder !== me.id) return send(409, { error: 'That number is already linked to another account' });
          if (me.phone) await store().hdel('sphone', me.phone);
          me.phone = body.phone;
          await store().hset('sphone', body.phone, me.id);
        }
        await store().set('suser:' + me.id, me);
        return send(200, { ok: true });
      }
      if (route === 'me' && req.method === 'DELETE') { await deleteAccount(me); return send(200, { ok: true }); }

      // Contacts: codes in, mutual matches out.
      if (route === 'contacts' && req.method === 'POST') {
        if (!(await allow('social-contacts:' + uid, 10, 3600))) return send(429, { error: 'Contacts were checked a lot recently, try later' });
        const body = await readJson(req, 400_000);
        const codes = Array.isArray(body.codes) ? [...new Set(body.codes.filter(isCode))].slice(0, 5000) : [];
        const { mutual, waiting, codeFor } = await uploadContacts(me, codes);
        if (config.allowDemo && mutual.some(id => id.startsWith('udemo'))) await (await import('./social-demo.js')).linkDemoFamily(store(), me.id);
        const friends = new Set(await list('sfriends:' + me.id));
        const family = new Set(await list('sfamily:' + me.id));
        // codeFor tells the phone which of its own contacts matched, so it can offer invites to the rest.
        return send(200, { matches: mutual, waiting, codeFor, people: await publicPeople(mutual, me, friends, family) });
      }

      // Family: the friends who see my family-only plans.
      if (route === 'family' && req.method === 'PUT') {
        const body = await readJson(req, 20000);
        const friends = new Set(await list('sfriends:' + me.id));
        const family = Array.isArray(body.ids) ? body.ids.map(String).filter(id => friends.has(id)).slice(0, 200) : [];
        await store().set('sfamily:' + me.id, family);
        return send(200, { family });
      }

      if (route === 'plans' && req.method === 'POST') {
        if (!(await allow('social-post:' + uid, 30, 3600))) return send(429, { error: 'That is a lot of plans for one hour' });
        const body = await readJson(req, 4000);
        const kind = PLAN_KINDS.includes(String(body.kind)) ? String(body.kind) : 'meetup';
        const title = clean(body.title, 90);
        const area = clean(body.area, 40);
        const visibility = (['family', 'friends', 'everyone'] as const).find(v => v === body.visibility) ?? 'friends';
        if (title.length < 3) return send(400, { error: 'Say a bit more about the plan' });
        if (!area) return send(400, { error: 'Add the area' });
        const plan: Plan = {
          id: 'p' + randomBytes(8).toString('hex'), author: me.id, kind, title, area, visibility,
          startsAt: nextPlanTime(body.startsAt), photo: PHOTOS.includes(String(body.photo)) ? String(body.photo) : undefined,
          going: [], createdAt: new Date().toISOString(),
        };
        await store().hset('splans', plan.id, plan);
        return send(201, { plan });
      }

      const planRoute = /^plans\/(p[a-f0-9]{16})(\/going)?$/.exec(route);
      if (planRoute) {
        const plan = await store().hget<Plan>('splans', planRoute[1]);
        if (!plan) return send(404, { error: 'That plan is gone' });
        if (planRoute[2] && req.method === 'POST') {
          const friends = new Set(await list('sfriends:' + me.id));
          const authorFamily = new Set(await list('sfamily:' + plan.author));
          if (!canSee(plan, me, { friends, authorFamily: () => authorFamily })) return send(404, { error: 'That plan is gone' });
          plan.going = plan.going.includes(me.id) ? plan.going.filter(x => x !== me.id) : [...plan.going, me.id].slice(0, 500);
          await store().hset('splans', plan.id, plan);
          return send(200, { going: plan.going });
        }
        if (!planRoute[2] && req.method === 'DELETE') {
          if (plan.author !== me.id) return send(403, { error: 'Only the author can delete a plan' });
          await store().hdel('splans', plan.id);
          return send(200, { ok: true });
        }
      }
      return send(404, { error: 'Not found' });
    } catch (error) {
      const status = (error as { status?: number }).status ?? 400;
      return send(status, { error: (error as Error).message || 'Something went wrong' });
    }
  };
}

export const __test = { sessionToken };
