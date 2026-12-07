// Everything the app remembers, kept in localStorage until there is a backend.

import { seedActivities, type Activity, type Circle, type Person } from './people';

interface State {
  onboarded: boolean;
  myArea: string;
  circles: Record<string, Circle>;   // person id -> family | friends (from contacts)
  activities: Activity[];
  invited: string[];                 // contact names already invited
}

const KEY = 'nearby.state.v1';
const fresh = (): State => ({ onboarded: false, myArea: 'Indiranagar', circles: {}, activities: seedActivities(), invited: [] });

let state: State = load();
function load(): State {
  try { return { ...fresh(), ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return fresh(); }
}
function save() { localStorage.setItem(KEY, JSON.stringify(state)); listeners.forEach(fn => fn()); }

const listeners = new Set<() => void>();
export const onChange = (fn: () => void) => { listeners.add(fn); return () => listeners.delete(fn); };
export const get = () => state;

export function finishOnboarding(people: { person: Person; circle: Circle }[]) {
  for (const { person, circle } of people) state.circles[person.id] = circle;
  state.onboarded = true;
  save();
}
export function setCircle(id: string, circle: Circle) { state.circles[id] = circle; save(); }
export function markInvited(name: string) { if (!state.invited.includes(name)) state.invited.push(name); save(); }
export function setArea(area: string) { state.myArea = area; save(); }

/** Family, friends (people from your contacts) or nearby (anyone else). */
export const circleOf = (id: string): Circle => state.circles[id] ?? 'nearby';

/** What I may see: family posts only reach family, friends posts reach my contacts. */
export function visible(activity: Activity) {
  if (activity.authorId === 'me') return true;
  const circle = circleOf(activity.authorId);
  if (activity.visibility === 'everyone') return true;
  if (activity.visibility === 'friends') return circle !== 'nearby';
  return circle === 'family';
}

export function toggleGoing(id: string) {
  const a = state.activities.find(x => x.id === id);
  if (!a) return;
  a.going = a.going.includes('me') ? a.going.filter(x => x !== 'me') : [...a.going, 'me'];
  save();
}
export function post(activity: Omit<Activity, 'id' | 'authorId' | 'going' | 'createdAt'>) {
  state.activities.unshift({ ...activity, id: `m${Date.now()}`, authorId: 'me', going: [], createdAt: new Date().toISOString() });
  save();
}
export function remove(id: string) { state.activities = state.activities.filter(a => a.id !== id); save(); }
export function reset() { state = fresh(); save(); }
