// The homepage montage: one stitched video (scripts/build-montage.sh) with a
// caption per cut, drawn in HTML so the text stays sharp and can later show
// real friends. CUTS must match the clip order and timing in that script.

export interface Cut { tag: string; tone: string; line: string }

export const CUT_SECONDS = 2.6 - 0.5; // clip length minus the crossfade
export const CUTS: Cut[] = [
  { tag: 'Meetup', tone: 'social', line: 'Riya found her college crew again' },
  { tag: 'Party', tone: 'culture', line: 'Saturday at Kabir’s · 14 friends' },
  { tag: 'Concert', tone: 'talk', line: 'Your cousins are at the gig' },
  { tag: 'Trek', tone: 'wellness', line: 'Sunrise trek · 6 going' },
  { tag: 'Book club', tone: 'sport', line: 'Chapter six, tonight' },
  { tag: 'Book club', tone: 'sport', line: 'and the debate after' },
  { tag: 'Family', tone: 'help', line: 'Mum’s birthday dinner' },
  { tag: 'Campfire', tone: 'culture', line: 'Late night on the terrace' },
  { tag: 'Cheers', tone: 'social', line: 'Arjun got the job' },
  { tag: 'Live music', tone: 'talk', line: 'Front row, again' },
  { tag: 'You', tone: 'wellness', line: 'What are you up to this weekend?' },
];

export function mountMontage(root: HTMLElement) {
  const video = root.querySelector<HTMLVideoElement>('.montage-video')!;
  const caption = root.querySelector<HTMLElement>('.montage-caption')!;
  const bars = root.querySelector<HTMLElement>('.montage-bars')!;
  bars.innerHTML = CUTS.map(() => '<i><b></b></i>').join('');
  const fills = [...bars.querySelectorAll<HTMLElement>('b')];

  // Wide screens get the landscape cut so nothing important is cropped away.
  const wide = matchMedia('(min-aspect-ratio: 1/1)');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const pick = () => {
    const name = wide.matches ? 'montage-landscape' : 'montage-portrait';
    if (video.dataset.name === name) return;
    video.dataset.name = name;
    video.poster = `media/${name}.jpg`;
    video.src = `media/${name}.mp4`;
    if (!calm.matches) video.play().catch(() => {});
  };

  let shown = -1;
  const show = (index: number) => {
    if (index === shown) return;
    shown = index;
    const cut = CUTS[index];
    caption.classList.remove('in');
    void caption.offsetWidth; // restart the entrance animation
    caption.dataset.tone = cut.tone;
    caption.innerHTML = `<span class="montage-tag">${cut.tag}</span><span class="montage-line">${cut.line}</span>`;
    caption.classList.add('in');
  };

  const tick = () => {
    const t = video.currentTime;
    const index = Math.min(CUTS.length - 1, Math.floor(t / CUT_SECONDS));
    fills.forEach((fill, i) => {
      const p = i < index ? 1 : i > index ? 0 : (t - i * CUT_SECONDS) / CUT_SECONDS;
      fill.style.transform = `scaleX(${Math.min(1, Math.max(0, p))})`;
    });
    show(index);
    if (!video.paused) requestAnimationFrame(tick);
  };
  video.addEventListener('play', () => requestAnimationFrame(tick));
  video.addEventListener('seeked', tick);
  video.addEventListener('loadeddata', tick);

  // Tapping a bar jumps to that moment, like stories.
  bars.addEventListener('click', event => {
    const index = fills.indexOf((event.target as HTMLElement).closest('i')?.querySelector('b') as HTMLElement);
    if (index >= 0) { video.currentTime = index * CUT_SECONDS + 0.05; tick(); }
  });

  // Respect reduced motion: hold the poster frame, show the first caption.
  const motion = () => {
    if (calm.matches) { video.pause(); video.currentTime = 0.8; show(0); }
    else video.play().catch(() => {});
  };
  // Save battery and data when the app is in the background.
  const visibility = () => { if (document.hidden) video.pause(); else if (!calm.matches) video.play().catch(() => {}); };
  document.addEventListener('visibilitychange', visibility);
  wide.addEventListener('change', pick);
  calm.addEventListener('change', motion);
  pick();
  motion();

  return () => {
    document.removeEventListener('visibilitychange', visibility);
    wide.removeEventListener('change', pick);
    calm.removeEventListener('change', motion);
    video.pause();
    video.removeAttribute('src');
    video.load(); // releases the decoder
  };
}
