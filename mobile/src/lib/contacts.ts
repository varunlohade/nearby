// Find friends from the address book without uploading it.
// Each phone number and email is normalised and turned into a SHA-256 code on
// the phone; only codes are compared. Today the comparison runs on the device
// against the demo directory. With a backend, `matchCodes` becomes one POST of
// the codes and nothing else about the contact leaves the phone.

import { Capacitor } from '@capacitor/core';
import { CapacitorContacts } from '@capgo/capacitor-contacts';
import { DIRECTORY, type Person } from './people';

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

/** Compares codes only. Replace the body with a server call once there is one. */
async function matchCodes(codes: Set<string>): Promise<Map<string, Person>> {
  const found = new Map<string, Person>();
  for (const p of DIRECTORY) if (p.phone) {
    const c = await code(normalisePhone(p.phone));
    if (codes.has(c)) found.set(c, p);
  }
  return found;
}

export async function findPeople(contacts: Contact[]) {
  const byCode = new Map<string, Contact>();
  for (const contact of contacts) {
    for (const phone of contact.phones) { const n = normalisePhone(phone); if (n.length >= 8) byCode.set(await code(n), contact); }
    for (const email of contact.emails) byCode.set(await code(normaliseEmail(email)), contact);
  }
  const found = await matchCodes(new Set(byCode.keys()));
  const matches: Match[] = [];
  const matched = new Set<Contact>();
  for (const [c, person] of found) {
    const contact = byCode.get(c)!;
    if (matched.has(contact)) continue;
    matched.add(contact);
    matches.push({ person, contact });
  }
  const invite = contacts.filter(c => !matched.has(c) && c.phones.length);
  return { matches, invite };
}

// Shown in browsers that cannot read contacts, so the flow can be tried.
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
