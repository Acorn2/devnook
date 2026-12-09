import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(
  new URL('../src/ProjectPagePresentation.ts', import.meta.url),
  'utf8',
);
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { relativeHtmlSelection, projectPageService } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
);

test('file picker preserves relative HTML paths and directory boundaries', () => {
  const root = '/tmp/project';
  const subpath = 'reports/本地 dashboard.HTM';
  assert.equal(relativeHtmlSelection(root, `${root}/${subpath}`), subpath);
  assert.equal(relativeHtmlSelection(`${root}/`, `${root}/${subpath}`), subpath);
  assert.equal(relativeHtmlSelection('/', '/index.html'), 'index.html');
  for (const path of [
    root,
    `${root}/`,
    '/tmp/project-backup/index.html',
    '/other/index.html',
    `${root}/../outside.html`,
    `${root}//index.html`,
    `${root}/./index.html`,
  ]) {
    assert.equal(relativeHtmlSelection(root, path), null, path);
  }
  assert.equal(relativeHtmlSelection('', '/index.html'), null);
});

test('display labels preserve service names and resolve only within the current project', () => {
  const page = { service_id: 'service-1' };
  const services = [
    { id: 'service-1', project_id: 'other', name: 'Different app' },
    { id: 'service-1', project_id: 'project', name: '原始名字 / API' },
  ];
  assert.equal(projectPageService('project', page, services), '原始名字 / API');
  assert.equal(projectPageService('missing', page, services), undefined);
  assert.equal(projectPageService('project', {}, services), undefined);
});
