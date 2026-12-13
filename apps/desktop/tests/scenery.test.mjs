import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/Scenery.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { sceneSize, framePressure, stormPulse } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
);

test('scene resolution respects display scale and caps Retina sampling', () => {
  assert.deepEqual(sceneSize(1280, 800, 1), [1280, 800]);
  assert.deepEqual(sceneSize(1280, 800, 2), [1920, 1200]);
  assert.deepEqual(sceneSize(1, 1, 0.65), [1, 1]);
});

test('large and portrait backgrounds stay within budget without cropping', () => {
  for (const [width, height] of [
    [3840, 2160],
    [1080, 2560],
    [5120, 1440],
  ]) {
    const [x, y] = sceneSize(width, height, 2);
    assert.ok(x > 0 && y > 0 && x * y <= 2_400_000);
    assert.ok(Math.abs(x / y - width / height) < 0.01);
  }
});

test('occasional stalls are tolerated and recovery needs sustained smooth frames', () => {
  const check = framePressure();
  assert.equal(check(5000), false);
  for (let i = 0; i < 100; i++) assert.equal(check(16), false);
  for (let i = 0; i < 29; i++) assert.equal(check(50), false);
  assert.equal(check(50), true);
  for (let i = 0; i < 900; i++) assert.equal(check(40), true);
  for (let i = 0; i < 200; i++) assert.equal(check(20), true);
  assert.equal(check(100), true);
  for (let i = 0; i < 104; i++) assert.equal(check(20), true);
  assert.equal(check(20), false);
  assert.equal(check(50), false);
});

test('lightning has a single rise and decay with quiet time between storms', () => {
  assert.equal(stormPulse(0).strength, 0);
  assert.equal(stormPulse(1.75).strength, 1);
  assert.equal(stormPulse(3).strength, 0);
  const peaks = [];
  let prior = 0;
  let rising = false;
  for (let frame = 0; frame < 180 * 24; frame++) {
    const seconds = frame / 24;
    const { strength } = stormPulse(seconds);
    assert.ok(strength >= 0 && strength <= 1);
    if (strength > prior) rising = true;
    if (strength < prior && rising) {
      peaks.push(seconds);
      rising = false;
    }
    prior = strength;
  }
  assert.equal(peaks.length, 7);
  for (let i = 1; i < peaks.length; i++) assert.ok(peaks[i] - peaks[i - 1] > 20);
});
