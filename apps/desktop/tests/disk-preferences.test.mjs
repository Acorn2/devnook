import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

async function loadPrefs() {
  const source = fs
    .readFileSync(new URL('../src/DiskPreferences.ts', import.meta.url), 'utf8')
    .replace(
      "import { usePreference } from './WorkbenchPreferences';",
      'const usePreference = () => { throw new Error("unused"); };',
    );
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

test('readDiskPreferences supplies defaults and clamps invalid values', async () => {
  const { DEFAULT_DISK_PREFERENCES, readDiskPreferences } = await loadPrefs();
  assert.deepEqual(readDiskPreferences(null), DEFAULT_DISK_PREFERENCES);
  assert.deepEqual(readDiskPreferences({}), DEFAULT_DISK_PREFERENCES);
  assert.deepEqual(
    readDiskPreferences({
      staleDays: 0,
      minCleanableMb: 99999,
      lowSpaceGb: 15,
      criticalSpaceGb: 40,
      dockBadge: false,
    }),
    {
      staleDays: 1,
      minCleanableMb: 20480,
      lowSpaceGb: 15,
      criticalSpaceGb: 15,
      dockBadge: false,
    },
  );
  assert.deepEqual(
    readDiskPreferences({
      staleDays: 'bad',
      minCleanableMb: 25,
      lowSpaceGb: 500,
      criticalSpaceGb: 1,
      dockBadge: 'yes',
    }),
    {
      staleDays: 7,
      minCleanableMb: 100,
      lowSpaceGb: 300,
      criticalSpaceGb: 5,
      dockBadge: true,
    },
  );
});
