import { person, type Person } from './people';
import { currentSession } from './auth';

export const esc = (text: string) => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

export const initials = (name: string) =>
  name.replace(/\(.*?\)/g, '').trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() ?? '').join('');

export function avatar(p: Pick<Person, 'name' | 'tone'>, size = 36) {
  return `<span class="avatar" data-tone="${p.tone}" style="--size:${size}px" aria-hidden="true">${esc(initials(p.name))}</span>`;
}

export function me(): Person {
  const s = currentSession();
  return { id: 'me', name: s?.name || s?.email?.split('@')[0] || 'You', area: '', tone: 'talk' };
}
export const who = (id: string) => (id === 'me' ? me() : person(id));

/** "Now", "Tonight 8 pm", "Tomorrow 6:30 pm", "Sat 3:30 am", "12 Dec 5 pm". */
export function when(iso: string, now = new Date()) {
  const d = new Date(iso);
  const minutes = (d.getTime() - now.getTime()) / 60_000;
  if (minutes < 30 && minutes > -180) return 'Now';
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: d.getMinutes() ? '2-digit' : undefined }).replace(/\s/g, ' ').toLowerCase();
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(d) - day(now)) / 86_400_000);
  if (days === 0) return d.getHours() >= 17 ? `Tonight ${time}` : `Today ${time}`;
  if (days === 1) return `Tomorrow ${time}`;
  if (days > 1 && days < 7) return `${d.toLocaleDateString('en-IN', { weekday: 'short' })} ${time}`;
  return `${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} ${time}`;
}

export function ago(iso: string, now = Date.now()) {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m`;
  if (m < 1440) return `${Math.round(m / 60)}h`;
  return `${Math.round(m / 1440)}d`;
}
