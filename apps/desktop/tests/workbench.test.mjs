import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/WorkbenchModel.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const {
  shortcuts,
  launcherMatches,
  recentServices,
  activeAtmosphere,
  readAtmosphere,
  defaultAtmosphere,
  readPins,
  readPinGroups,
  overviewMode,
  currentGroup,
  updateGroupPins,
  movePin,
} = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('only saved services in existing projects can be shortcuts, even with duplicate names', () => {
  const project = { id: 'one', name: 'App' };
  const plan = { id: 'one', name: 'App', service_ids: ['one'] };
  const service = (id, project_id, started_at) => ({
    definition: { id, name: 'App', project_id },
    current_run: started_at ? { started_at } : null,
  });
  const entries = shortcuts(
    [project],
    [
      service('one', 'one', 5),
      service('missing', 'deleted', 8),
      service('two', 'one', 7),
      service('three', 'one', null),
    ],
    [plan],
  );
  assert.deepEqual(
    entries.map((item) => item.key),
    ['project:one', 'service:one', 'service:two', 'service:three', 'plan:one'],
  );
  assert.deepEqual(
    recentServices(entries).map((item) => item.key),
    ['service:two', 'service:one'],
  );
  assert.equal(entries[0].kind, 'project');
});

test('pin preferences store references and style only, preserve empty lists and discard malformed duplicates', () => {
  const pins = readPins([
    { key: 'plan:one', cover: 'blue', symbol: 'layers', name: 'Old', token: 'ignored' },
    null,
    { key: 'plan:one' },
    { key: 'pid:222' },
    { key: 'project:two', cover: 'invalid', symbol: 42 },
  ]);
  assert.deepEqual(pins, [
    { key: 'plan:one', cover: 'blue', symbol: 'layers' },
    { key: 'project:two', cover: 'auto', symbol: 'auto' },
  ]);
  assert.deepEqual(readPins([]), []);
  assert.equal(readPins({}), null);
  assert.deepEqual(movePin(pins, 1, 0), [pins[1], pins[0]]);
  assert.equal(movePin(pins, -1, 0), pins);
  assert.equal(movePin(pins, 0, 2), pins);
  assert.equal(pins[0].key, 'plan:one');
});

test('shortcut groups accept legacy pins without confusing an empty group with suggestions', () => {
  const legacy = [{ key: 'project:p', cover: 'teal', symbol: 'globe' }, { key: 'plan:b' }];
  assert.deepEqual(currentGroup(readPinGroups(legacy)), { name: '', pins: readPins(legacy) });
  assert.deepEqual(currentGroup(readPinGroups([])).pins, []);
  assert.equal(currentGroup(readPinGroups(null)).pins, null);
  assert.equal(currentGroup(readPinGroups({ groups: [null, {}, 42] })).pins, null);
});

test('a fresh workspace keeps listeners, failed snapshots and active filters visible', () => {
  const fresh = {
    projects: [],
    services: [],
    shortcuts: readPinGroups(null),
    hasSession: false,
    listeners: 0,
    filtered: false,
  };
  assert.equal(overviewMode(fresh), 'welcome');
  assert.equal(overviewMode({ ...fresh, listeners: 2 }), 'scan');
  assert.equal(overviewMode({ ...fresh, listeners: null }), 'scan');
  assert.equal(overviewMode({ ...fresh, filtered: true }), 'scan');
  assert.equal(overviewMode({ ...fresh, services: null }), 'shortcuts');
});

test('existing projects, groups, pinned items and saved sessions keep their workspace controls', () => {
  for (const previous of [
    { projects: [{ id: 'p' }] },
    { services: [{ definition: { id: 'api' } }] },
    { hasSession: true },
    { shortcuts: readPinGroups([{ key: 'project:p' }]) },
    { shortcuts: readPinGroups({ groups: [{ name: 'API', pins: [] }] }) },
  ]) {
    assert.equal(
      overviewMode({
        projects: [],
        services: [],
        shortcuts: readPinGroups(null),
        hasSession: false,
        listeners: 0,
        filtered: false,
        ...previous,
      }),
      'shortcuts',
    );
  }
});

test('group preferences only retain display names and sanitized pins, falling back to the home group', () => {
  const value = readPinGroups({
    active: 'gone',
    groups: [
      {
        name: ' QA ',
        pins: [{ key: 'service:a', args: ['ignored'] }, { key: 'service:a' }],
        path: 'ignored',
      },
      { name: 'qa', pins: [] },
      { name: '  ', pins: [] },
      { name: 'bad', pins: {} },
      { name: '', pins: [] },
      { name: '联调', pins: [] },
    ],
  });
  assert.deepEqual(value, {
    active: '',
    groups: [
      { name: '', pins: [] },
      { name: 'QA', pins: readPins([{ key: 'service:a' }]) },
      { name: '联调', pins: [] },
    ],
  });
});

test('switching groups changes launcher priority and reordering keeps other groups and the draft intact', () => {
  const entries = shortcuts(
    [
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B' },
    ],
    [],
    [],
  );
  const value = readPinGroups({
    active: 'QA',
    groups: [
      { name: '', pins: [{ key: 'project:b', cover: 'teal' }] },
      { name: 'QA', pins: [{ key: 'project:b', cover: 'blue' }, { key: 'project:a' }] },
    ],
  });
  const next = updateGroupPins(value, movePin(currentGroup(value).pins, 1, 0));
  const first = (pref) => launcherMatches(entries, currentGroup(pref).pins, '')[0].name;
  assert.equal(first(value), 'B');
  assert.equal(first(next), 'A');
  assert.equal(first({ ...next, active: '' }), 'B');
  assert.equal(next.groups[0].pins[0].cover, 'teal');
  assert.equal(currentGroup(next).pins[1].cover, 'blue');
  assert.deepEqual(readPinGroups(JSON.parse(JSON.stringify(next))), next);
});

test('background is off by default and legacy preferences inherit the theme', () => {
  assert.deepEqual(readAtmosphere(null), defaultAtmosphere);
  for (const scene of ['plain', 'other', undefined]) {
    const settings = readAtmosphere({ scene });
    assert.equal(settings.enabled, false);
    for (const theme of ['light', 'dark'])
      assert.equal(activeAtmosphere(settings, theme).scene, 'plain');
  }
  for (const scene of ['snow', 'rain', 'aurora']) {
    const sliders = { speed: 10, intensity: 75, opacity: 100 };
    const settings = readAtmosphere({ scene, ...sliders, lightning: true });
    assert.deepEqual(activeAtmosphere(settings, 'light'), {
      ...sliders,
      scene: 'snow',
      lightning: false,
    });
    assert.deepEqual(activeAtmosphere(settings, 'dark'), {
      ...sliders,
      scene: 'rain',
      lightning: true,
    });
  }
});

test('background settings preserve separate sliders and keep lightning exclusive to rain', () => {
  const snow = { speed: 10, intensity: 20, opacity: 30 };
  const rain = { speed: 40, intensity: 50, opacity: 60, lightning: true };
  const saved = readAtmosphere(JSON.parse(JSON.stringify({ enabled: true, snow, rain })));
  assert.deepEqual(activeAtmosphere(saved, 'light'), { ...snow, scene: 'snow', lightning: false });
  assert.deepEqual(activeAtmosphere(saved, 'dark'), { ...rain, scene: 'rain' });
  const off = readAtmosphere({ ...saved, enabled: false });
  assert.equal(activeAtmosphere(off, 'dark').lightning, false);
  assert.deepEqual(readAtmosphere({ ...off, enabled: true }), saved);
});

test('malformed levels and non-boolean flags safely revert to defaults', () => {
  for (const lightning of [null, 1, 'true', {}, false]) {
    const bad = { speed: NaN, intensity: 9999, opacity: 0, lightning };
    assert.deepEqual(readAtmosphere({ enabled: 'true', rain: bad, snow: bad }), defaultAtmosphere);
    assert.deepEqual(readAtmosphere({ scene: 'plain', ...bad }), defaultAtmosphere);
  }
});

test('launcher ranks exact names before pinned partial hits, then pinned and recent entries', () => {
  const entries = shortcuts(
    [{ id: 'p', name: 'Store', canonical_path: '/example/store' }],
    ['API Gateway', 'API', 'UI'].map((name, i) => ({
      definition: {
        id: String(i),
        name,
        project_id: 'p',
        working_directory: '/example/store/' + i,
        args: ['private-flag'],
      },
      current_run: { started_at: i + 1 },
    })),
    [{ id: 'p', name: 'Full stack', description: 'Local development' }],
  );
  const find = (q) =>
    launcherMatches(entries, [{ key: 'service:0' }, { key: 'plan:p' }], q).map((s) => s.key);
  assert.deepEqual(find(''), ['service:0', 'plan:p', 'service:2', 'service:1', 'project:p']);
  assert.deepEqual(find(' api '), ['service:1', 'service:0']);
  assert.deepEqual(find('store  UI'), ['service:2']);
  assert.deepEqual(find('development'), ['plan:p']);
  assert.deepEqual(find('private-flag'), []);
  assert.deepEqual(find('/store/1'), ['service:1']);
  assert.deepEqual(launcherMatches([], null, 'x'), []);
});

const graphSource = await readFile(new URL('../src/DependencyLayout.ts', import.meta.url), 'utf8');
const graphModule = ts.transpileModule(graphSource, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { dependencyLayout } = await import(
  `data:text/javascript;base64,${Buffer.from(graphModule.outputText).toString('base64')}`
);
const node = (id, ...dependencies) => ({ definition: { id, dependencies } });

test('graph shares prerequisites and scopes a plan to its transitive dependencies', () => {
  const services = [
    node('web', 'api', 'worker', 'db'),
    node('db'),
    node('api', 'db', 'db'),
    node('worker', 'db'),
    node('outside'),
    node('other', 'api'),
  ];
  const graph = dependencyLayout(services, ['web', 'api']);
  assert.deepEqual(graph.layers, [['db'], ['api', 'worker'], ['web']]);
  assert.deepEqual(graph.children.get('db'), ['web', 'api', 'worker']);
  assert.deepEqual(graph.isolated, []);
  assert.deepEqual(graph.unresolved, []);
  assert.deepEqual(dependencyLayout(services).isolated, ['outside']);
  assert.deepEqual(dependencyLayout(services, []).layers, []);
  assert.deepEqual(dependencyLayout(services, ['db']).isolated, ['db']);
});

test('graph reports missing and cyclic configurations without hiding healthy branches', () => {
  const graph = dependencyLayout([
    node('a', 'b'),
    node('b', 'a'),
    node('downstream', 'b'),
    node('self', 'self'),
    node('other', 'missing'),
    node('ok'),
  ]);
  assert.deepEqual(graph.missing, ['missing']);
  assert.deepEqual(graph.unresolved, ['a', 'b', 'downstream', 'self']);
  assert.deepEqual(graph.layers, [['missing'], ['other']]);
  assert.deepEqual(graph.isolated, ['ok']);
});

test('graph traces long dependency chains without recursive expansion', () => {
  const services = Array.from({ length: 10000 }, (_, i) =>
    i ? node(String(i), String(i - 1)) : node('0'),
  );
  const graph = dependencyLayout(services, ['9999']);
  assert.equal(graph.layers.length, 10000);
  assert.deepEqual(graph.layers[0], ['0']);
  assert.deepEqual(graph.layers.at(-1), ['9999']);
});
