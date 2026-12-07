// The app's view of the server: the feed (people and plans) plus small local
// preferences. Every change goes to the server first, then the feed reloads.

import { api } from './api';
import type { Activity, Person, Visibility } from './people';

interface Feed { me: Person & { hasPhone: boolean }; people: Record<string, Omit<Person, 'id'>>; plans: Activity[] }

let feed: Feed | null = null;
const listeners = new Set<() => void>();
export const onChange = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const changed = () => listeners.forEach(fn => fn());

export async function load() {
  feed = await api<Feed>('feed');
  changed();
  return feed;
}
export const current = () => feed;
export const person = (id: string): Person | undefined => feed?.people[id] && { id, ...feed.people[id] };

// Onboarding is per device: it decides whether to show "Find your people" first.
const ONBOARDED = 'nearby.onboarded';
export const onboarded = () => localStorage.getItem(ONBOARDED) === '1';
export const setOnboarded = (value: boolean) => value ? localStorage.setItem(ONBOARDED, '1') : localStorage.removeItem(ONBOARDED);

export async function saveProfile(profile: { name?: string; area?: string; phone?: string }) {
  await api('me', { method: 'PUT', body: profile });
  if (feed) await load();
}
export const setFamily = (ids: string[]) => api<{ family: string[] }>('family', { method: 'PUT', body: { ids } });

export async function toggleGoing(id: string) { await api(`plans/${id}/going`, { body: {} }); await load(); }
export async function post(plan: { kind: string; title: string; area: string; startsAt: string; visibility: Visibility; photo?: string }) {
  await api('plans', { body: plan }); await load();
}
export async function remove(id: string) { await api(`plans/${id}`, { method: 'DELETE' }); await load(); }
export async function deleteAccount() { await api('me', { method: 'DELETE' }); feed = null; setOnboarded(false); }
export function clear() { feed = null; }
