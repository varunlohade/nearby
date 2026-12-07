// "Find your people": read contacts once, match them by one-way codes, let the
// user mark family, and invite the rest by text.

import './find.css';
import { Share } from '@capacitor/share';
import { Capacitor } from '@capacitor/core';
import { code, findPeople, normalisePhone, readContacts, SAMPLE_OWN_NUMBER, type Contact, type Match } from '../lib/contacts';
import { saveProfile, setFamily, setOnboarded } from '../lib/store';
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
          <li><b>Names never leave your phone.</b> Numbers are sent only as one-way codes.</li>
          <li><b>Friends are mutual.</b> Someone shows up only if they have you saved too.</li>
          <li><b>You choose who is family.</b> Family-only plans reach only them.</li>
          <li><b>Nobody gets a message</b> unless you tap Invite.</li>
        </ul>
        <div class="find-fields">
          <label class="field"><span>Your mobile number, so friends can find you</span>
            <input name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="+91 98450 12345"></label>
          <label class="field"><span>Your area (never your exact location)</span>
            <input name="area" autocomplete="address-level3" placeholder="Indiranagar"></label>
        </div>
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

  const phoneInput = screen.querySelector<HTMLInputElement>('input[name=phone]')!;
  const areaInput = screen.querySelector<HTMLInputElement>('input[name=area]')!;
  // Browsers use sample contacts; the sample number makes the demo people match.
  const sampleMode = !Capacitor.isNativePlatform() && !('contacts' in navigator);
  if (sampleMode) { phoneInput.value = SAMPLE_OWN_NUMBER; areaInput.value = 'Indiranagar'; }

  screen.querySelector<HTMLButtonElement>('[data-skip]')!.onclick = () => { setOnboarded(true); done(); };

  shareButton.onclick = async () => {
    const digits = normalisePhone(phoneInput.value);
    if (phoneInput.value.trim() && digits.length < 10) { status.textContent = 'That number looks short. Add the full mobile number, or leave it empty.'; return; }
    shareButton.disabled = true;
    status.textContent = 'Checking your contacts…';
    try {
      await saveProfile({ area: areaInput.value.trim(), ...(digits ? { phone: await code(digits) } : {}) });
      const { contacts, source } = await readContacts();
      const { matches, invite, waiting } = await findPeople(contacts);
      intro.hidden = true;
      results.hidden = false;
      showResults(matches, invite, waiting, source === 'sample');
    } catch (error) {
      shareButton.disabled = false;
      status.textContent = (error as Error).message === 'denied'
        ? 'Contacts are off for nearby. You can turn them on in Settings › nearby, or skip for now.'
        : `Couldn't check contacts: ${(error as Error).message}`;
    }
  };

  function showResults(matches: Match[], invite: Contact[], waiting: number, sample: boolean) {
    const family = new Set(matches.filter(familyGuess).map(m => m.person.id));
    const invited = new Set<string>(JSON.parse(localStorage.getItem('nearby.invited') ?? '[]'));
    results.innerHTML = `
      <h1>${matches.length ? `${matches.length} of your people are here` : 'No one yet. Be the first'}</h1>
      ${sample ? '<p class="find-note">This browser can’t read an address book, so these are sample contacts. On iPhone it uses your real contacts.</p>' : ''}
      ${waiting ? `<p class="find-sub">${waiting} more ${waiting === 1 ? 'is' : 'are'} on nearby but ${waiting === 1 ? 'hasn’t' : 'haven’t'} saved your number. They’ll appear when they do.</p>` : ''}
      ${matches.length ? `<p class="find-sub">Tap <b>Family</b> for anyone who should see family-only plans.</p>
      <ul class="people-list">${matches.map(m => `
        <li>${avatar(m.person, 44)}<span class="people-name"><b>${esc(m.person.name)}</b><small>${esc(m.contact.name)} in your contacts · ${esc(m.person.area)}</small></span>
          <button type="button" class="circle-toggle" data-person="${m.person.id}" aria-pressed="${family.has(m.person.id)}">Family</button></li>`).join('')}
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
        const on = toggle.getAttribute('aria-pressed') !== 'true';
        toggle.setAttribute('aria-pressed', String(on));
        if (on) family.add(toggle.dataset.person!); else family.delete(toggle.dataset.person!);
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
        invited.add(contact.name);
        localStorage.setItem('nearby.invited', JSON.stringify([...invited]));
        inviteButton.textContent = label;
        inviteButton.disabled = true;
      }
      const doneButton = target.closest<HTMLButtonElement>('[data-done]');
      if (doneButton) {
        doneButton.disabled = true;
        try { await setFamily([...family]); setOnboarded(true); done(); }
        catch (error) { doneButton.disabled = false; alert(`Couldn't save: ${(error as Error).message}`); }
      }
    });
  }
}

// A head start: contacts saved as Mum, Dad, sis, bro, aunty... are probably family.
const familyGuess = (m: Match) =>
  /\b(mum|mom|mummy|maa?|dad|papa|daddy|sis|bro|nani|nana|dadi|dada|aunty|auntie|uncle|cousin)\b/i.test(`${m.contact.name} ${m.person.name}`);
