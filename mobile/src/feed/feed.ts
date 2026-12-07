// The feed: what family, friends and people nearby are up to, and "I'm in".

import './feed.css';
import { KINDS, kind, type Activity, type Circle, type Visibility } from '../lib/people';
import { circleOf, get, onChange, post, remove, reset, setArea, toggleGoing, visible } from '../lib/store';
import { signOut } from '../lib/auth';
import { ago, avatar, esc, me, when, who } from '../lib/ui';

type Tab = 'all' | Circle;
const TABS: { id: Tab; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'family', label: 'Family' }, { id: 'friends', label: 'Friends' }, { id: 'nearby', label: 'Nearby' },
];
const CIRCLE_LABEL: Record<Circle, string> = { family: 'Family', friends: 'Friend', nearby: 'Nearby' };
const AUDIENCE: Record<Visibility, string> = { family: 'Family only', friends: 'Friends & family', everyone: 'Everyone nearby' };

export function mountFeed(app: HTMLElement, signedOut: () => void) {
  let tab: Tab = 'all';
  app.innerHTML = `
    <section class="screen feed">
      <header class="feed-top">
        <span class="brand"><span class="brand-mark" aria-hidden="true"></span><span>nearby</span></span>
        <button type="button" class="me-button" popovertarget="me-menu" aria-label="Your account">${avatar(me(), 34)}</button>
        <div id="me-menu" popover class="menu">
          <p><b>${esc(me().name)}</b><small>Area: <span data-area>${esc(get().myArea)}</span></small></p>
          <button type="button" data-change-area>Change area</button>
          <button type="button" data-find>Find more people</button>
          <button type="button" data-reset>Reset demo data</button>
          <button type="button" data-sign-out>Sign out</button>
        </div>
      </header>
      <button type="button" class="compose-prompt" data-compose>${avatar(me(), 38)}<span>What are you up to?</span><i aria-hidden="true">+</i></button>
      <nav class="tabs" role="tablist" aria-label="Whose plans">${TABS.map(t =>
        `<button type="button" role="tab" data-tab="${t.id}" aria-selected="${t.id === tab}">${t.label}</button>`).join('')}</nav>
      <div class="feed-list" role="feed" aria-busy="false"></div>
    </section>
    <dialog class="sheet" id="compose">
      <form method="dialog" class="sheet-card" id="compose-form">
        <header><h2>Share a plan</h2><button type="button" class="text-button" data-close>Cancel</button></header>
        <fieldset class="kind-grid"><legend>What</legend>${KINDS.map((k, i) =>
          `<label data-tone="${k.tone}"><input type="radio" name="kind" value="${k.id}" ${i === 0 ? 'checked' : ''}><span>${k.label}</span></label>`).join('')}</fieldset>
        <label class="field"><span>Say a bit more</span><input name="title" maxlength="90" required autocomplete="off"></label>
        <div class="field-row">
          <label class="field"><span>When</span><select name="when">
            <option value="now">Now</option><option value="tonight" selected>Tonight</option><option value="tomorrow">Tomorrow evening</option><option value="weekend">This weekend</option>
          </select></label>
          <label class="field"><span>Area</span><input name="area" maxlength="40" required></label>
        </div>
        <fieldset class="audience"><legend>Who sees it</legend>${(['family', 'friends', 'everyone'] as Visibility[]).map(v =>
          `<label><input type="radio" name="visibility" value="${v}" ${v === 'friends' ? 'checked' : ''}><span>${AUDIENCE[v]}</span></label>`).join('')}</fieldset>
        <p class="sheet-note">Only the area is shared, never your exact location.</p>
        <button class="primary-button" type="submit">Post</button>
      </form>
    </dialog>`;

  const screen = app.querySelector<HTMLElement>('.feed')!;
  const list = screen.querySelector<HTMLElement>('.feed-list')!;
  const sheet = app.querySelector<HTMLDialogElement>('#compose')!;
  const form = sheet.querySelector<HTMLFormElement>('form')!;
  const menu = screen.querySelector<HTMLElement>('#me-menu')!;

  const render = () => {
    const items = get().activities
      .filter(visible)
      .filter(a => tab === 'all' || (a.authorId === 'me' ? false : circleOf(a.authorId) === tab))
      .sort((a, b) => +new Date(a.startsAt) - +new Date(b.startsAt));
    list.innerHTML = items.length ? items.map(card).join('') : empty(tab);
    screen.querySelectorAll<HTMLElement>('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    menu.querySelector('[data-area]')!.textContent = get().myArea;
  };

  screen.addEventListener('click', async event => {
    const t = event.target as HTMLElement;
    const tabButton = t.closest<HTMLElement>('[data-tab]');
    if (tabButton) { tab = tabButton.dataset.tab as Tab; render(); }
    const going = t.closest<HTMLElement>('[data-going]');
    if (going) toggleGoing(going.dataset.going!);
    const del = t.closest<HTMLElement>('[data-delete]');
    if (del && confirm('Delete this plan?')) remove(del.dataset.delete!);
    if (t.closest('[data-compose]')) openCompose();
    if (t.closest('[data-change-area]')) {
      const area = prompt('Your area (shown instead of your exact location)', get().myArea)?.trim();
      if (area) setArea(area);
      menu.hidePopover();
    }
    if (t.closest('[data-find]')) { localStorage.setItem('nearby.findAgain', '1'); location.reload(); }
    if (t.closest('[data-reset]')) { reset(); location.reload(); }
    if (t.closest('[data-sign-out]')) { await signOut(); signedOut(); }
  });

  function openCompose() {
    form.reset();
    (form.elements.namedItem('area') as HTMLInputElement).value = get().myArea;
    syncPrompt();
    sheet.showModal();
  }
  const syncPrompt = () => {
    const k = kind((form.elements.namedItem('kind') as RadioNodeList).value);
    (form.elements.namedItem('title') as HTMLInputElement).placeholder = k.prompt;
  };
  form.addEventListener('change', event => { if ((event.target as HTMLInputElement).name === 'kind') syncPrompt(); });
  sheet.querySelector<HTMLButtonElement>('[data-close]')!.onclick = () => sheet.close();
  sheet.addEventListener('click', event => { if (event.target === sheet) sheet.close(); });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const data = new FormData(form);
    const k = kind(String(data.get('kind')));
    post({
      kind: k.id, title: String(data.get('title')).trim(), area: String(data.get('area')).trim(),
      startsAt: startTime(String(data.get('when'))), visibility: data.get('visibility') as Visibility, photo: k.photo,
    });
    sheet.close();
    tab = 'all';
    render();
    list.firstElementChild?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  const stop = onChange(render);
  render();
  return stop;
}

function card(a: Activity) {
  const author = who(a.authorId);
  if (!author) return '';
  const k = kind(a.kind);
  const mine = a.authorId === 'me';
  const going = a.going.map(who).filter(Boolean) as NonNullable<ReturnType<typeof who>>[];
  const imIn = a.going.includes('me');
  const relation = mine ? 'You' : CIRCLE_LABEL[circleOf(a.authorId)];
  return `<article class="card" data-tone="${k.tone}">
    ${a.photo ? `<img class="card-photo" src="media/activity/${a.photo}.jpg" alt="" loading="lazy">` : ''}
    <div class="card-body">
      <p class="card-meta"><span class="card-kind">${k.label}</span><time datetime="${a.startsAt}">${when(a.startsAt)}</time></p>
      <h3>${esc(a.title)}</h3>
      <p class="card-who">${avatar(author, 26)}<span><b>${esc(mine ? 'You' : author.name)}</b> · ${esc(a.area)}</span>
        <span class="card-tag" data-circle="${mine ? 'me' : circleOf(a.authorId)}">${relation}</span></p>
      <footer class="card-foot">
        <span class="card-going">${going.length ? `<span class="stack">${going.slice(0, 4).map(p => avatar(p, 24)).join('')}</span>
          ${going.length} going` : 'Be the first'}</span>
        ${mine ? `<span class="card-audience">${AUDIENCE[a.visibility]} · ${ago(a.createdAt)}</span><button type="button" class="ghost-button" data-delete="${a.id}">Delete</button>`
          : `<button type="button" class="going-button" data-going="${a.id}" aria-pressed="${imIn}">${imIn ? 'You’re in' : 'I’m in'}</button>`}
      </footer>
    </div>
  </article>`;
}

function empty(tab: Tab) {
  const text: Record<Tab, string> = {
    all: 'Nothing planned yet. Share what you’re up to.',
    family: 'No family plans. Mark people as Family from your contacts, or post one.',
    friends: 'No plans from friends yet. Invite a few from your contacts.',
    nearby: 'Nobody nearby has posted to everyone yet.',
  };
  return `<p class="feed-empty">${text[tab]}</p>`;
}

function startTime(choice: string) {
  const d = new Date();
  if (choice === 'now') return d.toISOString();
  if (choice === 'tonight') d.setHours(Math.max(d.getHours() + 1, 20), 0, 0, 0);
  if (choice === 'tomorrow') { d.setDate(d.getDate() + 1); d.setHours(19, 0, 0, 0); }
  if (choice === 'weekend') { d.setDate(d.getDate() + (((6 - d.getDay() + 7) % 7) || 7)); d.setHours(17, 0, 0, 0); }
  return d.toISOString();
}
