import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/RainDrops.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { rainDrops, vertexLimit, mergeRadius } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
);

test('beads conserve volume at contact until the runoff limit', () => {
  assert.ok(Math.abs(mergeRadius(3, 4) ** 3 - 91) < 1e-6);
  assert.equal(mergeRadius(7, 7), 8);
});

test('motion uses elapsed scene time, pauses exactly and leaves a film only at full quality', () => {
  const render = rainDrops(1280, 800);
  const still = render(15, 0.6, false).slice();
  assert.deepEqual(render(15, 0.6, false), still);
  const wet = render(15.2, 0.6, false).slice();
  assert.notDeepEqual(wet, still);
  assert.ok(wet.some((v, i) => i % 4 === 3 && v < 0));
  const limited = render(15.2, 0.6, true);
  assert.ok(limited.length < wet.length);
  assert.ok(!limited.some((v, i) => i % 4 === 3 && v < 0));
  assert.deepEqual(render(15.2, 0.6, false), wet);
});

test('a saturated large pane still has moving drops and fits its vertex buffer', () => {
  const render = rainDrops(3840, 2160);
  for (let i = 0; i <= 40; i++) {
    const points = render(i * 0.1, 1, false);
    assert.ok(points.length > 0 && points.length <= vertexLimit * 4);
    assert.ok(points.every(Number.isFinite));
    if (i > 0) assert.ok(points.some((v, j) => j % 4 === 3 && v > 0));
  }
});
