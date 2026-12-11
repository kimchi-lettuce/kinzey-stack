// Usage: node page.mjs <out-dir>
// Builds <out-dir>/index.html from <out-dir>/was-now.json and the media record.mjs wrote to <out-dir>/shots/,
// then prints the file map a host needs to publish it. Pairs are found by file name, so the manifest only carries the words.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const OUT = path.resolve(process.argv[2] ?? '');
const manifest = JSON.parse(readFileSync(path.join(OUT, 'was-now.json'), 'utf8'));
const shots = readdirSync(path.join(OUT, 'shots'));
const escape = (text = '') =>
  String(text).replace(/[&<>"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[character]);

// <id>--<variant>[~<still label>]-<was|now>.<mp4|png|webp>
const MEDIA = /^(.+?)--(.+?)(?:~(.+?))?-(was|now)\.(mp4|png|webp)$/;
// A draft page says so itself, so nobody reads it as sign-off evidence.
const eyebrow = [manifest.mode === 'draft' && 'Draft', manifest.eyebrow].filter(Boolean).join(' · ');
const pairs = {};
for (const file of shots) {
  const match = file.match(MEDIA);
  if (!match) continue;
  const [, id, variant, still, build, extension] = match;
  const key = `${variant}${still ? `~${still}` : ''}`;
  pairs[id] ??= {};
  pairs[id][key] ??= { variant, still, kind: extension === 'mp4' ? 'video' : 'image' };
  pairs[id][key][build] = `shots/${file}`;
}

const VERDICTS = { better: 'Fixed', same: 'Same', check: 'Check', worse: 'Regressed' };
const wasLabel = escape(manifest.wasLabel ?? 'Was');
const nowLabel = escape(manifest.nowLabel ?? 'Now');

function media(kind, source, label) {
  if (!source) return `<div class="missing">Not recorded</div>`;
  return kind === 'video'
    ? `<video src="${escape(source)}" muted playsinline preload="metadata" controls aria-label="${label}"></video>`
    : `<img src="${escape(source)}" alt="${label}" loading="lazy">`;
}

function scenario(id) {
  const details = manifest.scenarios[id];
  if (!details) throw new Error(`was-now.json lists "${id}" in a group but has no scenarios entry for it`);
  const [verdictKind, verdictText] = details.verdict ?? ['same', VERDICTS.same];
  const variants = Object.values(pairs[id] ?? {});
  const showVariant = variants.length > 1 || manifest.alwaysShowVariant;
  const pairHtml = variants
    .map((pair) => {
      // A new component has no "was": a `nowOnly` scenario shows its take alone rather than beside a "Not recorded" box.
      const single = details.nowOnly && !pair.was;
      const name = `${details.title}${showVariant ? `, ${pair.variant}${pair.still ? ` ${pair.still}` : ''}` : ''}`;
      const controls = single
        ? ''
        : pair.kind === 'video'
          ? `<button type="button" data-action="play">Play both</button><button type="button" class="secondary" data-action="restart">Restart</button>`
          : `<button type="button" class="secondary" data-action="overlay" aria-pressed="false">Overlay</button>`;
      return `<div class="pair ${pair.kind}">
          ${showVariant ? `<span class="variant">${escape(pair.variant)}${pair.still ? ` · ${escape(pair.still)}` : ''}</span>` : ''}
          <div class="media${single ? ' single' : ''}">
            ${single ? '' : `<figure>${media(pair.kind, pair.was, escape(`${name}, ${manifest.wasLabel ?? 'was'}`))}<figcaption><b>${wasLabel}</b>${(details.wasDetail ?? manifest.wasDetail) ? ` · ${escape(details.wasDetail ?? manifest.wasDetail)}` : ''}</figcaption></figure>`}
            <figure>${media(pair.kind, pair.now, escape(`${name}, ${manifest.nowLabel ?? 'now'}`))}<figcaption><b>${nowLabel}</b>${(details.nowDetail ?? manifest.nowDetail) ? ` · ${escape(details.nowDetail ?? manifest.nowDetail)}` : ''}</figcaption></figure>
          </div>
          <div class="controls">${controls}</div>
        </div>`;
    })
    .join('');
  return `<article class="scenario${verdictKind === 'better' ? ' fix' : ''}${verdictKind === 'worse' || verdictKind === 'check' ? ' flag' : ''}" id="${escape(id)}">
      <div class="about">
        <span class="verdict ${escape(verdictKind)}">${escape(verdictText)}</span>
        <h3>${escape(details.title)}</h3>
        ${details.kind ? `<span class="kind">${escape(details.kind)}</span>` : ''}
        ${details.body ? `<p>${escape(details.body)}</p>` : ''}
        ${details.how ? `<p class="how">${escape(details.how)}</p>` : ''}
      </div>
      <div class="pairs">${pairHtml || '<div class="missing">No recordings found for this scenario</div>'}</div>
    </article>`;
}

const groups = manifest.groups ?? [{ title: 'Scenarios', scenarios: Object.keys(manifest.scenarios) }];
const listed = groups.flatMap((group) => group.scenarios);
const verdictOf = (id) => manifest.scenarios[id]?.verdict?.[0] ?? 'same';
const needsReview = listed.filter((id) => ['worse', 'check'].includes(verdictOf(id))).sort((first, second) => Number(verdictOf(first) !== 'worse') - Number(verdictOf(second) !== 'worse'));

// Regressions first, then what needs a decision, then fixes; "Same" last, as it's the expected outcome.
const tally = ['worse', 'check', 'better', 'same']
  .map((kind) => ({ kind, ids: listed.filter((id) => verdictOf(id) === kind) }))
  .filter(({ ids }) => ids.length)
  .map(({ kind, ids }) => {
    const target = ['worse', 'check'].includes(kind) ? 'review' : ids[0];
    return `<a class="verdict ${kind}" href="#${escape(target)}">${ids.length} ${escape(VERDICTS[kind])}</a>`;
  })
  .join('');

const review = needsReview.length
  ? `<section class="review" id="review" aria-labelledby="review-heading">
      <h2 id="review-heading">Open for review</h2>
      <ul>${needsReview
        .map((id) => {
          const details = manifest.scenarios[id];
          const [kind, text] = details.verdict;
          return `<li><span class="verdict ${escape(kind)}">${escape(text)}</span><div><a href="#${escape(id)}">${escape(details.title)}</a>${details.body ? `<p>${escape(details.body)}</p>` : ''}</div></li>`;
        })
        .join('')}</ul>
    </section>`
  : '';

// Hosts wrap the page in their own document skeleton, so this is the page content only.
const html = `<meta name="claude:viewport-fit-sides" content="cover">
<title>${escape(manifest.title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Space+Grotesk:wght@500;600&family=JetBrains+Mono:wght@400;500&display=swap">
<style>
  :root {
    --bg: #f6f6f4; --surface: #ffffff; --fg: #121314; --muted: #5d6066; --line: #e2e2de;
    --accent: #1f5f4a; --accent-soft: #e3efe9; --flag: #8a4b00; --flag-soft: #fbefdc; --bad: #9b1c1c; --bad-soft: #fbe3e3; --frame: #0d0d0e;
    --font-display: 'Space Grotesk', 'Inter', system-ui, sans-serif;
    --font-body: 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif;
    --font-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
    color-scheme: light;
  }
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme="light"]) {
      --bg: #111213; --surface: #1a1b1d; --fg: #ececea; --muted: #a2a5ab; --line: #2c2e31;
      --accent: #7fc6a8; --accent-soft: #1d2e27; --flag: #f0b765; --flag-soft: #33281a; --bad: #f19a9a; --bad-soft: #3a1f1f; --frame: #000;
      color-scheme: dark;
    }
  }
  :root[data-theme="dark"] {
    --bg: #111213; --surface: #1a1b1d; --fg: #ececea; --muted: #a2a5ab; --line: #2c2e31;
    --accent: #7fc6a8; --accent-soft: #1d2e27; --flag: #f0b765; --flag-soft: #33281a; --bad: #f19a9a; --bad-soft: #3a1f1f; --frame: #000;
    color-scheme: dark;
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--fg); font: 15px/1.55 var(--font-body); padding-block: 32px 64px; padding-left: max(16px, env(safe-area-inset-left, 0px)); padding-right: max(16px, env(safe-area-inset-right, 0px)); }
  .page { max-width: 1100px; margin: 0 auto; display: grid; gap: 40px; }
  header { display: grid; gap: 14px; }
  .eyebrow { font: 12px var(--font-mono); letter-spacing: 0.06em; text-transform: uppercase; color: var(--muted); }
  h1 { font: 600 clamp(28px, 4vw, 40px)/1.1 var(--font-display); margin: 0; text-wrap: balance; }
  .lede { max-width: 68ch; margin: 0; color: var(--muted); }
  .meta { display: flex; flex-wrap: wrap; gap: 8px; }
  .chip { font: 12px var(--font-mono); padding: 4px 10px; border: 1px solid var(--line); border-radius: 999px; background: var(--surface); }
  .method { display: grid; gap: 10px; padding: 18px 20px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); }
  .method h2 { font: 600 17px var(--font-display); margin: 0; }
  .method ul { margin: 0; padding-left: 18px; display: grid; gap: 6px; max-width: 80ch; }
  nav.toc { display: flex; flex-wrap: wrap; gap: 8px 16px; font-size: 14px; }
  nav.toc a { color: var(--fg); text-underline-offset: 3px; text-decoration-color: var(--line); }
  section.group { display: grid; gap: 18px; }
  section.group > h2 { font: 600 22px var(--font-display); margin: 0; padding-bottom: 8px; border-bottom: 1px solid var(--line); }
  .scenario { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr); gap: 24px; padding: 20px; background: var(--surface); border: 1px solid var(--line); border-radius: 12px; }
  .scenario.fix { border-color: var(--accent); }
  .scenario.flag { border-color: var(--flag); }
  .about { display: grid; gap: 10px; align-content: start; min-width: 0; }
  .about h3 { font: 600 18px var(--font-display); margin: 0; text-wrap: balance; }
  .about p { margin: 0; }
  .kind, .variant { font: 12px var(--font-mono); color: var(--muted); }
  .how { font-size: 13px; color: var(--muted); }
  .verdict { justify-self: start; font-size: 12px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; padding: 3px 9px; border-radius: 6px; }
  .verdict.same { background: var(--bg); color: var(--muted); border: 1px solid var(--line); }
  .verdict.better { background: var(--accent-soft); color: var(--accent); }
  .verdict.check { background: var(--flag-soft); color: var(--flag); }
  .verdict.worse { background: var(--bad-soft); color: var(--bad); }
  .pairs { display: grid; gap: 22px; min-width: 0; }
  .pair { display: grid; gap: 10px; min-width: 0; }
  .media { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .pair.overlay .media { grid-template-columns: 1fr; }
  .media.single { grid-template-columns: minmax(0, 1fr); max-width: 440px; }
  .pair.overlay figure { grid-area: 1 / 1; }
  .pair.overlay figure:last-child img { opacity: 0.5; }
  .pair.overlay figcaption { display: none; }
  figure { margin: 0; display: grid; gap: 6px; min-width: 0; align-content: start; }
  figcaption { font: 12px var(--font-mono); color: var(--muted); }
  figcaption b { color: var(--fg); font-weight: 500; }
  video, img { width: 100%; display: block; background: var(--frame); border-radius: 12px; border: 1px solid var(--line); }
  .missing { display: grid; place-items: center; min-height: 120px; border: 1px dashed var(--line); border-radius: 12px; color: var(--muted); font-size: 13px; }
  .controls { display: flex; flex-wrap: wrap; gap: 8px; }
  button { font: 500 13px var(--font-body); padding: 7px 14px; border-radius: 8px; border: 1px solid var(--fg); background: var(--fg); color: var(--surface); cursor: pointer; }
  button.secondary { background: transparent; color: var(--fg); border-color: var(--line); }
  button[aria-pressed="true"] { border-color: var(--fg); }
  button:focus-visible, a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  footer { font-size: 13px; color: var(--muted); display: grid; gap: 6px; max-width: 80ch; }
  .tally { display: flex; flex-wrap: wrap; gap: 8px; }
  .tally .verdict { font-size: 13px; padding: 5px 11px; text-decoration: none; }
  .tally .verdict:hover { text-decoration: underline; text-underline-offset: 3px; }
  .review { display: grid; gap: 12px; padding: 18px 20px; border: 1px solid var(--flag); border-radius: 12px; background: var(--surface); }
  .review h2 { font: 600 17px var(--font-display); margin: 0; }
  .review ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; }
  .review li { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 12px; align-items: start; }
  .review a { color: var(--fg); font-weight: 600; text-underline-offset: 3px; }
  .review p { margin: 2px 0 0; color: var(--muted); font-size: 14px; }
  .scenario { scroll-margin-top: 16px; }
  @media (max-width: 760px) { .scenario { grid-template-columns: minmax(0, 1fr); } }
</style>
<div class="page">
  <header>
    ${eyebrow ? `<span class="eyebrow">${escape(eyebrow)}</span>` : ''}
    <h1>${escape(manifest.heading ?? manifest.title)}</h1>
    ${manifest.lede ? `<p class="lede">${escape(manifest.lede)}</p>` : ''}
    <div class="meta">${(manifest.chips ?? []).map((chip) => `<span class="chip">${escape(chip)}</span>`).join('')}</div>
    ${tally ? `<nav class="tally" aria-label="Verdicts">${tally}</nav>` : ''}
  </header>
  ${review}
  ${manifest.method?.length ? `<div class="method"><h2>How these were recorded</h2><ul>${manifest.method.map((line) => `<li>${escape(line)}</li>`).join('')}</ul></div>` : ''}
  ${groups.length > 1 ? `<nav class="toc" aria-label="Sections">${groups.map((group, index) => `<a href="#group-${index}">${escape(group.title)}</a>`).join('')}</nav>` : ''}
  ${groups.map((group, index) => `<section class="group" id="group-${index}"><h2>${escape(group.title)}</h2>${group.scenarios.map(scenario).join('')}</section>`).join('')}
  <footer>${(manifest.footer ?? []).map((line) => `<span>${escape(line)}</span>`).join('')}</footer>
</div>
<script>
  document.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const pair = button.closest('.pair');
    if (button.dataset.action === 'overlay') {
      const on = pair.classList.toggle('overlay');
      button.setAttribute('aria-pressed', String(on));
      return;
    }
    const videos = [...pair.querySelectorAll('video')];
    const play = pair.querySelector('[data-action="play"]');
    if (button.dataset.action === 'restart') {
      videos.forEach((video) => { video.currentTime = 0; video.play().catch(() => undefined); });
      play.textContent = 'Pause both';
      return;
    }
    if (videos.some((video) => !video.paused && !video.ended)) {
      videos.forEach((video) => video.pause());
      play.textContent = 'Play both';
    } else {
      // Resume both from one moment: the start if either has ended, else where the one behind is, so a scrub can't split them.
      const startAt = videos.some((video) => video.ended) ? 0 : Math.min(...videos.map((video) => video.currentTime));
      videos.forEach((video) => { video.currentTime = startAt; video.play().catch(() => undefined); });
      play.textContent = 'Pause both';
    }
  });
  document.addEventListener('ended', (event) => {
    // A nowOnly pair has no "Play both" button.
    const play = event.target.closest?.('.pair')?.querySelector('[data-action="play"]');
    if (!play) return;
    if ([...play.closest('.pair').querySelectorAll('video')].every((video) => video.ended || video.paused)) play.textContent = 'Play both';
  }, true);
</script>
`;

writeFileSync(path.join(OUT, 'index.html'), html);
const files = Object.fromEntries(
  Object.values(pairs).flatMap((byVariant) =>
    Object.values(byVariant).flatMap((pair) => [pair.was, pair.now].filter(Boolean).map((source) => [source, path.join(OUT, source)])),
  ),
);
console.log(JSON.stringify({ page: path.join(OUT, 'index.html'), files }, null, 2));
