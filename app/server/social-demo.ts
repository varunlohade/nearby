// Local development only (SOCIAL_ALLOW_DEMO): a few people and plans so the app
// can be tried end to end. They have the demo user's number (+91 99999 00000)
// in their contacts, and the app's sample contacts have theirs, so matching is
// mutual exactly as it would be between real people. Never runs on Vercel
// unless SOCIAL_ALLOW_DEMO=1 is set there.

import type { Store } from './store.js';
import { codeOf, type Plan, type User } from './social.js';

const phone = (n: string) => codeOf(n.replace(/\D/g, '').slice(-10));
export const DEMO_PHONE = '+91 99999 00000';

const PEOPLE: [id: string, name: string, area: string, tone: string, number: string][] = [
  ['udemo00000000000000000001', 'Riya Sharma', 'Indiranagar', 'social', '+91 99999 01001'],
  ['udemo00000000000000000002', 'Kabir Mehta', 'Koramangala', 'culture', '+91 99999 01002'],
  ['udemo00000000000000000003', 'Arjun Rao', 'HSR Layout', 'talk', '+91 99999 01003'],
  ['udemo00000000000000000004', 'Mum', 'Jayanagar', 'help', '+91 99999 01004'],
  ['udemo00000000000000000005', 'Dad', 'Jayanagar', 'sport', '+91 99999 01005'],
  ['udemo00000000000000000006', 'Tara', 'Whitefield', 'wellness', '+91 99999 01006'],
  ['udemo00000000000000000007', 'Nikhil Iyer', 'Indiranagar', 'sport', '+91 99999 01007'],
  ['udemo00000000000000000008', 'Ananya Bose', 'Indiranagar', 'talk', '+91 99999 03001'], // not in the demo contacts
];
const FAMILY = ['udemo00000000000000000004', 'udemo00000000000000000005', 'udemo00000000000000000006'];

export async function seedDemo(store: Store) {
  if (await store.get('suser:' + PEOPLE[0][0])) return;
  const ids = PEOPLE.map(p => p[0]);
  for (const [id, name, area, tone, number] of PEOPLE) {
    const user: User = { id, name, area, tone, provider: 'demo', created: Date.now(), phone: phone(number) };
    await store.set('suser:' + id, user);
    await store.hset('sphone', user.phone!, id);
    const knowsDemoUser = id !== 'udemo00000000000000000008';
    await store.set('scontacts:' + id, knowsDemoUser ? [phone(DEMO_PHONE), ...PEOPLE.filter(p => p[0] !== id).map(p => phone(p[4]))] : []);
  }
  // The family knows each other, and has the demo user marked as family.
  for (const id of ids) await store.set('sfriends:' + id, ids.filter(x => x !== id));
  for (const id of FAMILY) await store.set('sfamily:' + id, FAMILY.filter(x => x !== id));
  const at = (days: number, hour: number, minute = 0) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, minute, 0, 0); return d.toISOString(); };
  const plans: Omit<Plan, 'createdAt'>[] = [
    { id: 'p0000000000000001', author: ids[1], kind: 'party', title: 'Saturday at mine. 14 people so far', area: 'Koramangala', startsAt: at(2, 20), visibility: 'friends', photo: 'party', going: [ids[0], ids[6]] },
    { id: 'p0000000000000002', author: ids[3], kind: 'dinner', title: 'Birthday dinner, everyone home by 8 please', area: 'Jayanagar', startsAt: at(0, 21), visibility: 'family', photo: 'dinner', going: [ids[4], ids[5]] },
    { id: 'p0000000000000003', author: ids[0], kind: 'concert', title: 'Got two extra passes for tonight’s gig', area: 'Whitefield', startsAt: at(0, 22), visibility: 'friends', photo: 'concert', going: [ids[2]] },
    { id: 'p0000000000000004', author: ids[7], kind: 'bookclub', title: 'Book club: chapter six, then the debate', area: 'Indiranagar', startsAt: at(1, 18, 30), visibility: 'everyone', photo: 'bookclub', going: [] },
    { id: 'p0000000000000005', author: ids[2], kind: 'trek', title: 'Sunrise trek to Skandagiri, leaving 3:30', area: 'HSR Layout', startsAt: at(3, 3, 30), visibility: 'friends', photo: 'trek', going: [ids[6]] },
    { id: 'p0000000000000006', author: ids[5], kind: 'meetup', title: 'Cousins catch-up, first time since the wedding', area: 'Whitefield', startsAt: at(1, 17), visibility: 'family', photo: 'meetup', going: [ids[3]] },
  ];
  for (const p of plans) await store.hset('splans', p.id, { ...p, createdAt: new Date(Date.now() - 3600_000).toISOString() });
}

/** Demo family members add a newly matched demo user to their family lists. */
export async function linkDemoFamily(store: Store, uid: string) {
  for (const id of FAMILY) {
    const family = (await store.get<string[]>('sfamily:' + id)) ?? [];
    if (!family.includes(uid)) await store.set('sfamily:' + id, [...family, uid]);
  }
}
