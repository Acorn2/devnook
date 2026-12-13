import { renderScenarios } from './scenarios.mjs';
import { capabilities } from './capabilities.mjs';
import { content, demos, repo, origin, basePath } from './content.mjs';
import { validateRelease, architectures, checksumFilename } from './release.mjs';

export function escapeHtml(value) {
  return String(value).replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character],
  );
}

const arrow = '<span aria-hidden="true">↗</span>';
const play = '<span class="demo-play" aria-hidden="true">▶</span>';
const downloadIcon =
  '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5M5 19h14"/></svg>';
const moon =
  '<svg class="moon-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M20.4 14.3A8.4 8.4 0 0 1 9.7 3.6 8.5 8.5 0 1 0 20.4 14.3Z"/></svg><svg class="sun-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="3.8"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4m0-14.2-1.4 1.4M6.3 17.7l-1.4 1.4"/></svg>';
const boundaryIcons = [
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><circle cx="12" cy="12" r="3"/></svg>',
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/></svg>',
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 5 6v5c0 4.4 3 8.4 7 10 4-1.6 7-5.6 7-10V6l-7-3Z"/><path d="m9 12 2 2 4-4"/></svg>',
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 9h18M8 4v5"/></svg>',
];
const windowMarks = '<span class="window-marks" aria-hidden="true"><i></i><i></i><i></i></span>';
const cliLines = [
  'pnpm build:cli',
  './target/debug/devnook project list',
  './target/debug/devnook service list',
  './target/debug/devnook ports',
];

export function renderPage(locale, release) {
  const t = content[locale];
  if (!t) throw new Error('Unknown website language');
  validateRelease(release);
  const e = escapeHtml;
  const prefix = locale === 'zh' ? './' : '../';
  const pageUrl = `${origin}${basePath}${locale === 'en' ? 'en/' : ''}`;
  const readme = `${repo}/blob/main/${locale === 'zh' ? 'README.md' : 'README.en.md'}`;
  const sourceUrl = `${readme}#${locale === 'zh' ? '快速开始' : 'quick-start'}`;
  const cards = capabilities
    .map((capability) => {
      const { id, path, target, isNew } = capability;
      const item = capability[locale];
      const href = target || `${readme}#${item.anchor}`;
      const badge = `<span class="new-flag">${e(t.newFeature)}</span>`;
      return `<article class="cap-card" id="cap-${id}" aria-labelledby="cap-${id}-title">
      <div class="cap-label">
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="${path}"/></svg>
        <h3 id="cap-${id}-title">${e(item.title)}</h3>${isNew ? badge : ''}
      </div>
      <p>${e(item.lead)}</p>
      <ul>${item.items.map((line) => `<li>${e(line)}</li>`).join('')}${item.extra ? `<li>${badge} ${e(item.extra)}</li>` : ''}</ul>
      <a class="text-link" href="${e(href)}">${e(item.action)} <span aria-hidden="true">${target ? '→' : '↗'}</span></a>
    </article>`;
    })
    .join('');
  const headingLine = (line) => `<span class="heading-line">${e(line)}</span>`;
  const screenshot = (feature) =>
    `<figure class="feature-preview"><a data-image-link data-scene="${feature.scene}" href="${prefix}assets/${feature.scene}-dark-${locale}.png" target="_blank" rel="noopener" aria-label="${e(t.previewZoom)}"><img data-theme-image="${feature.scene}" data-prefix="${prefix}" src="${prefix}assets/${feature.scene}-dark-${locale}.png" width="${feature.imageWidth || 1280}" height="${feature.imageHeight || 800}" loading="lazy" alt="${e(feature.alt)}"></a><figcaption><span>${e(feature.caption)}</span><span class="preview-links"><a class="preview-full" data-image-link data-scene="${feature.scene}" href="${prefix}assets/${feature.scene}-dark-${locale}.png" target="_blank" rel="noopener" aria-label="${e(t.previewZoom)}">${e(t.previewFull)} ${arrow}</a></span></figcaption></figure>`;
  const demoDuration = (id) => e(t.demoDuration.replace('{seconds}', demos[id].seconds));
  const keys = '<kbd>⌃</kbd><kbd>⌘</kbd><kbd>K</kbd>';
  const stack = [
    ['PostgreSQL', 'docker compose up db'],
    ['Meridian API', 'pnpm dev:api'],
    ['Storefront', 'pnpm dev:web'],
  ];
  const teaser = `${prefix}assets/demos/05-port-in-use`;
  const subtitles = (asset) =>
    ['zh', 'en']
      .map((language) => {
        const name = language === 'zh' ? '简体中文' : 'English';
        const selected = language === locale ? ' default' : '';
        return `<track kind="captions" src="${asset}.${language}.vtt" srclang="${language}" label="${name}"${selected}>`;
      })
      .join('');
  const scenarioAsset = `${prefix}assets/demos/06-return-to-project`;
  const scenarioMovie = `${scenarioAsset}-${locale}`;
  const dialog = (
    id,
    asset,
    title,
    captions,
  ) => `<dialog id="${id}" class="story-dialog" aria-labelledby="${id}-title">
      <header><strong id="${id}-title">${e(title)}</strong><form method="dialog"><button class="icon-button" aria-label="${e(t.closeDemo)}">×</button></form></header>
      <video controls playsinline preload="none" width="1440" height="900" aria-label="${e(title)}">
        <source src="${asset}.mp4" type="video/mp4">${subtitles(captions)}
      </video>
      <a class="text-link" href="${asset}.mp4">${e(t.demoFile)} ${arrow}</a>
    </dialog>`;
  const featureMedia = (feature) => {
    const demo = demos[feature.id];
    if (!demo) return screenshot(feature);
    const asset = `${prefix}assets/demos/${demo.file}`;
    const label = e(t.demoLabels[feature.id]);
    const poster = `${asset}${locale === 'en' ? '.en' : ''}.jpg`;
    return `<figure class="feature-demo" id="demo-${feature.id}"><figcaption>${play}<span class="demo-title">${label}</span><span class="demo-duration">${demoDuration(feature.id)}</span></figcaption><video controls playsinline preload="none" width="1600" height="1000" poster="${poster}" aria-label="${label}"><source src="${asset}.mp4" type="video/mp4">${subtitles(asset)}</video><a class="text-link" href="${asset}.mp4">${e(t.demoFile)} ${arrow}</a></figure>`;
  };
  const mb = (bytes) => `${(bytes / 1_000_000).toFixed(2)} MB`;
  const hasDownloads = release.builds.some((build) => build.published);
  const shareImage = `${origin}${basePath}assets/share-${locale}.png`;
  const share = (target) => `<div class="share-demo" hidden>
    <button type="button" data-share="${target}" data-copied="${e(t.linkCopied)}">
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>
      <span aria-live="polite">${e(t.shareDemo)}</span>
    </button>
    <label hidden>${e(t.manualLink)}<input readonly type="text"></label>
  </div>`;
  const signingNote = (build) =>
    build.dmgBytes === null
      ? ''
      : build.signing === 'ad-hoc'
        ? t.unsignedNote
        : build.notarized
          ? t.signedNote
          : t.notNotarized;
  const sameSigning = release.builds.every(
    (build) => signingNote(build) === signingNote(release.builds[0]),
  );
  const renderBuild = (build) => {
    const { arch, published, sha256 } = build;
    const label = architectures[arch].label;
    const checksum = checksumFilename(arch);
    const url = published ? build.url : sourceUrl;
    const state = build.dmgBytes === null ? t.releasePending : t.releaseLocal;
    return `<article class="release-build" data-arch="${arch}">
      <div class="build-choice">
        <div><h3>${label}</h3><p>${e(t.chipNames[arch])}</p></div>
        <a class="button primary release-action" href="${e(url)}"${published ? ' download' : ''}>
          <span>${e(published ? t.download.replace('macOS', label) : t.buildSource)}</span>${published ? downloadIcon : arrow}
        </a>
      </div>
      ${!published ? `<p class="release-note">${e(state)} · ${e(t.pendingNote)}</p>` : ''}
      ${!sameSigning && sha256 ? `<p class="release-note">${e(signingNote(build))}</p>` : ''}
      ${
        sha256
          ? `<details class="checksum">
        <summary><span>${e(t.dmgSize)} ${mb(build.dmgBytes)} · ${e(t.appSize)} ${mb(build.appBytes)}</span><span>${e(t.hash)} <span aria-hidden="true"></span></span></summary>
        <code>${sha256}</code>
        ${
          published
            ? `<a href="${e(new URL(checksum, url).href)}">${e(t.checksumFile)} · ${checksum} ↓</a>
        <p>${e(t.verify)}</p><code>shasum -a 256 -c ${checksum}</code>`
            : ''
        }
      </details>`
          : ''
      }
    </article>`;
  };
  const steps = ['#installers', '#demo-projects', '#demo-services'];
  return `<!doctype html>
<html lang="${t.lang}" data-locale="${locale}" data-theme="dark">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'">
  <title>${e(t.title)}</title>
  <meta name="description" content="${e(t.description)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="DevNook">
  <meta property="og:title" content="${e(t.title)}">
  <meta property="og:description" content="${e(t.description)}">
  <meta property="og:url" content="${pageUrl}">
  <meta property="og:image" content="${shareImage}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${e(t.shareAlt)}">
  <meta property="og:locale" content="${locale === 'zh' ? 'zh_CN' : 'en_US'}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${e(t.title)}">
  <meta name="twitter:description" content="${e(t.description)}">
  <meta name="twitter:image" content="${shareImage}">
  <meta name="twitter:image:alt" content="${e(t.shareAlt)}">
  <link rel="canonical" href="${pageUrl}">
  <link rel="alternate" hreflang="zh-CN" href="${origin}${basePath}">
  <link rel="alternate" hreflang="en" href="${origin}${basePath}en/">
  <link rel="alternate" hreflang="x-default" href="${origin}${basePath}">
  <link rel="icon" type="image/svg+xml" href="${prefix}assets/devnook.svg">
  <script src="${prefix}theme.js"></script>
  <link rel="stylesheet" href="${prefix}style.css">
  <link rel="stylesheet" href="${prefix}launchpad.css">
  <script src="${prefix}launchpad.js" defer></script>
  <link rel="stylesheet" href="${prefix}scenarios.css">
  <script src="${prefix}scenarios.js" defer></script>
  <script src="${prefix}main.js" defer></script>
</head>
<body>
  <a class="skip-link" href="#content">${e(t.skip)}</a>
  <header class="site-header">
    <div class="container header-inner">
      <a class="brand" href="${prefix}" aria-label="DevNook"><img src="${prefix}assets/devnook.svg" width="36" height="36" alt=""><span>DevNook<span class="brand-dot">.</span></span></a>
      <span class="version-tag" aria-hidden="true">v${e(release.version)}</span>
      <nav id="navigation" aria-label="${e(t.menu)}"><a href="#capabilities">${e(t.allFeatures)}</a><a href="#workflow">${e(t.nav[0])}</a><a href="#scenarios">${e(t.interactive)}</a><a href="#features">${e(t.nav[1])}</a><a href="#questions">${e(t.nav[2])}</a><a href="${repo}">GitHub ${arrow}</a></nav>
      <div class="header-actions">
        <a class="language-link" href="${locale === 'zh' ? 'en/' : '../'}" lang="${locale === 'zh' ? 'en' : 'zh-CN'}" hreflang="${locale === 'zh' ? 'en' : 'zh-CN'}" aria-label="${e(t.language)}">${e(t.languageText)}</a>
        <button class="icon-button" id="theme-toggle" type="button" aria-label="${e(t.theme[0])}" data-label-light="${e(t.theme[0])}" data-label-dark="${e(t.theme[1])}">${moon}</button>
        <a class="header-start" href="#download">${e(t.start)} ${downloadIcon}</a>
        <button class="icon-button menu-toggle" id="menu-toggle" type="button" aria-expanded="false" aria-controls="navigation" aria-label="${e(t.menu)}"><span></span><span></span></button>
      </div>
    </div>
  </header>
  <main id="content">
    <div class="hero-stage">
      <canvas class="weather" aria-hidden="true"></canvas>
      <section class="hero container" aria-labelledby="hero-title">
        <div class="hero-copy">
        <p class="hero-kicker">${e(t.eyebrow)}</p>
        <h1 id="hero-title">${t.heading.map(headingLine).join(locale === 'en' ? ' ' : '')}</h1>
        <p class="hero-lead">${t.intro.map((line) => `<span>${e(line)}</span>`).join(' ')}</p>
        <div class="hero-actions">
          <a class="button primary" href="#download"><span>${e(hasDownloads ? t.macDownload : t.buildSource)}</span>${downloadIcon}</a>
          <a class="button try-link" href="#try"><svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M5 3 21 12 5 21Z"/></svg>${e(t.tryDemo)}</a>
        </div>
        <p class="hero-meta">${e(t.meta)} · <a href="#capabilities">${e(t.allFeatures)} ↓</a></p>
        </div>
        <figure id="try" aria-label="${e(t.tryDemo)}">
          <div class="launchpad" hidden>
            <div class="lp-bar">${windowMarks}<strong>DevNook</strong><span>${e(t.sample)}</span>
              <button id="motion"></button><button id="replay"></button>
            </div>
            <div class="lp-body">
              <div class="lp-search">
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
                <input id="project-query" type="search" autocomplete="off" spellcheck="false" placeholder="${e(t.searchDemo)}" aria-label="${e(t.searchDemo)}" aria-controls="plan-picker">
                <button class="keys" id="shortcut" aria-controls="plan-picker" aria-label="${e(t.shortcut)}" title="${e(t.shortcut)}">${keys}</button>
              </div>
              <div id="plan-picker" hidden>
                <div class="picker-heading"><strong>${e(t.choose)}</strong><button id="back">${e(t.back)} <kbd>esc</kbd></button></div>
                <div class="lp-projects"></div>
              </div>
              <div class="lp-detail">
                <div class="lp-heading"><div><h2></h2><p></p></div><button id="plan"></button></div>
                <div class="lp-services"></div>
                <div class="lp-console"><div class="lp-caption"><span></span><button id="cancel" hidden>${e(t.cancel)}</button></div><div class="lp-output"></div></div>
                <p class="sr-only" role="status"></p>
              </div>
            </div>
          </div>
          <noscript><a class="lp-fallback" href="${teaser}.mp4"><img src="${prefix}assets/overview-dark-${locale}.png" width="1280" height="800" alt="${e(t.previewAlt)}">${e(t.featuredDemo)}</a></noscript>
          <figcaption><span>${e(t.previewNote)}</span>${share('try')}</figcaption>
        </figure>
      </section>
    </div>
    <section class="compare container section" id="workflow" aria-labelledby="workflow-title">
      <div class="section-heading">
        <h2 id="workflow-title">${t.workflowTitle.map((line) => `<span>${e(line)}</span>`).join(locale === 'en' ? ' ' : '')}</h2>
        <p class="section-lead">${e(t.workflowIntro)}</p>
      </div>
      <div class="compare-scenes">
        <article class="manual">
          <h3>${e(t.manual)}</h3>
          <div class="compare-stage">
            <div class="manual-file"><code>README.md</code>${e(t.lookup)}</div>
            ${stack.map(([, command], i) => `<div class="manual-window"><div>${windowMarks}${e(t.terminals[i])}</div><code>${command}</code></div>`).join('')}
          </div>
        </article>
        <article class="saved">
          <h3>${e(t.saved)}</h3>
          <div class="compare-stage">
            <div class="saved-plan">
              <div class="saved-search"><strong>Meridian Shop</strong><span class="keys" aria-label="Control Command K">${keys}</span></div>
              <p>↵ &nbsp;${e(t.previewPlan)}</p>
              ${stack.map(([name]) => `<div class="saved-service">${name}<span>✓ ${e(t.ready)}</span></div>`).join('')}
            </div>
          </div>
        </article>
      </div>
      <button id="compare-replay" hidden><span aria-hidden="true">↻</span> ${e(t.replayComparison)}</button>
    </section>
    ${renderScenarios(locale, windowMarks, `<div class="scene-actions"><a class="text-link" href="${scenarioMovie}.mp4" data-play-story="scenario-story">${play}${e(t.scenarioMovie)}</a>${share('scenarios')}</div><a class="text-link" href="#download">${e(hasDownloads ? t.macDownload : t.buildSource)} ↓</a>`)}
    <section class="capabilities container section" id="capabilities" aria-labelledby="cap-title">
      <div class="section-heading split">
        <div><p class="eyebrow">${e(t.allFeatures)}</p><h2 id="cap-title">${e(t.capTitle)}</h2></div>
        <p class="section-lead">${e(t.capIntro)} <a href="${sourceUrl}">${e(t.buildSource)} ${arrow}</a></p>
      </div>
      <div class="cap-grid">${cards}</div>
    </section>
    <section class="features-section container section" id="features" aria-labelledby="features-title">
      <div class="section-heading split"><div><p class="eyebrow">${e(t.featuresEyebrow)}</p><h2 id="features-title">${e(t.featuresTitle)}</h2></div><p class="section-lead">${e(t.featuresIntro)}</p></div>
      <nav class="feature-index" id="demos" aria-label="${e(t.featuresEyebrow)}">${t.features.map((feature, index) => `<a href="#${feature.id}" data-feature-link="${feature.id}">${e(t.featureNav[index])}</a>`).join('')}</nav>
      <div class="feature-stories">${t.features.map((feature) => `<article class="feature-story" id="${feature.id}" aria-labelledby="${feature.id}-title"><div class="feature-copy"><p class="eyebrow"><span class="eyebrow-dot" aria-hidden="true"></span>${e(feature.label)}</p><h3 id="${feature.id}-title">${e(feature.title).replaceAll('\n', '<br>')}</h3><p>${e(feature.body)}</p><p class="feature-note">${e(feature.note)}</p>${feature.id === 'ports' ? `<a class="text-link" href="${teaser}.mp4" data-play-story="port-story">${play}${e(t.featuredDemo)}</a>` : ''}${share(feature.id)}</div>${featureMedia(feature)}</article>`).join('')}</div>
    </section>
    <section class="boundary-section" aria-labelledby="boundary-title"><div class="container"><div class="boundary-heading"><p class="eyebrow">${e(t.boundaryEyebrow)}</p><h2 id="boundary-title">${e(t.localTitle)}</h2></div><div class="boundary-grid">${t.localItems.map(([title, body], index) => `<article class="boundary-card"><span class="boundary-icon">${boundaryIcons[index]}</span><h3>${e(title)}</h3><p>${e(body)}</p></article>`).join('')}</div></div></section>
    <section class="agents-section" id="agents" aria-labelledby="agents-title"><div class="container agents-grid"><div class="agents-copy"><p class="eyebrow">${e(t.agentsEyebrow)}</p><h2 id="agents-title">${t.agentsTitle.map(headingLine).join(' ')}</h2><p class="agents-body">${e(t.agentsBody)}</p><blockquote class="agents-example">${e(t.agentExample)}</blockquote>
        <div class="prompt-actions" hidden><button type="button" data-success="${e(t.copied)}" data-error="${e(t.copyManually)}">${e(t.copyPrompt)}</button><span role="status"></span></div>
        <p class="agents-note">${e(t.agentsNote)}</p><p class="agents-badge"><span class="pulse-dot" aria-hidden="true"></span>${e(t.readonlyBadge)}</p><a class="text-link" href="${repo}/blob/main/docs/PHASE-3.md#通过-skill-登记单个项目">${e(t.agentsLink)} ${arrow}</a></div><div class="integration-examples"><div class="terminal"><div class="terminal-bar">${windowMarks}<span class="terminal-title">CLI / ${locale === 'zh' ? '终端' : 'TERMINAL'}</span><span class="terminal-badge">${e(t.readonlyBadge)}</span></div><pre><code>${cliLines.map((line) => `<span class="terminal-line"><span class="prompt" aria-hidden="true">$</span> ${e(line)}</span>`).join('\n')}</code></pre><p class="terminal-note">${e(t.cliNote)}</p></div></div></div></section>
    <section class="questions container section" id="questions" aria-labelledby="questions-title"><div class="faq-heading"><p class="eyebrow">${e(t.faqEyebrow)}</p><h2 id="questions-title">${e(t.faqTitle)}</h2><p class="faq-more">${e(t.faqMore)}<a href="${repo}/issues">${e(t.faqMoreLink)} ${arrow}</a></p></div><div class="faq-list">${t.faqs.map(([question, answer]) => `<details><summary><span>${e(question)}</span><span class="summary-plus" aria-hidden="true">+</span></summary><p>${e(answer)}</p></details>`).join('')}</div></section>
    <section class="download-section container" id="download" aria-labelledby="download-title">
      <div class="download-panel">
        <div class="download-copy">
          <p class="eyebrow">${e(t.downloadEyebrow)} · v${e(release.version)}</p>
          <h2 id="download-title">${e(hasDownloads ? t.downloadTitle : t.buildSource)}</h2>
          <p>${e(hasDownloads ? t.downloadIntro : t.pendingNote)}</p>
          <p class="requirements">${e(t.requirements)}</p>
        </div>
        <div class="release-panel" id="installers">
          <p>${e(t.chipHelp)}</p>
          <div class="release-builds">${release.builds.map(renderBuild).join('')}</div>
          ${sameSigning && signingNote(release.builds[0]) ? `<p class="release-note">${e(signingNote(release.builds[0]))}</p>` : ''}
          <a class="text-link" href="${repo}/releases">${e(t.releases)} ${arrow}</a>
        </div>
        <div class="dev-install">
          <p>${e(t.devIntro)}</p>
          <a class="text-link" href="${sourceUrl}">${e(t.buildSource)} ${arrow}</a>
        </div>
      </div>
      ${
        hasDownloads
          ? `<div class="first-run" id="first-run">
        <h3>${e(t.firstTitle)}</h3>
        <ol>${t.firstSteps
          .map(
            ([title, body], i) => `<li><h4>${e(title)}</h4><p>${e(body)}</p>
          <a class="text-link" href="${steps[i]}">${e(t.firstLinks[i])} ↑</a></li>`,
          )
          .join('')}</ol>
      </div>`
          : ''
      }
    </section>
    <noscript><p class="container no-script">${e(t.noScript)}</p></noscript>
    ${dialog('port-story', teaser, t.featuredDemo, teaser)}
    ${dialog('scenario-story', scenarioMovie, t.scenarioMovie, scenarioAsset)}
  </main>
  <footer class="site-footer">
    <div class="container footer-top"><div><a class="brand" href="${prefix}"><img src="${prefix}assets/devnook.svg" width="32" height="32" alt=""><span>DevNook<span class="brand-dot">.</span></span></a><p>${e(t.footer)}</p></div><nav aria-label="Footer"><a href="${readme}">${e(t.docs)}</a><a href="${repo}/issues">${e(t.issues)}</a><a href="${repo}/blob/main/LICENSE">${e(t.license)}</a><a href="https://hreshhao.com/">${e(t.author)} ${arrow}</a></nav></div>
    <div class="container footer-bottom"><p>© 2026 Hresh · DevNook</p><p>${e(t.meta)}</p></div>
  </footer>
</body>
</html>\n`;
}
