// People and activities. Until there is a backend, the "directory" of people
// already on nearby and their plans are demo data kept on the device; the
// shapes below are what the server will return later.

export type Circle = 'family' | 'friends' | 'nearby';
export type Visibility = 'family' | 'friends' | 'everyone';

export interface Person {
  id: string;
  name: string;
  area: string;
  tone: string;         // avatar colour, one of the category tones
  phone?: string;       // demo only: lets sample contacts match on the web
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
  authorId: string;     // 'me' for the signed-in user
  kind: string;
  title: string;
  area: string;         // an area name only, never an exact location
  startsAt: string;     // ISO time
  visibility: Visibility;
  photo?: string;       // file name in public/media/activity
  going: string[];
  createdAt: string;
}

// Fake numbers in the +91 99999 0xxxx range; none of them belong to anyone.
export const DIRECTORY: Person[] = [
  { id: 'p-riya', name: 'Riya Sharma', area: 'Indiranagar', tone: 'social', phone: '+91 99999 01001' },
  { id: 'p-kabir', name: 'Kabir Mehta', area: 'Koramangala', tone: 'culture', phone: '+91 99999 01002' },
  { id: 'p-arjun', name: 'Arjun Rao', area: 'HSR Layout', tone: 'talk', phone: '+91 99999 01003' },
  { id: 'p-mum', name: 'Mum', area: 'Jayanagar', tone: 'help', phone: '+91 99999 01004' },
  { id: 'p-dad', name: 'Dad', area: 'Jayanagar', tone: 'sport', phone: '+91 99999 01005' },
  { id: 'p-tara', name: 'Tara (sis)', area: 'Whitefield', tone: 'wellness', phone: '+91 99999 01006' },
  { id: 'p-nikhil', name: 'Nikhil Iyer', area: 'Indiranagar', tone: 'sport', phone: '+91 99999 01007' },
  { id: 'p-zoya', name: 'Zoya Khan', area: 'Malleshwaram', tone: 'culture', phone: '+91 99999 01008' },
  // On nearby but not in your contacts: they show up as "nearby" when they post to everyone.
  { id: 'p-ananya', name: 'Ananya Bose', area: 'Indiranagar', tone: 'talk' },
  { id: 'p-dev', name: 'Dev Patel', area: 'Domlur', tone: 'wellness' },
];
export const person = (id: string) => DIRECTORY.find(p => p.id === id);

const at = (days: number, hour: number, minute = 0) => {
  const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, minute, 0, 0); return d.toISOString();
};
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

export function seedActivities(): Activity[] {
  return [
    { id: 'a1', authorId: 'p-kabir', kind: 'party', title: 'Saturday at mine. 14 people so far', area: 'Koramangala', startsAt: at(nextSaturday(), 20), visibility: 'friends', photo: 'party', going: ['p-riya', 'p-nikhil', 'p-zoya'], createdAt: ago(40) },
    { id: 'a2', authorId: 'p-mum', kind: 'dinner', title: 'Birthday dinner, everyone home by 8 please', area: 'Jayanagar', startsAt: at(0, 20), visibility: 'family', photo: 'dinner', going: ['p-dad', 'p-tara'], createdAt: ago(95) },
    { id: 'a3', authorId: 'p-riya', kind: 'concert', title: 'Got two extra passes for tonight’s gig', area: 'Whitefield', startsAt: at(0, 19, 30), visibility: 'friends', photo: 'concert', going: ['p-arjun'], createdAt: ago(12) },
    { id: 'a4', authorId: 'p-ananya', kind: 'bookclub', title: 'Book club: chapter six, then the debate', area: 'Indiranagar', startsAt: at(1, 18, 30), visibility: 'everyone', photo: 'bookclub', going: ['p-dev'], createdAt: ago(180) },
    { id: 'a5', authorId: 'p-arjun', kind: 'trek', title: 'Sunrise trek to Skandagiri, leaving 3:30', area: 'HSR Layout', startsAt: at(nextSaturday() + 1, 3, 30), visibility: 'friends', photo: 'trek', going: ['p-nikhil'], createdAt: ago(300) },
    { id: 'a6', authorId: 'p-dev', kind: 'chill', title: 'Terrace, fairy lights, someone bring a guitar', area: 'Domlur', startsAt: at(0, 21), visibility: 'everyone', photo: 'campfire', going: [], createdAt: ago(25) },
    { id: 'a7', authorId: 'p-tara', kind: 'meetup', title: 'Cousins catch-up, first time since the wedding', area: 'Whitefield', startsAt: at(2, 17), visibility: 'family', photo: 'meetup', going: ['p-mum'], createdAt: ago(600) },
  ];
}
function nextSaturday() { const day = new Date().getDay(); return ((6 - day + 7) % 7) || 7; }
