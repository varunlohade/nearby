// Shapes shared with the server (../app/server/social.ts) and the kinds of plan.

export type Circle = 'family' | 'friends' | 'nearby';
export type Visibility = 'family' | 'friends' | 'everyone';

export interface Person {
  id: string;
  name: string;
  area: string;
  tone: string;         // avatar colour, one of the category tones
  circle?: Circle | 'me';
}

export interface Kind { id: string; label: string; tone: string; photo: string; prompt: string }

export const KINDS: Kind[] = [
  { id: 'party', label: 'Party', tone: 'culture', photo: 'party', prompt: 'Birthday at mine, bring snacks' },
  { id: 'concert', label: 'Concert', tone: 'talk', photo: 'concert', prompt: 'Prateek Kuhad at Phoenix Arena' },
  { id: 'trek', label: 'Trek', tone: 'wellness', photo: 'trek', prompt: 'Sunrise trek, leaving at 4' },
  { id: 'bookclub', label: 'Book club', tone: 'sport', photo: 'bookclub', prompt: 'Chapter six of Tomorrow, and Tomorrow' },
  { id: 'dinner', label: 'Dinner', tone: 'help', photo: 'dinner', prompt: 'Family dinner at Nani’s' },
  { id: 'meetup', label: 'Meetup', tone: 'social', photo: 'meetup', prompt: 'Coffee, anyone around?' },
  { id: 'sport', label: 'Sport', tone: 'sport', photo: 'run', prompt: 'Football at 7, need two more' },
  { id: 'chill', label: 'Hanging out', tone: 'culture', photo: 'campfire', prompt: 'Terrace, fairy lights, guitar' },
];
export const kind = (id: string) => KINDS.find(k => k.id === id) ?? KINDS[5];

export interface Activity {
  id: string;
  author: string;
  kind: string;
  title: string;
  area: string;         // an area name only, never an exact location
  startsAt: string;     // ISO time
  visibility: Visibility;
  photo?: string;       // file name in public/media/activity
  going: string[];
  createdAt: string;
}
