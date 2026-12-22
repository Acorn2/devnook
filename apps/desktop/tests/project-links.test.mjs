import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/ProjectLinks.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { changedLinks, linkSuggestions } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
);

test('preference edits omit unchanged URLs and distinguish clearing from missing fields', () => {
  const before = { repo_url: 'https://git.test/org/app' };
  assert.deepEqual(changedLinks(before, { repo_url: before.repo_url + ' ' }), {});
  assert.deepEqual(changedLinks(before, { repo_url: '  ' }), { repo_url: '' });
  assert.deepEqual(changedLinks({}, { homepage_url: ' https://app.test ' }), {
    homepage_url: 'https://app.test',
  });
});

test('detection fills blanks and offers replacements without overwriting drafts', () => {
  const current = { homepage_url: 'https://app.test' };
  const detected = { repo_url: 'https://git.test/demo', homepage_url: 'https://docs.test' };
  assert.deepEqual(linkSuggestions(current, detected), {
    fill: { repo_url: detected.repo_url },
    alternatives: { homepage_url: detected.homepage_url },
  });
  assert.deepEqual(linkSuggestions(detected, detected), { fill: {}, alternatives: {} });
  assert.deepEqual(linkSuggestions(current, {}), { fill: {}, alternatives: {} });
});

test('custom link patches preserve stable IDs, omit unrelated edits and allow clearing the last link', () => {
  const link = { id: 'one', name: 'Builds', url: 'https://build.example.org/' };
  const before = { custom_links: [link] };
  assert.deepEqual(changedLinks(before, { custom_links: [{ ...link, name: ' Builds ' }] }), {});
  const renamed = { ...link, name: 'Deploy' };
  assert.deepEqual(changedLinks(before, { custom_links: [renamed] }), { custom_links: [renamed] });
  assert.deepEqual(changedLinks(before, { custom_links: [] }), { custom_links: [] });
  assert.deepEqual(changedLinks({}, { custom_links: [] }), {});
});
