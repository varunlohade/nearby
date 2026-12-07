// Social API: token checks, mutual contact matching, and who sees which plan.
// Runs against the in-memory store with a local RSA key standing in for Apple and Google.

import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { generateKeyPairSync, sign, type JsonWebKey } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { codeOf, sessionUser, setKeySource, socialApi, verifyIdToken, __test } from '../server/social';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...(publicKey.export({ format: 'jwk' }) as JsonWebKey), kid: 'test-key', alg: 'RS256' };
setKeySource(async () => [jwk]);

const GOOGLE_AUD = 'web-client.apps.googleusercontent.com';
const APPLE_AUD = 'world.nearby.app';

function token(claims: Record<string, unknown>, kid = 'test-key') {
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const body = `${enc({ alg: 'RS256', kid })}.${enc({ exp: Math.floor(Date.now() / 1000) + 600, ...claims })}`;
  return `${body}.${sign('RSA-SHA256', Buffer.from(body), privateKey).toString('base64url')}`;
}
const google = (sub: string, email: string) => token({ iss: 'https://accounts.google.com', aud: GOOGLE_AUD, sub, email, email_verified: true });
const apple = (sub: string, email?: string) => token({ iss: 'https://appleid.apple.com', aud: APPLE_AUD, sub, email, email_verified: 'true' });

describe('verifyIdToken', () => {
  it('accepts a valid Google token and returns the verified email', async () => {
    const id = await verifyIdToken('google', google('g1', 'A@Example.com'), [GOOGLE_AUD]);
    assert.deepEqual(id, { sub: 'g1', email: 'a@example.com', name: undefined });
  });
  it('rejects another app, another issuer, expiry, unknown keys and forged signatures', async () => {
    await assert.rejects(verifyIdToken('google', google('g1', 'a@x.com'), ['someone-else']), /another app/);
    await assert.rejects(verifyIdToken('apple', google('g1', 'a@x.com'), [GOOGLE_AUD]), /issuer/);
    await assert.rejects(verifyIdToken('google', token({ iss: 'accounts.google.com', aud: GOOGLE_AUD, sub: 'x', exp: 1 }), [GOOGLE_AUD]), /expired/);
    await assert.rejects(verifyIdToken('google', token({ iss: 'accounts.google.com', aud: GOOGLE_AUD, sub: 'x' }, 'other'), [GOOGLE_AUD]), /Unknown signing key/);
    const [h, , s] = google('g1', 'a@x.com').split('.');
    const forged = `${h}.${Buffer.from(JSON.stringify({ iss: 'accounts.google.com', aud: GOOGLE_AUD, sub: 'admin', exp: 9e9 })).toString('base64url')}.${s}`;
    await assert.rejects(verifyIdToken('google', forged, [GOOGLE_AUD]), /signature/);
  });
  it('ignores an unverified email', async () => {
    const t = token({ iss: 'https://accounts.google.com', aud: GOOGLE_AUD, sub: 'g2', email: 'b@x.com', email_verified: false });
    assert.equal((await verifyIdToken('google', t, [GOOGLE_AUD])).email, undefined);
  });
});

describe('sessions', () => {
  it('round-trips, and rejects tampering and expiry', () => {
    const t = __test.sessionToken('u' + 'a'.repeat(24), 'secret');
    assert.equal(sessionUser('Bearer ' + t, 'secret'), 'u' + 'a'.repeat(24));
    assert.equal(sessionUser('Bearer ' + t, 'other-secret'), null);
    assert.equal(sessionUser('Bearer ' + t.replace('ua', 'ub'), 'secret'), null);
    assert.equal(sessionUser('Bearer ' + t, 'secret', Date.now() + 61 * 86400_000), null);
  });
});

describe('social API', () => {
  let server: Server;
  let base = '';
  before(async () => {
    const api = socialApi({ secret: 'test-secret', googleAudiences: [GOOGLE_AUD], appleAudiences: [APPLE_AUD], allowDemo: true });
    server = createServer((req, res) => api(req, res, () => { res.statusCode = 404; res.end(); }));
    await new Promise<void>(r => server.listen(0, r));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/social/`;
  });
  after(() => server.close());

  const call = async (path: string, init: { method?: string; body?: unknown; as?: string } = {}) => {
    const response = await fetch(base + path, {
      method: init.method ?? (init.body ? 'POST' : 'GET'),
      headers: { 'Content-Type': 'application/json', ...(init.as ? { Authorization: 'Bearer ' + init.as } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
    return { status: response.status, data: await response.json() as any };
  };
  const signIn = async (body: object) => {
    const r = await call('session', { body });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    return r.data as { token: string; user: { id: string; name: string } };
  };
  const phone = (n: string) => codeOf(n.replace(/\D/g, '').slice(-10));
  const soon = () => new Date(Date.now() + 3600_000).toISOString();

  it('runs the whole social loop', async () => {
    // Sign-in: real-looking provider tokens; a forged one is refused.
    assert.equal((await call('session', { body: { provider: 'google', idToken: 'x.y.z' } })).status, 400);
    const asha = await signIn({ provider: 'google', idToken: google('asha', 'asha@example.com') });
    const ravi = await signIn({ provider: 'apple', idToken: apple('ravi'), name: 'Ravi Kumar' });
    const sam = await signIn({ provider: 'demo', demoId: 'sam', name: 'Sam' });
    assert.equal(ravi.user.name, 'Ravi Kumar');
    assert.equal((await call('feed')).status, 401);

    // Profiles: areas and own numbers; a number can't be claimed twice.
    assert.equal((await call('me', { method: 'PUT', as: asha.token, body: { area: 'Indiranagar', phone: phone('+91 98450 00001') } })).status, 200);
    assert.equal((await call('me', { method: 'PUT', as: ravi.token, body: { area: 'Jayanagar', phone: phone('98450 00002') } })).status, 200);
    assert.equal((await call('me', { method: 'PUT', as: sam.token, body: { area: 'indiranagar', phone: phone('98450 00001') } })).status, 409);

    // Ravi has Asha's email in his contacts; Asha has no contacts yet, so it is one-way.
    let r = await call('contacts', { as: ravi.token, body: { codes: [codeOf('asha@example.com'), 'not-a-code'] } });
    assert.deepEqual([r.data.matches.length, r.data.waiting], [0, 1]);
    // Asha has Ravi's number: now it is mutual, for both of them.
    r = await call('contacts', { as: asha.token, body: { codes: [phone('098450 00002'), phone('99999 12345')] } });
    assert.deepEqual(r.data.matches, [ravi.user.id]);
    assert.equal(r.data.people[ravi.user.id].name, 'Ravi Kumar');
    assert.equal((await call('feed', { as: ravi.token })).data.people[asha.user.id].circle, 'friends');

    // Family is only for friends; Asha marks Ravi, an id that is not a friend is dropped.
    r = await call('family', { method: 'PUT', as: asha.token, body: { ids: [ravi.user.id, sam.user.id] } });
    assert.deepEqual(r.data.family, [ravi.user.id]);

    // Plans: family-only, friends, and everyone nearby.
    const post = async (as: string, body: object) => (await call('plans', { as, body: { kind: 'dinner', area: 'Indiranagar', startsAt: soon(), ...body } })).data.plan;
    const family = await post(asha.token, { title: 'Family dinner at home', visibility: 'family' });
    const friends = await post(asha.token, { title: 'Trek on Saturday', visibility: 'friends', kind: 'trek' });
    const open = await post(asha.token, { title: 'Book club, all welcome', visibility: 'everyone', kind: 'bookclub' });
    assert.equal((await call('plans', { as: asha.token, body: { title: 'x', area: 'A', startsAt: soon() } })).status, 400);

    const seen = async (as: string) => (await call('feed', { as })).data.plans.map((p: { id: string }) => p.id).sort();
    assert.deepEqual(await seen(ravi.token), [family.id, friends.id, open.id].sort());
    // Sam is a stranger: only the open plan, because Sam's area matches.
    await call('me', { method: 'PUT', as: sam.token, body: { area: 'indiranagar' } });
    assert.deepEqual(await seen(sam.token), [open.id]);

    // Joining: Ravi can join the family plan, Sam cannot even see it.
    assert.deepEqual((await call(`plans/${family.id}/going`, { as: ravi.token, body: {} })).data.going, [ravi.user.id]);
    assert.equal((await call(`plans/${family.id}/going`, { as: sam.token, body: {} })).status, 404);
    assert.equal((await call(`plans/${open.id}/going`, { as: sam.token, body: {} })).status, 200);

    // Only the author deletes.
    assert.equal((await call(`plans/${friends.id}`, { method: 'DELETE', as: ravi.token })).status, 403);
    assert.equal((await call(`plans/${friends.id}`, { method: 'DELETE', as: asha.token })).status, 200);

    // Deleting an account removes its plans, friendships and joins.
    assert.equal((await call('me', { method: 'DELETE', as: asha.token })).status, 200);
    assert.equal((await call('feed', { as: asha.token })).status, 401);
    const ravisFeed = (await call('feed', { as: ravi.token })).data;
    assert.deepEqual(ravisFeed.plans, []);
    assert.equal(ravisFeed.people[asha.user.id], undefined);
  });

  it('answers the iPhone app with CORS headers', async () => {
    const response = await fetch(base + 'feed', { method: 'OPTIONS', headers: { Origin: 'capacitor://localhost' } });
    assert.equal(response.status, 204);
    assert.equal(response.headers.get('access-control-allow-origin'), 'capacitor://localhost');
    const other = await fetch(base + 'feed', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } });
    assert.equal(other.headers.get('access-control-allow-origin'), null);
  });
});

describe('demo seed (local development)', () => {
  it('matches the demo user with the seeded people and shows family plans', async () => {
    const { getStore } = await import('../server/store');
    const { seedDemo, DEMO_PHONE } = await import('../server/social-demo');
    await seedDemo(getStore());
    const api = socialApi({ secret: 's', googleAudiences: [], appleAudiences: [], allowDemo: true });
    const server = createServer((req, res) => api(req, res, () => res.end()));
    await new Promise<void>(r => server.listen(0, r));
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/social/`;
    const post = async (path: string, body: unknown, token?: string, method = 'POST') => (await fetch(base + path, {
      method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body),
    })).json() as Promise<any>;
    const code = (n: string) => codeOf(n.replace(/\D/g, '').slice(-10));
    const { token } = await post('session', { provider: 'demo', demoId: 'tester', name: 'Tester' });
    await post('me', { area: 'Indiranagar', phone: code(DEMO_PHONE) }, token, 'PUT');
    const sample = ['+91 99999 01001', '099999 01004', '9999901005', '+91 99999 02002'].map(code);
    const r = await post('contacts', { codes: sample }, token);
    assert.equal(r.matches.length, 3);
    assert.deepEqual(Object.values(r.codeFor).sort(), [sample[0], sample[1], sample[2]].sort());
    const feed = await (await fetch(base + 'feed', { headers: { Authorization: 'Bearer ' + token } })).json() as any;
    const titles = feed.plans.map((p: { title: string }) => p.title);
    assert.ok(titles.includes('Birthday dinner, everyone home by 8 please'), 'family plan from Mum');
    assert.ok(titles.includes('Book club: chapter six, then the debate'), 'everyone plan in the same area');
    assert.ok(!titles.some((t: string) => t.startsWith('Cousins')), 'Tara is not a contact, so her family plan stays hidden');
    server.close();
  });
});
