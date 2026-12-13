import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// Run the pure presentation helpers on the same Node 22 used in CI, without
// adding a test runtime or executing native APIs.
const source = await readFile(new URL('../src/PortPresentation.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const {
  filterPortBindings,
  portRows,
  conflictingBindings,
  portRuntime,
  overviewProcesses,
  projectPortPid,
  listenerAddress,
} = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const all = {
  query: '',
  project: 'ALL',
  family: 'ALL',
  runtime: 'ALL',
  kind: 'ALL',
  source: 'ALL',
};
const binding = (changes = {}) => ({
  pid: 11,
  port: 3000,
  family: 'IPv4',
  address: '127.0.0.1',
  name: 'node',
  project_id: 'alpha',
  command: 'node api.js',
  cwd: '/projects/alpha',
  source: 'OBSERVED',
  service_id: null,
  process_kind: 'SERVICE',
  ...changes,
});
const bindings = [
  binding(),
  binding({ family: 'IPv6', address: '::1' }),
  binding({
    pid: 12,
    port: 3000,
    name: 'java',
    project_id: 'beta',
    source: 'DEVNOOK',
    service_id: 'java-api',
  }),
  binding({
    pid: 13,
    port: 5000,
    name: 'python3.12',
    process_kind: 'DEVELOPMENT_TOOL',
    project_id: null,
  }),
  binding({
    pid: 14,
    port: 8000,
    name: 'custom-api',
    process_kind: 'UNKNOWN',
    project_id: 'alpha',
  }),
];
const projects = [
  { id: 'alpha', name: '项目甲' },
  { id: 'beta', name: '项目乙' },
];

test('combined filters preserve the complete snapshot denominator and merge only PID + port', () => {
  const total = portRows(bindings).length;
  assert.equal(total, 4);
  const visible = filterPortBindings(bindings, projects, {
    ...all,
    query: '项目甲',
    project: 'alpha',
    family: 'IPv6',
    runtime: 'NODE',
    kind: 'SERVICE',
    source: 'OBSERVED',
  });
  assert.equal(portRows(visible).length, 1);
  assert.equal(visible[0].family, 'IPv6');
  assert.equal(portRows(bindings).length, total);
  assert.equal(
    portRows(filterPortBindings(bindings, projects, { ...all, query: 'missing' })).length,
    0,
  );
});

test('a colon pins an exact listener port without matching other numbers or command text', () => {
  const extra = binding({ pid: 3000, port: 30001, command: 'proxy :3000' });
  const ports = [...bindings, extra];
  assert.deepEqual(
    filterPortBindings(ports, projects, {
      ...all,
      query: ' :3000 ',
      project: 'alpha',
      kind: 'SERVICE',
    }),
    bindings.slice(0, 2),
  );
  assert.equal(filterPortBindings(ports, projects, { ...all, query: '3000' }).length, 4);
  assert.equal(filterPortBindings(ports, projects, { ...all, query: ':300' }).length, 0);
});

test('project port links only focus one unambiguous service PID within the project', () => {
  const other = binding({ pid: 21, process_kind: 'DEVELOPMENT_TOOL' });
  assert.equal(projectPortPid([...bindings, other], 'alpha', 3000), 11);
  assert.equal(projectPortPid(bindings, 'alpha', 8000), null);
  assert.equal(projectPortPid([...bindings, binding({ pid: 21 })], 'alpha', 3000), null);
  assert.equal(projectPortPid([], 'alpha', 3000), null);
});

test('dual-stack rows reflect visible families and IPv6 listener addresses have brackets', () => {
  assert.equal(portRows(bindings)[0].dualStack, true);
  assert.equal(portRows([binding(), binding({ address: '0.0.0.0' })])[0].dualStack, false);
  assert.equal(listenerAddress(bindings[0]), '127.0.0.1:3000');
  assert.equal(listenerAddress(bindings[1]), '[::1]:3000');
  assert.equal(listenerAddress(binding({ family: 'IPv6', address: '[::1]' })), '[::1]:3000');
});

test('unknown purpose and externally launched project processes remain distinct from managed services', () => {
  assert.deepEqual(
    filterPortBindings(bindings, projects, { ...all, query: '未关联项目' }).map((p) => p.pid),
    [13],
  );
  assert.deepEqual(
    filterPortBindings(bindings, projects, { ...all, query: 'Unassigned project' }).map(
      (p) => p.pid,
    ),
    [13],
  );
  assert.deepEqual(
    filterPortBindings(bindings, projects, { ...all, source: 'DEVNOOK' }).map((p) => p.pid),
    [12],
  );
  assert.deepEqual(
    filterPortBindings(bindings, projects, { ...all, kind: 'UNKNOWN' }).map((p) => p.pid),
    [14],
  );
  assert.deepEqual(
    filterPortBindings(bindings, projects, { ...all, project: 'EXTERNAL' }).map((p) => p.pid),
    [13],
  );
  assert.equal(filterPortBindings(bindings, projects, { ...all, runtime: 'OTHER' })[0].pid, 14);
});

test('runtime grouping uses the reported executable name without guessing a native app language', () => {
  for (const [name, runtime] of [
    ['node', 'NODE'],
    ['Python3.14', 'PYTHON'],
    ['java', 'JAVA'],
    ['dotnet', 'DOTNET'],
    ['php-fpm', 'PHP'],
    ['ruby3.4', 'RUBY'],
    ['bun', 'BUN'],
    ['deno', 'DENO'],
    ['node-helper', 'OTHER'],
    ['my-go-service', 'OTHER'],
  ]) {
    assert.equal(portRuntime(name), runtime);
  }
});

test('conflicts include other managed and external PIDs, and never claim external ownership from a matching service ID', () => {
  const before = structuredClone(bindings);
  const conflicts = conflictingBindings(bindings, [3000], 'java-api');
  assert.deepEqual(
    portRows(conflicts).map((p) => p.pid),
    [11],
  );
  const external = binding({ service_id: 'java-api' });
  assert.equal(conflictingBindings([external], [3000], 'java-api').length, 1);
  assert.equal(conflictingBindings(bindings, [3000], 'other-api').length, 3);
  assert.deepEqual(bindings, before);
});

test('overview groups actual service listeners by PID, including unassigned processes', () => {
  const project = { id: 'alpha', name: 'Shop' };
  const service = { id: 'api', project_id: 'alpha', name: 'Shop API', expected_ports: [9000] };
  const rows = overviewProcesses(
    [
      binding({ pid: 14, project_id: null }),
      binding({ source: 'DEVNOOK', service_id: 'api', port: 5500 }),
      binding({ source: 'DEVNOOK', service_id: 'api', port: 3000 }),
      binding({ source: 'DEVNOOK', service_id: 'api', port: 3000, family: 'IPv6' }),
      binding({ pid: 12, process_kind: 'DEVELOPMENT_TOOL' }),
      binding({ pid: 13, process_kind: 'UNKNOWN' }),
    ],
    [project],
    [service],
  );
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0].ports, [3000, 5500]);
  assert.equal(rows[0].name, 'Shop API');
  assert.equal(rows[0].managed, true);
  assert.equal(rows[1].project, undefined);
  assert.equal(rows[1].managed, false);
});

test('overview never claims external PIDs or picks a name from another project', () => {
  const service = { id: 'api', project_id: 'beta', name: 'Other API' };
  const rows = overviewProcesses(
    [
      binding({ service_id: 'api', project_id: 'beta' }),
      binding({ pid: 12, source: 'DEVNOOK', service_id: 'api' }),
    ],
    [],
    [service],
  );
  assert.deepEqual(
    rows.map((row) => [row.managed, row.name]),
    [
      [false, 'node'],
      [true, 'node'],
    ],
  );
  assert.deepEqual(overviewProcesses([], [], []), []);
});
