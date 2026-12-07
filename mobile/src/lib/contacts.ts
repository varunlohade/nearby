// Find friends from the address book without uploading it.
// Each phone number and email is normalised and turned into a salted SHA-256
// code on the phone. Only the codes go to the server (POST /api/social/contacts);
// names and the rest of each contact never leave the phone. Friends are mutual:
// someone shows up only when they also have you in their contacts.

import { Capacitor } from '@capacitor/core';
import { CapacitorContacts } from '@capgo/capacitor-contacts';
import { api } from './api';
import type { Person } from './people';

export interface Contact { name: string; phones: string[]; emails: string[] }
export interface ContactsResult { contacts: Contact[]; source: 'device' | 'picker' | 'sample' }

const SALT = 'nearby.v1:'; // the server uses the same salt for its own codes

/** Last 10 digits, so "+91 99999 01001", "099999 01001" and "9999901001" agree. */
export function normalisePhone(raw: string) { return raw.replace(/\D/g, '').slice(-10); }
export const normaliseEmail = (raw: string) => raw.trim().toLowerCase();

export async function code(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(SALT + value));
  return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** Ask for permission and read name, phones and emails. */
export async function readContacts(): Promise<ContactsResult> {
  if (Capacitor.isNativePlatform()) {
    const permission = await CapacitorContacts.requestPermissions({ permissions: ['readContacts'] });
    // 'limited' is iOS 18's "share some contacts": match the ones the user picked.
    if (permission.readContacts !== 'granted' && permission.readContacts !== 'limited') throw new Error('denied');
    const { contacts } = await CapacitorContacts.getContacts({
      fields: ['givenName', 'familyName', 'displayName', 'phoneNumbers', 'emailAddresses'],
    });
    return {
      source: 'device',
      contacts: contacts.map(c => ({
        name: c.displayName || [c.givenName, c.familyName].filter(Boolean).join(' ') || 'Unnamed',
        phones: (c.phoneNumbers ?? []).map(p => p.value).filter(Boolean),
        emails: (c.emailAddresses ?? []).map(e => e.value).filter(Boolean),
      })),
    };
  }
  // Chrome on Android has a contact picker; other browsers cannot read contacts.
  const picker = (navigator as Navigator & { contacts?: { select(props: string[], o: { multiple: boolean }): Promise<{ name?: string[]; tel?: string[]; email?: string[] }[]> } }).contacts;
  if (picker) {
    const picked = await picker.select(['name', 'tel', 'email'], { multiple: true });
    return { source: 'picker', contacts: picked.map(p => ({ name: p.name?.[0] ?? 'Unnamed', phones: p.tel ?? [], emails: p.email ?? [] })) };
  }
  return { source: 'sample', contacts: SAMPLE_CONTACTS };
}

export interface Match { person: Person; contact: Contact }

export async function findPeople(contacts: Contact[]) {
  const byCode = new Map<string, Contact>();
  for (const contact of contacts) {
    for (const phone of contact.phones) { const n = normalisePhone(phone); if (n.length >= 8) byCode.set(await code(n), contact); }
    for (const email of contact.emails) byCode.set(await code(normaliseEmail(email)), contact);
  }
  const result = await api<{ matches: string[]; waiting: number; codeFor: Record<string, string>; people: Record<string, Omit<Person, 'id'>> }>(
    'contacts', { body: { codes: [...byCode.keys()] } });
  const matched = new Set<Contact>();
  const matches: Match[] = result.matches.map(id => {
    const contact = byCode.get(result.codeFor[id])!;
    matched.add(contact);
    return { person: { id, ...result.people[id] }, contact };
  });
  const invite = contacts.filter(c => !matched.has(c) && c.phones.length);
  return { matches, invite, waiting: result.waiting };
}

// Shown in browsers that cannot read contacts, so the flow can be tried. The
// first eight are the demo people a development server seeds (server/social-demo.ts).
export const SAMPLE_OWN_NUMBER = '+91 99999 00000';
const SAMPLE_CONTACTS: Contact[] = [
  { name: 'Riya Sharma', phones: ['+91 99999 01001'], emails: [] },
  { name: 'Kabir', phones: ['099999 01002'], emails: [] },
  { name: 'Arjun Rao', phones: ['9999901003'], emails: [] },
  { name: 'Mum', phones: ['+91 99999 01004'], emails: [] },
  { name: 'Dad', phones: ['+91 99999 01005'], emails: [] },
  { name: 'Tara', phones: ['+91 99999 01006'], emails: [] },
  { name: 'Nikhil', phones: ['+91 99999 01007'], emails: [] },
  { name: 'Zoya Khan', phones: ['+91 99999 01008'], emails: [] },
  { name: 'Meera (school)', phones: ['+91 99999 02001'], emails: [] },
  { name: 'Rohan Gupta', phones: ['+91 99999 02002'], emails: [] },
  { name: 'Aunty Lata', phones: ['+91 99999 02003'], emails: [] },
];
