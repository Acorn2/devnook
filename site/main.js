const root = document.documentElement;
const themeButton = document.querySelector('#theme-toggle');
function syncThemeLabel() {
  const dark = root.dataset.theme === 'dark';
  themeButton.setAttribute(
    'aria-label',
    dark ? themeButton.dataset.labelDark : themeButton.dataset.labelLight,
  );
  themeButton.setAttribute('aria-pressed', String(dark));
}
syncThemeLabel();
themeButton.addEventListener('click', () => {
  const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
  root.dataset.theme = next;
  try {
    localStorage.setItem('devnook.site.appearance', next);
  } catch {}
  syncThemeLabel();
  updateScreenshots(next);
});

const menuButton = document.querySelector('#menu-toggle');
const header = document.querySelector('.site-header');
function closeMenu() {
  header.classList.remove('nav-open');
  menuButton.setAttribute('aria-expanded', 'false');
}
menuButton.addEventListener('click', () => {
  const open = menuButton.getAttribute('aria-expanded') !== 'true';
  header.classList.toggle('nav-open', open);
  menuButton.setAttribute('aria-expanded', String(open));
});
document.querySelector('#navigation').addEventListener('click', (event) => {
  if (event.target.closest('a')) closeMenu();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && menuButton.getAttribute('aria-expanded') === 'true') {
    closeMenu();
    menuButton.focus();
  }
});

function updateScreenshots(appearance) {
  document.querySelectorAll('[data-theme-image]').forEach((preview) => {
    preview.src = `${preview.dataset.prefix}assets/${preview.dataset.themeImage}-${appearance}-${root.dataset.locale}.png`;
  });
  document.querySelectorAll('[data-image-link]').forEach((link) => {
    const prefix = link.closest('figure').querySelector('[data-theme-image]').dataset.prefix;
    link.href = `${prefix}assets/${link.dataset.scene}-${appearance}-${root.dataset.locale}.png`;
  });
}
updateScreenshots(root.dataset.theme);

// Keep the original article and video fragment links usable without JavaScript.
const links = [...document.querySelectorAll('[data-feature-link]')];
function showFeature(id) {
  for (const link of links) {
    const article = document.getElementById(link.dataset.featureLink);
    const active = article.id === id;
    article.hidden = !active;
    link.classList.toggle('is-active', active);
    if (active) link.setAttribute('aria-current', 'true');
    else {
      link.removeAttribute('aria-current');
      article.querySelector('video')?.pause();
    }
  }
}
function followFragment() {
  const target = document.getElementById(location.hash.slice(1));
  const article = target?.closest('.feature-story');
  if (article) {
    showFeature(article.id);
    target.scrollIntoView({ behavior: 'instant' });
  } else if (!links.some((link) => link.hasAttribute('aria-current')))
    showFeature(links[0].dataset.featureLink);
}
for (const link of links) {
  link.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    showFeature(link.dataset.featureLink);
    history.replaceState(null, '', link.hash);
  });
}
window.addEventListener('hashchange', followFragment);
followFragment();

// Animate once on entry. The default frame shows the full comparison without JS or motion.
const scenes = document.querySelectorAll('.compare-stage');
const compareReplay = document.querySelector('#compare-replay');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
function replayComparison() {
  scenes.forEach((scene) => {
    scene.classList.remove('playing');
    void scene.offsetWidth;
    scene.classList.add('playing');
  });
}
function syncComparison() {
  compareReplay.hidden = reduced.matches;
  if (reduced.matches) scenes.forEach((scene) => scene.classList.remove('playing'));
}
compareReplay.onclick = replayComparison;
reduced.addEventListener('change', syncComparison);
syncComparison();
const compareObserver = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      compareObserver.unobserve(entry.target);
      if (!reduced.matches) entry.target.classList.add('playing');
    }
  },
  { threshold: 0.3 },
);
scenes.forEach((scene) => compareObserver.observe(scene));

for (const link of document.querySelectorAll('[data-play-story]')) {
  const story = document.getElementById(link.dataset.playStory);
  if (typeof story.showModal !== 'function') continue;
  const video = story.querySelector('video');
  link.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    story.showModal();
    video.currentTime = 0;
    video.play().catch(() => {
      // Native playback controls and the MP4 link remain available.
    });
  });
  story.addEventListener('close', () => video.pause());
}

const promptActions = document.querySelector('.prompt-actions');
const copyPrompt = promptActions.querySelector('button');
promptActions.hidden = false;
copyPrompt.onclick = async () => {
  const result = promptActions.querySelector('[role="status"]');
  try {
    await navigator.clipboard.writeText(document.querySelector('.agents-example').textContent);
    result.textContent = copyPrompt.dataset.success;
  } catch {
    result.textContent = copyPrompt.dataset.error;
  }
};

// Share only public fragment IDs. Never include a local file path, query or form contents.
const publicPage = document.querySelector('link[rel="canonical"]').href;
const languageLink = document.querySelector('.language-link');
if (location.protocol === 'file:') languageLink.href += 'index.html';
function syncLanguageLink() {
  languageLink.hash = document.getElementById(location.hash.slice(1)) ? location.hash : '';
}
syncLanguageLink();
window.addEventListener('hashchange', syncLanguageLink);

// Demo selectors replace the current history entry, which doesn't fire hashchange.
document.addEventListener('click', (event) => {
  if (event.target.closest('[data-feature-link], .scene-guide nav a')) syncLanguageLink();
});

for (const button of document.querySelectorAll('[data-share]')) {
  const container = button.closest('.share-demo');
  const fallback = container.querySelector('label');
  const input = fallback.querySelector('input');
  const label = button.querySelector('span');
  const original = label.textContent;
  let timer;
  function resetShare() {
    clearTimeout(timer);
    label.textContent = original;
    fallback.hidden = true;
  }
  if (button.dataset.share === 'scenarios') {
    document.querySelector('.scene-guide nav').addEventListener('click', resetShare);
    window.addEventListener('hashchange', resetShare);
  }
  button.onclick = async () => {
    resetShare();
    const fragment =
      button.dataset.share === 'scenarios'
        ? document.querySelector('.scene-guide [aria-current]')?.hash || '#scenarios'
        : '#' + button.dataset.share;
    const link = publicPage + fragment;
    try {
      await navigator.clipboard.writeText(link);
      label.textContent = button.dataset.copied;
      timer = setTimeout(resetShare, 2400);
    } catch {
      input.value = link;
      fallback.hidden = false;
      input.focus();
      input.select();
    }
  };
  container.hidden = false;
}
