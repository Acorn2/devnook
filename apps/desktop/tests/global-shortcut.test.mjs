import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/GlobalShortcutModel.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { savedBinding, launchDisposition } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputText).toString('base64')
);

test('global shortcut preference accepts only supported combinations, including explicit Off', () => {
  assert.equal(savedBinding(null), 'control_command_k');
  assert.equal(savedBinding('Command+Q'), 'control_command_k');
  for (const key of ['option_shift_space', 'control_shift_d', 'off'])
    assert.equal(savedBinding(key), key);
});

test('global shortcut waits only for window visibility and preserves an open search', () => {
  const request = { visible: false, blocked: false, launcherOpen: false, dialogOpen: false };
  assert.equal(launchDisposition(request), 'wait');
  assert.equal(launchDisposition({ ...request, visible: true }), 'open');
  assert.equal(
    launchDisposition({ ...request, visible: true, launcherOpen: true, dialogOpen: true }),
    'refocus',
  );
});

test('declines requests during confirmations or when unavailable, even if still hidden', () => {
  for (const visible of [true, false]) {
    const request = { visible, blocked: false, launcherOpen: false, dialogOpen: true };
    assert.equal(launchDisposition(request), 'discard');
    assert.equal(launchDisposition({ ...request, dialogOpen: false, blocked: true }), 'discard');
  }
});
