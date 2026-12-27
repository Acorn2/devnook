import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

function loadTs(path) {
  const source = fs.readFileSync(new URL(path, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

const i18nMock = `
export function t(key, args = []) {
  return key.replace(/\\{\\{(\\d+)\\}\\}/g, (_, i) => String(args[Number(i)] ?? ''));
}
`;

async function loadPresentation() {
  const source = fs
    .readFileSync(new URL('../src/DiskUsagePresentation.ts', import.meta.url), 'utf8')
    .replace(
      "import { t } from './i18n';",
      `const { t } = await import('data:text/javascript;base64,${Buffer.from(i18nMock).toString('base64')}');`,
    );
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

test('formatBytes handles zero, bytes, MB and GB', async () => {
  const { formatBytes } = await loadPresentation();
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(5 * 1024 * 1024), '5.00 MB');
  assert.equal(formatBytes(12.5 * 1024 * 1024 * 1024), '12.5 GB');
});

test('diskItemMatches filters safe, idle, protected and search query', async () => {
  const { diskItemMatches, selectableIds, volumePercent } = await loadPresentation();
  const base = {
    id: '1',
    project_id: 'p1',
    project_name: 'Tongliao',
    project_path: '/Users/dev/tongliao',
    relative_path: '.tmp/old-check',
    full_path: '/Users/dev/tongliao/.tmp/old-check',
    category: 'tmp_task',
    safety: 'safe',
    logical_bytes: 1024,
    file_count: 2,
    modified_at: 100,
    project_last_used_at: 100,
    idle_days: 10,
    stale_days: 9,
    truncated: false,
  };
  const handoff = { ...base, id: '2', relative_path: '.tmp/handoffs', safety: 'protected', category: 'protected_tmp' };
  const fresh = { ...base, id: '3', relative_path: '.tmp/today', stale_days: 1 };

  assert.equal(diskItemMatches(base, 'safe', 'tongliao old'), true);
  assert.equal(diskItemMatches(base, 'idle', ''), true);
  assert.equal(diskItemMatches(fresh, 'idle', ''), false);
  assert.equal(diskItemMatches(handoff, 'safe', ''), false);
  assert.equal(diskItemMatches(handoff, 'protected', ''), true);
  assert.deepEqual(selectableIds([base, handoff, fresh], new Set(['1', '2', '3'])), ['1', '3']);
  assert.equal(
    volumePercent({ mount_point: '/', total_bytes: 100, used_bytes: 85, available_bytes: 15, low_space: false }),
    85,
  );
  const { diskAlertLevel } = await loadPresentation();
  const prefs = { staleDays: 7, minCleanableMb: 500, lowSpaceGb: 50, criticalSpaceGb: 20 };
  const GiB = 1024 * 1024 * 1024;
  const MiB = 1024 * 1024;
  assert.equal(
    diskAlertLevel({ mount_point: '/', total_bytes: 500 * GiB, used_bytes: 485 * GiB, available_bytes: 15 * GiB, low_space: true }, null, prefs),
    'critical',
  );
  assert.equal(
    diskAlertLevel({ mount_point: '/', total_bytes: 500 * GiB, used_bytes: 465 * GiB, available_bytes: 35 * GiB, low_space: true }, null, prefs),
    'low',
  );
  assert.equal(
    diskAlertLevel(
      { mount_point: '/', total_bytes: 500 * GiB, used_bytes: 300 * GiB, available_bytes: 200 * GiB, low_space: false },
      { items: [{ ...base, logical_bytes: 600 * MiB, stale_days: 8 }] },
      prefs,
    ),
    'stale',
  );
  assert.equal(
    diskAlertLevel(
      { mount_point: '/', total_bytes: 500 * GiB, used_bytes: 300 * GiB, available_bytes: 200 * GiB, low_space: false },
      { items: [{ ...base, logical_bytes: 600 * MiB, stale_days: 3 }] },
      prefs,
    ),
    'ok',
  );
  const { groupDiskItemsByProject } = await loadPresentation();
  const grouped = groupDiskItemsByProject([
    base,
    handoff,
    { ...base, id: '4', project_id: 'p2', project_name: 'Alpha', logical_bytes: 5000 },
  ]);
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].project_name, 'Alpha');
  assert.equal(grouped[1].project_name, 'Tongliao');
  assert.equal(grouped[1].items.length, 2);
  assert.equal(grouped[1].safe_items.length, 1);
  assert.equal(grouped[1].safe_bytes, 1024);
});
