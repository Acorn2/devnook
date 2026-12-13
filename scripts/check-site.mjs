import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, join, dirname, sep } from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { capabilities } from '../site/capabilities.mjs';
import { demos, origin, basePath } from '../site/content.mjs';

const root = fileURLToPath(new URL('../dist/site', import.meta.url));
for (const file of ['scenarios.js', 'launchpad.js', 'main.js', 'theme.js']) {
  execFileSync(process.execPath, ['--check', join(root, file)], { stdio: 'inherit' });
}
let count = 0;
for (const relative of ['index.html', 'en/index.html']) {
  const path = join(root, relative);
  const html = await readFile(path, 'utf8');
  assert.match(html, relative.startsWith('en') ? /<html lang="en"/ : /<html lang="zh-CN"/);
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(new Set(ids).size, ids.length, 'Duplicate element IDs');
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  assert.match(html, /href="#try"/);
  for (const id of [
    'try',
    'project-query',
    'shortcut',
    'plan-picker',
    'back',
    'plan',
    'cancel',
    'motion',
    'replay',
    'workflow',
    'compare-replay',
    'demos',
    'scenarios',
    'download',
    'installers',
  ])
    assert.ok(ids.includes(id));
  assert.equal((html.match(/class="compare-stage"/g) || []).length, 2);
  assert.equal((html.match(/class="manual-window"/g) || []).length, 3);
  assert.equal((html.match(/class="saved-service"/g) || []).length, 3);
  for (const id of [...Object.keys(demos), 'tray']) {
    assert.ok(html.includes(`href="#${id}" data-feature-link="${id}"`));
    if (id !== 'tray') assert.ok(ids.includes(`demo-${id}`));
  }
  for (const id of ['sync', 'restore', 'tasks']) {
    assert.ok(html.includes(`href="#${id}-preview" aria-controls="scene-${id}"`));
    assert.ok(ids.includes(`scene-${id}`));
  }
  assert.match(html, /class="lp-fallback"/);
  const demoCount = Object.keys(demos).length + 2;
  assert.equal((html.match(/<video\b[^>]*\bpreload="none"/g) || []).length, demoCount);
  assert.doesNotMatch(html, /<video\b[^>]*\bautoplay\b/);
  const locale = relative.startsWith('en') ? 'en' : 'zh';
  const readme = await readFile(
    new URL(locale === 'en' ? '../README.en.md' : '../README.md', import.meta.url),
    'utf8',
  );
  const route = `${origin}${basePath}${locale === 'en' ? 'en/' : ''}`;
  const cover = `assets/share-${locale}.png`;
  const image = await readFile(join(root, cover));
  assert.equal(image.readUInt32BE(16), 1200, cover);
  assert.equal(image.readUInt32BE(20), 630, cover);
  assert.ok(html.includes(`<link rel="canonical" href="${route}">`));
  for (const tag of ['property="og:image"', 'name="twitter:image"']) {
    assert.ok(html.includes(`<meta ${tag} content="${origin}${basePath}${cover}">`));
  }
  for (const target of ['try', 'scenarios', ...Object.keys(demos), 'tray']) {
    assert.ok(html.includes(`data-share="${target}"`), `Missing share action: ${target}`);
  }
  count++;
  assert.equal(capabilities.length, 9);
  assert.ok(html.includes('href="#capabilities"'));
  assert.ok(readme.includes(`${route}#capabilities`));
  for (const { id, isNew, target, [locale]: item } of capabilities) {
    const card = html.match(
      new RegExp(`<article class="cap-card" id="cap-${id}"[^>]*>(.*?)</article>`, 's'),
    )?.[1];
    assert.ok(card?.includes(item.title), `Missing ${locale} card: ${id}`);
    assert.equal(card.includes('class="new-flag"'), Boolean(isNew || item.extra), id);
    if (target) assert.ok(card.includes(`href="${target}"`), id);
    else assert.ok(card.includes(`.md#${item.anchor}"`), id);
  }
  const headings = [...readme.matchAll(/^#{2,3} (.+)$/gm)].map(([, heading]) =>
    heading
      .toLowerCase()
      .replace(/[^\p{L}\p{N}_ -]/gu, '')
      .replaceAll(' ', '-'),
  );
  for (const { [locale]: item } of capabilities) {
    if (item.anchor) assert.ok(headings.includes(item.anchor), item.anchor);
  }
  for (const [, hash] of readme.matchAll(/(?:href="|\]\()#([^")]+)/g))
    assert.ok(headings.includes(hash), hash);
  for (const [, asset] of readme.matchAll(/(?:src="|\]\()site\/(assets\/[^")]+)/g)) {
    assert.ok((await stat(join(root, asset))).isFile(), asset);
  }
  assert.ok(readme.includes(`site/assets/launchpad-${locale}.gif`));
  assert.ok(readme.includes(`${route}#try`));
  const dialogs = {
    'port-story': '05-port-in-use',
    'scenario-story': `06-return-to-project-${locale}`,
  };
  for (const [id, file] of Object.entries(dialogs)) {
    assert.ok(html.includes(`/${file}.mp4" data-play-story="${id}"`), id);
  }
  for (const theme of ['dark', 'light']) {
    assert.ok((await stat(join(root, 'assets', `overview-${theme}-${locale}.png`))).isFile());
  }
  for (const id of [...Object.keys(demos), ...Object.keys(dialogs)]) {
    const file = dialogs[id];
    const story = file
      ? html.match(new RegExp(`<dialog id="${id}"[^>]*>(.*?)</dialog>`, 's'))?.[1]
      : html.match(
          new RegExp(`<article class="feature-story" id="${id}"[^>]*>(.*?)</article>`, 's'),
        )?.[1];
    if (file) assert.ok(story?.includes(`/${file}.mp4"`), id);
    assert.ok(story, `Missing feature: ${id}`);
    assert.doesNotMatch(story, /<(img|details)\b/, `Unexpected screenshot or accordion: ${id}`);
    assert.match(story, /<video\b[^>]*\bcontrols\b/);
    for (const language of ['zh', 'en']) {
      const track = story.match(new RegExp(`<track\\b[^>]*srclang="${language}"[^>]*>`, 'g')) || [];
      assert.equal(track.length, 1, `Missing or duplicate ${language} captions for ${id}`);
      assert.equal(/\bdefault\b/.test(track[0]), language === locale);
    }
  }
  for (const [, attribute, value] of html.matchAll(/\s(href|src|poster)="([^"]+)"/g)) {
    if (/^https?:/.test(value)) continue;
    if (value.startsWith('#')) {
      assert.ok(ids.includes(value.slice(1)), `Missing anchor: ${value}`);
      count++;
      continue;
    }
    let asset = resolve(dirname(path), value);
    assert.ok(
      asset.startsWith(resolve(root) + sep) || asset === resolve(root),
      'Asset escapes site',
    );
    if ((await stat(asset)).isDirectory()) asset = join(asset, 'index.html');
    assert.ok((await stat(asset)).isFile(), `Missing ${attribute}: ${value}`);
    count++;
  }
  assert.doesNotMatch(html, /\/Users\/|\.tmp\/|localhost:|127\.0\.0\.1/);
}
console.log(`Checked two static language routes, headings, and ${count} local links / assets.`);
