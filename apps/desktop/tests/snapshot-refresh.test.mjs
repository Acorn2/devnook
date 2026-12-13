import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/SnapshotRefresh.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { snapshotRefresh, snapshotHealth } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputText).toString('base64')
);

function fixture() {
  const reads = [],
    updates = [],
    busy = [];
  const queue = snapshotRefresh(
    () => new Promise((resolve) => reads.push(resolve)),
    (value) => updates.push(value),
    (flag) => busy.push(flag),
  );
  return { ...queue, reads, updates, busy };
}
test('slow polling still publishes every completed snapshot without overlapping reads', async () => {
  const { poll, reads, updates } = fixture();
  for (let n = 1; n <= 4; n++) {
    const request = poll();
    assert.equal(poll(), request);
    assert.equal(reads.length, 1);
    reads.shift()(n);
    await request;
  }
  assert.deepEqual(updates, [1, 2, 3, 4]);
});
test('mutations discard stale results and coalesce into a fresh read, including mid-retry changes', async () => {
  const { poll, refresh, reads, updates, busy } = fixture();
  const pending = poll();
  for (const value of ['old', 'also old']) {
    assert.equal(refresh(), pending);
    assert.equal(refresh(), pending);
    reads.shift()(value);
    await Promise.resolve();
    assert.equal(reads.length, 1);
    assert.deepEqual(updates, []);
  }
  poll();
  reads.shift()('new');
  await pending;
  assert.deepEqual(updates, ['new']);
  assert.deepEqual(busy, [true, false]);
});
test('partial reads stay distinct from an unreachable or incompatible backend', () => {
  assert.equal(snapshotHealth('lsof', '', ''), 'partial');
  assert.equal(snapshotHealth('', 'busy', ''), 'partial');
  assert.equal(snapshotHealth('a', 'b', ''), 'partial');
  assert.equal(snapshotHealth('a', 'b', 'offline'), 'offline');
  assert.equal(snapshotHealth('a', 'Core 协议版本不一致', ''), 'incompatible');
  assert.equal(snapshotHealth('', '', ''), 'online');
});
