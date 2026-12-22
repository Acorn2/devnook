import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/ProjectPresentation.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const moduleSource = outputText.replace(
  /from ['"]react['"]/,
  'from ' + JSON.stringify(import.meta.resolve('react')),
);
const { projectOrder, usageSnapshot, readPresentation } = await import(
  `data:text/javascript;base64,${Buffer.from(moduleSource).toString('base64')}`
);

test('recent usage is the default and existing sort preferences survive upgrades', () => {
  const read = (value) => {
    globalThis.localStorage = { getItem: () => value };
    return readPresentation().sort;
  };
  assert.equal(read(null), 'used');
  assert.equal(read('{'), 'used');
  for (const sort of ['recent', 'name', 'used']) {
    assert.equal(read(JSON.stringify({ version: 1, sort })), sort);
  }
  delete globalThis.localStorage;
});

test('usage snapshot freezes order, missing activity falls back to newest additions', () => {
  const projects = [
    { id: 'a', name: 'A', created_at: 1, last_used_ms: 10 },
    { id: 'b', name: 'B', created_at: 2, last_used_ms: 20 },
    { id: 'c', name: 'C', created_at: 3 },
    { id: 'd', name: 'D', created_at: 4 },
  ];
  const frozen = usageSnapshot(projects);
  const names = (sort, snapshot = frozen) =>
    [...projects]
      .sort(projectOrder(sort, snapshot, 'en'))
      .map((p) => p.id)
      .join('');
  assert.equal(names('used'), 'badc');
  projects[2].last_used_ms = 30;
  assert.equal(names('used'), 'badc');
  assert.equal(names('used', usageSnapshot(projects)), 'cbad');
  assert.equal(names('recent'), 'dcba');
  assert.equal(names('name'), 'abcd');
});
