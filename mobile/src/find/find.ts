// "Find your people": read contacts once, match them by one-way codes, let the
// user mark family, and invite the rest by text.

import './find.css';
import { Share } from '@capacitor/share';
import { findPeople, readContacts, type Contact, type Match } from '../lib/contacts';
import { finishOnboarding, get, markInvited } from '../lib/store';
import type { Circle } from '../lib/people';
import { avatar, esc } from '../lib/ui';

// Set VITE_INVITE_URL to the App Store link once the app is live.
const INVITE_URL = import.meta.env.VITE_INVITE_URL || 'https://nearby-world.vercel.app/';
const INVITE_TEXT = `I’m on nearby: see what friends and family are up to and join in. ${INVITE_URL}`;

export function mountFind(app: HTMLElement, done: () => void): void {
  app.innerHTML = `
    <section class="screen find">
      <header class="screen-top"><span class="brand"><span class="brand-mark" aria-hidden="true"></span><span>nearby</span></span>
        <button type="button" class="text-button" data-skip>Not now</button></header>
      <div class="find-intro">
        <div class="find-art" aria-hidden="true"><span></span><span></span><span></span></div>
        <h1>Find your <em>people</em></h1>
        <p>See which friends and family are already on nearby. Their plans show up in your feed, and yours in theirs.</p>
        <ul class="find-promises">
          <li><b>Your address book stays on your phone.</b> Numbers become one-way codes before they are compared.</li>
          <li><b>You choose who is family.</b> Family-only plans reach only them.</li>
          <li><b>Nobody gets a message</b> unless you tap Invite.</li>
        </ul>
        <button type="button" class="primary-button" data-share>Find friends from contacts</button>
        <p class="find-status" role="status"></p>
      </div>
      <div class="find-results" hidden></div>
    </section>`;

  const screen = app.querySelector<HTMLElement>('.find')!;
  const status = screen.querySelector<HTMLElement>('.find-status')!;
  const intro = screen.querySelector<HTMLElement>('.find-intro')!;
  const results = screen.querySelector<HTMLElement>('.find-results')!;
  const shareButton = screen.querySelector<HTMLButtonElement>('[data-share]')!;

  screen.querySelector<HTMLButtonElement>('[data-skip]')!.onclick = () => { finishOnboarding([]); done(); };

  shareButton.onclick = async () => {
    shareButton.disabled = true;
    status.textContent = 'Checking your contacts…';
    try {
      const { contacts, source } = await readContacts();
      const { matches, invite } = await findPeople(contacts);
      intro.hidden = true;
      results.hidden = false;
      showResults(matches, invite, source === 'sample');
    } catch (error) {
      shareButton.disabled = false;
      status.textContent = (error as Error).message === 'denied'
        ? 'Contacts are off for nearby. You can turn them on in Settings › nearby, or skip for now.'
        : `Couldn't read contacts: ${(error as Error).message}`;
    }
  };

  function showResults(matches: Match[], invite: Contact[], sample: boolean) {
    const circles = new Map<string, Circle>(matches.map(m => [m.person.id, familyGuess(m) ? 'family' : 'friends']));
    const invited = new Set(get().invited);
    results.innerHTML = `
      <h1>${matches.length ? `${matches.length} of your people are here` : 'No one yet. Be the first'}</h1>
      ${sample ? '<p class="find-note">This browser can’t read an address book, so these are sample contacts. On iPhone it uses your real contacts.</p>' : ''}
      ${matches.length ? `<p class="find-sub">Tap <b>Family</b> for anyone who should see family-only plans.</p>
      <ul class="people-list">${matches.map(m => `
        <li>${avatar(m.person, 44)}<span class="people-name"><b>${esc(m.person.name)}</b><small>${esc(m.contact.name)} in your contacts · ${esc(m.person.area)}</small></span>
          <button type="button" class="circle-toggle" data-person="${m.person.id}" aria-pressed="${circles.get(m.person.id) === 'family'}">Family</button></li>`).join('')}
      </ul>` : ''}
      ${invite.length ? `<h2>Invite to nearby <span class="count">${invite.length}</span></h2>
      <ul class="people-list invite-list">${invite.slice(0, 30).map((c, i) => `
        <li>${avatar({ name: c.name, tone: 'line' }, 40)}<span class="people-name"><b>${esc(c.name)}</b><small>${esc(c.phones[0])}</small></span>
          <button type="button" class="invite-button" data-invite="${i}" ${invited.has(c.name) ? 'disabled' : ''}>${invited.has(c.name) ? 'Invited' : 'Invite'}</button></li>`).join('')}
      </ul>` : ''}
      <div class="find-done"><button type="button" class="primary-button" data-done>See what they’re up to</button></div>`;

    results.addEventListener('click', async event => {
      const target = event.target as HTMLElement;
      const toggle = target.closest<HTMLButtonElement>('[data-person]');
      if (toggle) {
        const family = toggle.getAttribute('aria-pressed') !== 'true';
        toggle.setAttribute('aria-pressed', String(family));
        circles.set(toggle.dataset.person!, family ? 'family' : 'friends');
      }
      const inviteButton = target.closest<HTMLButtonElement>('[data-invite]');
      if (inviteButton) {
        const contact = invite[Number(inviteButton.dataset.invite)];
        let label = 'Invited';
        try {
          if ((await Share.canShare()).value) {
            await Share.share({ title: 'Join me on nearby', text: INVITE_TEXT, dialogTitle: `Invite ${contact.name}` });
          } else {
            await navigator.clipboard.writeText(INVITE_TEXT); // desktop browsers have no share sheet
            label = 'Copied';
          }
        } catch { return; } // closed the share sheet
        markInvited(contact.name);
        inviteButton.textContent = label;
        inviteButton.disabled = true;
      }
      if (target.closest('[data-done]')) {
        finishOnboarding(matches.map(m => ({ person: m.person, circle: circles.get(m.person.id)! })));
        done();
      }
    });
  }
}

// A head start: contacts saved as Mum, Dad, sis, bro, aunty... are probably family.
const familyGuess = (m: Match) =>
  /\b(mum|mom|mummy|maa?|dad|papa|daddy|sis|bro|nani|nana|dadi|dada|aunty|auntie|uncle|cousin)\b/i.test(`${m.contact.name} ${m.person.name}`);
