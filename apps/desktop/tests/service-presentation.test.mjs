import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const compile = (source) =>
  ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
const dataUrl = (source) => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const load = async (file) => readFile(new URL(`../src/${file}`, import.meta.url), 'utf8');
const catalogUrl = dataUrl(compile(await load('locales/en.ts')));
const i18nUrl = dataUrl(
  compile(await load('i18n.ts')).replace(
    /from ['"]\.\/locales\/en['"]/,
    `from ${JSON.stringify(catalogUrl)}`,
  ),
);
const { initializeLanguage } = await import(i18nUrl);
const {
  serviceChoiceLabels,
  workspaceProgress,
  matchesRestartTarget,
  managedServiceIdentity,
  externalServiceIdentity,
  relativeServiceDirectory,
  externalServiceChoices,
  externalPortConflict,
  serviceCommandSummary,
  redactDiagnosticLogLine,
  selectDiagnosticLogLines,
  projectServiceDiscoveryPrompt,
  serviceFailureRepairPrompt,
  serviceIsActive,
  serviceStateLabel,
  runFeedback,
  reconcileRunNotice,
  workspaceStopLabel,
  formatMemoryBytes,
  formatCpuTime,
  formatLogTimestamp,
  logColumns,
  classifyLogStream,
  filterLogLines,
  highlightTextParts,
  isSensitiveEnvKey,
  splitSensitiveEnvLines,
  groupServicesByProject,
  duplicateServiceDefinition,
  groupServiceDrafts,
  pendingServiceDrafts,
  projectServiceItems,
  projectServicePorts,
} = await import(
  dataUrl(
    compile(await load('ServicePresentation.ts')).replace(
      /from ['"]\.\/i18n['"]/,
      `from ${JSON.stringify(i18nUrl)}`,
    ),
  )
);
globalThis.localStorage = { getItem: () => null };
initializeLanguage('zh-CN');

test('runtime feedback distinguishes waiting for readiness, losing it and recovering', () => {
  const definition = {
    id: 'api',
    project_id: 'store',
    revision: 'v1',
    readiness: { kind: 'PORT' },
  };
  const current = {
    service_id: 'api',
    project_id: 'store',
    revision: 'v1',
    state: 'RUNNING',
    started_at: 10,
  };
  const message = (overrides) =>
    runFeedback({ definition, current_run: { ...current, ...overrides } });
  assert.deepEqual(message({}), { label: '等待端口检查通过', at: 10, event: '启动时间' });
  assert.equal(message({ ready_at: 12 }).label, '此前已就绪，当前未通过检查');
  assert.deepEqual(message({ state: 'READY', ready_at: 12 }), {
    label: '端口检查通过',
    at: 12,
    event: '首次就绪',
  });
  assert.equal(message({ state: 'READY', revision: 'older' }).label, '就绪检查通过');
  assert.equal(message({ service_id: 'other' }), null);
  assert.equal(message({ project_id: 'other' }), null);
  assert.equal(runFeedback({ definition, current_run: null }), null);
});

test('only the matching event supplies the timestamp and exit code zero is retained', () => {
  const definition = { id: 'web', project_id: 'site' };
  const message = (state, fields = {}) =>
    runFeedback({
      definition,
      current_run: {
        service_id: 'web',
        project_id: 'site',
        state,
        started_at: 2,
        ready_at: 4,
        ...fields,
      },
    });
  assert.equal(message('STARTING').at, 2);
  assert.equal(message('STOPPING', { stop_requested_at_ms: 12345 }).at, 12);
  assert.equal(message('STOPPING').at, null);
  assert.equal(message('STOPPED', { stopped_at: 15, exit_code: 0 }).label, '退出码 0');
  assert.equal(message('CRASHED', { exit_code: 1 }).label, '退出码 1');
  assert.equal(message('BLOCKED', { stopped_at: 3 }).at, 3);
  assert.equal(message('UNKNOWN').at, null);
  assert.equal(serviceStateLabel('RUNNING', true), '未就绪');
  assert.equal(serviceStateLabel('RUNNING'), '运行中 · 未就绪');
  assert.notEqual(serviceStateLabel(undefined), serviceStateLabel('STOPPED'));
});

test('managed activity reflects only the matching run and clears when superseded or removed', () => {
  const notice = {
    runId: 'r1',
    serviceId: 'api',
    projectId: 'store',
    name: 'API',
    state: 'STARTING',
  };
  const view = {
    definition: { id: 'api', project_id: 'store', name: 'API' },
    current_run: { id: 'r1', service_id: 'api', project_id: 'store', state: 'READY' },
  };
  assert.equal(reconcileRunNotice(null, [view]), null);
  assert.equal(reconcileRunNotice(notice, []), null);
  assert.equal(reconcileRunNotice(notice, [{ ...view, current_run: null }]), null);
  for (const change of [{ id: 'r2' }, { service_id: 'other' }, { project_id: 'other' }]) {
    const replaced = { ...view, current_run: { ...view.current_run, ...change } };
    assert.equal(reconcileRunNotice(notice, [replaced]), null);
  }
  for (const state of [
    'RUNNING',
    'READY',
    'UNKNOWN',
    'STOPPING',
    'STOPPED',
    'BLOCKED',
    'CRASHED',
  ]) {
    const current = { ...view, current_run: { ...view.current_run, state } };
    assert.deepEqual(reconcileRunNotice(notice, [current]), { ...notice, state });
  }
});

test('a failed read cannot indicate readiness and a new snapshot can recover the notice', () => {
  const notice = { runId: 'r1', serviceId: 'api', projectId: 'store', name: 'API', state: 'READY' };
  const unavailable = reconcileRunNotice(notice, null);
  assert.deepEqual(unavailable, { ...notice, state: null });
  const view = {
    definition: { id: 'api', project_id: 'store', name: 'Store API' },
    current_run: { id: 'r1', service_id: 'api', project_id: 'store', state: 'CRASHED' },
  };
  const recovered = reconcileRunNotice(unavailable, [view]);
  assert.deepEqual(recovered, { ...notice, name: 'Store API', state: 'CRASHED' });
  assert.equal(reconcileRunNotice(recovered, [view]), recovered);
});

test('failed workspace rollback offers a stop retry after cancellation but not during rollback', () => {
  assert.equal(
    workspaceStopLabel({ state: 'ROLLBACK_FAILED', cancel_requested: true }),
    '重新核对并重试停止…',
  );
  assert.equal(workspaceStopLabel({ state: 'STARTING', cancel_requested: false }), '取消并回滚');
  assert.equal(workspaceStopLabel({ state: 'READY', cancel_requested: false }), '停止本次运行');
  for (const state of ['STARTING', 'STOPPING', 'ROLLING_BACK', 'STOPPED']) {
    assert.equal(workspaceStopLabel({ state, cancel_requested: true }), null);
  }
});

const project = { name: '开发工作台', canonical_path: '/Projects/workbench' };
const definition = { name: 'backend', working_directory: '/Projects/workbench/apps/api' };
const binding = (changes = {}) => ({
  pid: 41,
  name: 'node',
  project_id: 'workbench',
  cwd: project.canonical_path,
  port: 4310,
  address: '127.0.0.1',
  family: 'IPv4',
  source: 'OBSERVED',
  service_id: null,
  process_kind: 'SERVICE',
  command: 'node server.js',
  first_seen: 0,
  ...changes,
});

test('a saved Vite service hides only its own draft, not the FastAPI draft at the project root', () => {
  const backend = {
    definition: {
      name: 'FastAPI',
      project_id: 'workbench',
      working_directory: project.canonical_path,
    },
    command: 'python3 -m server',
    independent_entrypoint: true,
  };
  const frontend = {
    definition: {
      name: 'web',
      project_id: 'workbench',
      working_directory: project.canonical_path + '/web',
    },
    command: 'npm run dev',
  };
  const drafts = [frontend, backend];
  const saved = [
    { definition: frontend.definition },
    { definition: { ...backend.definition, project_id: 'other' } },
  ];
  assert.deepEqual(pendingServiceDrafts(drafts, saved, ''), [backend]);
  assert.deepEqual(groupServiceDrafts([backend], drafts, project.canonical_path), {
    primaryDrafts: [backend],
    otherDrafts: [],
  });
  assert.deepEqual(pendingServiceDrafts(drafts, saved, 'PYTHON3'), [backend]);
  assert.deepEqual(pendingServiceDrafts(drafts, saved, 'vite'), []);
  assert.deepEqual(
    pendingServiceDrafts(drafts, [...saved, { definition: backend.definition }], ''),
    [],
  );
});

test('a saved pnpm workspace command hides only the covered component suggestion', () => {
  const root = project.canonical_path;
  const definition = {
    project_id: 'workbench',
    working_directory: root,
    executable: '/opt/homebrew/bin/pnpm',
    args: ['--filter', '@app/web', 'dev'],
  };
  const workspace = { working_directory: root, package_name: '@app/web', script: 'dev' };
  const draft = (name, workspace_launch, directory = root + '/' + name) => ({
    definition: { name, project_id: definition.project_id, working_directory: directory },
    command: 'pnpm run ' + (workspace_launch?.script || 'dev'),
    workspace_launch,
  });
  const web = draft('apps/web', workspace);
  const api = draft('apps/api', { ...workspace, package_name: '@app/api' });
  const rootDraft = draft('project', undefined, root);
  const drafts = [web, api, rootDraft];
  assert.deepEqual(pendingServiceDrafts(drafts, [], ''), drafts);
  for (const args of [
    definition.args,
    ['--filter=@app/web', 'run', 'dev'],
    ['-F', '@app/web', 'dev'],
  ]) {
    for (const current_run of [null, { state: 'READY' }, { state: 'STOPPED' }]) {
      assert.deepEqual(
        pendingServiceDrafts(drafts, [{ definition: { ...definition, args }, current_run }], ''),
        [api, rootDraft],
      );
    }
  }
  for (const args of [
    ['--filter', '@app/web', 'start'],
    ['--filter', '@app/*', 'dev'],
    ['--filter', '@app/web', '--filter', '@app/api', 'dev'],
  ]) {
    assert.deepEqual(
      pendingServiceDrafts(drafts, [{ definition: { ...definition, args } }], ''),
      drafts,
    );
  }
  assert.deepEqual(pendingServiceDrafts([draft('apps/web')], [{ definition }], '').length, 1);
  assert.deepEqual(
    pendingServiceDrafts([web], [{ definition: { ...definition, project_id: 'other' } }], ''),
    [web],
  );
});

test('an unverified root launch stays separate from child suggestions, including on older Core versions', () => {
  const root = project.canonical_path;
  const child = { definition: { working_directory: `${root}/web` }, command: 'npm run dev' };
  for (const command of ['', 'npm run dev:all']) {
    const rootDraft = { definition: { working_directory: root }, command };
    const drafts = [child, rootDraft];
    assert.deepEqual(groupServiceDrafts(drafts, drafts, root), {
      primaryDrafts: [child],
      otherDrafts: [rootDraft],
    });
    assert.deepEqual(groupServiceDrafts([rootDraft], drafts, root), {
      primaryDrafts: [],
      otherDrafts: [rootDraft],
    });
    assert.deepEqual(groupServiceDrafts([rootDraft], [rootDraft], root), {
      primaryDrafts: [rootDraft],
      otherDrafts: [],
    });
  }
});

test('global managed records lead with the project; project records lead with the saved service name', () => {
  assert.deepEqual(managedServiceIdentity(definition, project, false), {
    title: '开发工作台',
    qualifier: 'backend · ./apps/api',
  });
  assert.deepEqual(managedServiceIdentity(definition, project, true), {
    title: 'backend',
    qualifier: 'backend · ./apps/api',
  });
  const worker = { ...definition, working_directory: '/Projects/workbench/apps/worker' };
  assert.notEqual(
    managedServiceIdentity(definition, project, false).qualifier,
    managedServiceIdentity(worker, project, false).qualifier,
  );
  assert.equal(
    managedServiceIdentity(
      { ...definition, working_directory: project.canonical_path },
      project,
      false,
    ).qualifier,
    'backend',
  );
});

test('external records use component paths and actual ports without inventing a runtime role', () => {
  const bindings = [binding({ cwd: '/Projects/workbench/site' })];
  const before = structuredClone(bindings);
  assert.deepEqual(externalServiceIdentity(bindings, project, false, true), {
    title: '开发工作台',
    qualifier: './site · :4310',
  });
  assert.equal(externalServiceIdentity(bindings, project, true, true).title, './site · :4310');
  assert.deepEqual(bindings, before);
});

test('root services with no saved name remain distinguishable by listening port and dual stack stays one identity', () => {
  const first = [binding(), binding({ family: 'IPv6', address: '::1' }), binding({ port: 4311 })];
  assert.equal(
    externalServiceIdentity(first, project, true, true).title,
    '外部服务 · :4310 · :4311',
  );
  assert.notEqual(
    externalServiceIdentity(first, project, true, true).title,
    externalServiceIdentity([binding({ pid: 42, port: 4320 })], project, true, true).title,
  );
});

test('unavailable snapshots never present stale ports as current in a record name', () => {
  assert.equal(
    externalServiceIdentity([binding()], project, true, false).title,
    '外部服务 · 端口状态未知',
  );
});

test('missing projects and paths outside the associated root do not become guessed project or component names', () => {
  assert.equal(
    relativeServiceDirectory('/Projects/workbench-copy/site', project),
    '/Projects/workbench-copy/site',
  );
  for (const cwd of [null, '/Projects/workbench-copy/site', '/Other/site']) {
    assert.equal(
      externalServiceIdentity([binding({ cwd })], project, true, true).title,
      '外部服务 · :4310',
    );
  }
  assert.equal(externalServiceIdentity([binding()], undefined, false, true).title, '未关联项目');
  assert.equal(managedServiceIdentity(definition, undefined, false).title, '已移除的项目');
});

test('fallback labels switch language while project names, saved names and directory values stay literal', () => {
  initializeLanguage('en-US');
  assert.equal(
    externalServiceIdentity([binding()], project, true, true).title,
    'External service · :4310',
  );
  assert.equal(managedServiceIdentity(definition, project, false).title, '开发工作台');
  assert.equal(managedServiceIdentity(definition, project, true).title, 'backend');
  assert.equal(
    externalServiceIdentity([binding({ cwd: '/Projects/workbench/中文目录' })], project, true, true)
      .title,
    './中文目录 · :4310',
  );
  initializeLanguage('zh-CN');
});

test('handoff display choices use current observed service facts, with one choice per PID', () => {
  const ports = [
    binding({ project_id: 'a', pid: 42 }),
    binding({ project_id: 'a', pid: 42, family: 'IPv6', address: '::1' }),
    binding({ project_id: 'a', pid: 43 }),
    binding({ project_id: 'other', pid: 44 }),
    binding({ project_id: 'a', source: 'DEVNOOK', pid: 45 }),
    binding({ project_id: 'a', process_kind: 'DEVELOPMENT_TOOL', pid: 46 }),
    binding({ project_id: 'a', process_kind: 'UNKNOWN', pid: 47 }),
    binding({ project_id: null, pid: 48 }),
  ];
  assert.deepEqual(
    externalServiceChoices(ports, 'a', true).map((g) => g.map((b) => b.pid)),
    [[42, 42], [43]],
  );
  assert.deepEqual(externalServiceChoices(ports, 'a', false), []);
  assert.deepEqual(externalServiceChoices(ports, 'missing', true), []);
  assert.equal(
    externalPortConflict({ expected_ports: [4310] }, externalServiceChoices(ports, 'a', true)),
    true,
  );
  assert.equal(
    externalPortConflict({ expected_ports: [9000] }, externalServiceChoices(ports, 'a', true)),
    false,
  );
  assert.equal(
    externalPortConflict({ expected_ports: [] }, externalServiceChoices(ports, 'a', true)),
    false,
  );
});

test('active managed runs never become selectable takeover targets, including unknown identity', () => {
  for (const state of ['STARTING', 'RUNNING', 'READY', 'STOPPING', 'UNKNOWN'])
    assert.equal(serviceIsActive(state), true);
  for (const state of [undefined, 'STOPPED', 'BLOCKED', 'CRASHED'])
    assert.equal(serviceIsActive(state), false);
});

test('memory and CPU time formatting handles various byte and time ranges gracefully', () => {
  assert.equal(formatMemoryBytes(undefined), '');
  assert.equal(formatMemoryBytes(null), '');
  assert.equal(formatMemoryBytes(0), '');
  assert.equal(formatMemoryBytes(512 * 1024), '512.0 KB');
  assert.equal(formatMemoryBytes(128 * 1024 * 1024), '128.0 MB');
  assert.equal(formatMemoryBytes(2.5 * 1024 * 1024 * 1024), '2.50 GB');

  assert.equal(formatCpuTime(undefined), '');
  assert.equal(formatCpuTime(null), '');
  assert.equal(formatCpuTime(0), '');
  assert.equal(formatCpuTime(1500), '1.5s');
  assert.equal(formatCpuTime(65000), '1m 5s');
  assert.equal(formatCpuTime(125000), '2m 5s');
});

test('formatLogTimestamp formats unix seconds to readable local HH:mm:ss without touching non-timestamp lines', () => {
  const line = '[1795187637] [system] 服务运行开始';
  const formatted = formatLogTimestamp(line);
  assert.match(formatted, /^\[\d{2}:\d{2}:\d{2}\] \[system\] 服务运行开始$/);

  const plainLine = 'Some raw line without timestamp';
  assert.equal(formatLogTimestamp(plainLine), plainLine);
});

test('runner log columns preserve spaces, empty output and literal tags inside messages', () => {
  for (const line of [
    '[1795187637] [stdout]   spaced  text [stderr]  ',
    '[1795187637000] [stderr] Error: 服务[1]\tfailed',
    '[09:03:08] [system] ',
  ]) {
    const formatted = formatLogTimestamp(line);
    const parts = logColumns(formatted);
    assert.ok(parts);
    assert.equal(parts.time + parts.source + parts.message, formatted);
  }
  assert.equal(logColumns('plain message'), null);
  assert.equal(logColumns('[09:03:08] [debug] unchanged'), null);
  assert.equal(logColumns(' [09:03:08] [stdout] unchanged'), null);
});

test('stdout filtering excludes unmarked messages and preserves the order of matching lines', () => {
  const lines = [
    '[1795187637] [stdout] literal [stderr] in the message',
    'plain output',
    '[1795187638] [system] ready',
    '[1795187639] [stderr] retry',
    '[09:03:09] [stdout] resumed',
  ];
  assert.deepEqual(filterLogLines(lines, 'STDOUT'), [lines[0], lines[4]]);
  assert.deepEqual(filterLogLines(lines, 'ALL'), lines);
  assert.deepEqual(filterLogLines([], 'STDOUT'), []);
});

test('log stream classification, filtering, and keyword highlighting work safely without regex injection', () => {
  const lines = [
    '[1795187637] [system] 服务运行开始',
    '[1795187638] [stdout] listening on http://127.0.0.1:3000 [stderr] literal text',
    '[1795187639] [stderr] Error: EADDRINUSE (port 3000)',
  ];
  assert.equal(classifyLogStream(lines[0]), 'system');
  assert.equal(classifyLogStream(lines[1]), 'stdout');
  assert.equal(classifyLogStream(lines[2]), 'stderr');
  assert.deepEqual(filterLogLines(lines, 'ALL'), lines);
  assert.deepEqual(filterLogLines(lines, 'STDERR'), [lines[2]]);
  assert.deepEqual(filterLogLines(lines, 'SYSTEM'), [lines[0]]);
  assert.deepEqual(highlightTextParts('Error: EADDRINUSE (port 3000)', '(port 3000)'), [
    { text: 'Error: EADDRINUSE ', match: false },
    { text: '(port 3000)', match: true },
  ]);
  assert.deepEqual(highlightTextParts('Hello World hello', 'HELLO'), [
    { text: 'Hello', match: true },
    { text: ' World ', match: false },
    { text: 'hello', match: true },
  ]);
});

test('splitSensitiveEnvLines separates sensitive keys and credential URLs while keeping plain and malformed lines', () => {
  assert.equal(isSensitiveEnvKey('OPENAI_API_KEY'), true);
  assert.equal(isSensitiveEnvKey('DB_PASSWORD'), true);
  assert.equal(isSensitiveEnvKey('SIGNING_KEY'), true);
  assert.equal(isSensitiveEnvKey('NODE_ENV'), false);
  const split = splitSensitiveEnvLines(
    [
      'NODE_ENV=development',
      'API_TOKEN=secret-123',
      'DATABASE_URL=postgres://user:pass@localhost:5432/app',
      'PORT=8080',
      'MALFORMED_LINE',
    ].join('\n'),
  );
  assert.deepEqual(split.plainLines, ['NODE_ENV=development', 'PORT=8080', 'MALFORMED_LINE']);
  assert.deepEqual(split.sensitiveEntries, [
    { key: 'API_TOKEN', value: 'secret-123' },
    { key: 'DATABASE_URL', value: 'postgres://user:pass@localhost:5432/app' },
  ]);
});

test('duplicateServiceDefinition clears identity and revision while cloning fields and keeping secret key names only', () => {
  const original = {
    id: 'svc-1',
    project_id: 'proj-1',
    name: 'backend',
    runtime_type: 'NODE',
    executable: 'pnpm',
    args: ['dev'],
    shell_mode: false,
    working_directory: '/Projects/workbench/api',
    environment: { NODE_ENV: 'development' },
    secret_keys: ['API_TOKEN'],
    expected_ports: [8080],
    dependencies: ['db-1'],
    readiness: {
      kind: 'PORT',
      port: 8080,
      url: '',
      phrase: '',
      timeout_seconds: 30,
      interval_ms: 500,
      grace_ms: 500,
    },
    stop_grace_seconds: 5,
    log_limit_kb: 1024,
    revision: 'rev-1',
    created_at: 100,
    updated_at: 200,
  };
  const copy = duplicateServiceDefinition(original, ' 副本');
  assert.equal(copy.id, '');
  assert.equal(copy.revision, '');
  assert.equal(copy.name, 'backend 副本');
  assert.equal(copy.created_at, 0);
  assert.equal(copy.updated_at, 0);
  assert.deepEqual(copy.secret_keys, ['API_TOKEN']);
  copy.args.push('--port');
  copy.environment.PORT = '9000';
  copy.expected_ports.push(9000);
  assert.deepEqual(original.args, ['dev']);
  assert.deepEqual(original.environment, { NODE_ENV: 'development' });
  assert.deepEqual(original.expected_ports, [8080]);
  const longCopy = duplicateServiceDefinition({ ...original, name: 'x'.repeat(160) }, ' Copy');
  assert.equal(longCopy.name.length, 160);
  const chineseCopy = duplicateServiceDefinition(
    { ...original, name: '服'.repeat(53) + 'A' },
    ' 副本',
  );
  assert.equal(chineseCopy.name, '服'.repeat(51) + ' 副本');
  assert.equal(Buffer.byteLength(chineseCopy.name), 160);
  const emojiCopy = duplicateServiceDefinition({ ...original, name: '😊'.repeat(40) }, ' 副本');
  assert.equal(emojiCopy.name, '😊'.repeat(38) + ' 副本');
});

test('groupServicesByProject preserves first-seen project order and groups sibling services together', () => {
  const items = [
    { definition: { id: 's1', project_id: 'p1', name: 'frontend' }, current_run: null },
    { definition: { id: 's2', project_id: 'p2', name: 'api' }, current_run: null },
    { definition: { id: 's3', project_id: 'p1', name: 'backend' }, current_run: null },
    { definition: { id: 's4', project_id: 'missing', name: 'orphan' }, current_run: null },
  ];
  const groups = groupServicesByProject(items, [
    { id: 'p1', name: 'Meridian Shop', is_favorite: true },
    { id: 'p2', name: 'Notes API', is_favorite: false },
  ]);
  assert.deepEqual(
    groups.map((g) => ({
      id: g.projectId,
      name: g.projectName,
      favorite: g.favorite,
      names: g.services.map((s) => s.definition.name),
    })),
    [
      { id: 'p1', name: 'Meridian Shop', favorite: true, names: ['frontend', 'backend'] },
      { id: 'p2', name: 'Notes API', favorite: false, names: ['api'] },
      { id: 'missing', name: '已移除的项目', favorite: false, names: ['orphan'] },
    ],
  );
});

test('failure diagnostic prompt prioritizes stderr, redacts secrets, and guides in-place devnook-register update', () => {
  initializeLanguage('zh-CN');
  const def = {
    id: 'svc-frontend',
    name: 'frontend',
    working_directory: '/Projects/source-desk/frontend',
    executable: 'npm',
    args: ['run', 'dev'],
    shell_mode: false,
    expected_ports: [3000],
  };
  assert.equal(serviceCommandSummary(def), 'npm "run" "dev"');
  assert.equal(
    serviceCommandSummary({ executable: 'pnpm dev', args: [], shell_mode: true }),
    '/bin/zsh -lc pnpm dev',
  );

  assert.equal(
    redactDiagnosticLogLine('Authorization: Bearer super-secret-token-123'),
    'Authorization: Bearer [REDACTED]',
  );
  assert.equal(
    redactDiagnosticLogLine(
      'DATABASE_URL=postgres://admin:p4ss@localhost:5432/db OPENAI_API_KEY=sk-123 PORT=3000',
    ),
    'DATABASE_URL=postgres://admin:[REDACTED]@localhost:5432/db OPENAI_API_KEY=[REDACTED] PORT=3000',
  );

  const logs = [
    '[1795187637] [stdout] GET /ops/login 200 in 84ms',
    '[1795187638] [stderr] Error: missing script: dev API_TOKEN=topsecret',
    '[1795187639] [stderr] npm ERR! Exit status 1',
  ];
  const picked = selectDiagnosticLogLines(logs, 10);
  assert.equal(picked.prioritizedStderr, true);
  assert.equal(picked.lines.length, 2);
  assert.ok(picked.lines[0].includes('API_TOKEN=[REDACTED]'));
  assert.ok(!picked.lines[0].includes('topsecret'));

  const fallback = selectDiagnosticLogLines(
    ['[1795187637] [stdout] line 1', '[1795187638] [stdout] line 2'],
    1,
  );
  assert.equal(fallback.prioritizedStderr, false);
  assert.equal(fallback.lines.length, 1);
  assert.ok(fallback.lines[0].includes('line 2'));

  const promptZh = serviceFailureRepairPrompt({
    definition: def,
    project: { name: 'source-desk', canonical_path: '/Projects/source-desk' },
    run: { error: '进程在就绪检查通过前退出', exit_code: 1 },
    logLines: logs,
  });
  assert.ok(promptZh.includes('devnook-register'));
  assert.ok(promptZh.includes('service_id: "svc-frontend"'));
  assert.ok(promptZh.includes('working_directory: /Projects/source-desk/frontend'));
  assert.ok(promptZh.includes('command: npm "run" "dev"'));
  assert.ok(promptZh.includes('exit_code: 1'));
  assert.ok(promptZh.includes('最近错误日志片段（已优先提取 stderr）：'));
  assert.ok(promptZh.includes('--dry-run'));
  assert.ok(promptZh.includes('--inspect'));
  assert.ok(promptZh.includes('--apply --plan-id'));
  assert.ok(promptZh.includes('不要读取 .env'));
  assert.ok(!promptZh.includes('topsecret'));

  initializeLanguage('en-US');
  const promptEn = serviceFailureRepairPrompt({
    definition: def,
    project: { name: 'source-desk', canonical_path: '/Projects/source-desk' },
    run: { error: '进程在就绪检查通过前退出', exit_code: 1 },
    logLines: [],
  });
  assert.ok(promptEn.includes('Use devnook-register to diagnose and fix'));
  assert.ok(promptEn.includes('The process exited before it was ready.'));
  assert.ok(!promptEn.includes('```text'));
  initializeLanguage('zh-CN');
});

test('projectServiceDiscoveryPrompt includes existing services to avoid duplicates and supports empty and en-US states', () => {
  initializeLanguage('zh-CN');
  const targetProject = {
    id: 'proj-guide',
    name: 'shiyan-parents-guide',
    canonical_path: '/Users/dev/shiyan-parents-guide',
  };
  const existing = [
    {
      id: 'svc-fe',
      name: 'frontend',
      working_directory: '/Users/dev/shiyan-parents-guide/frontend',
      executable: 'npm',
      args: ['run', 'dev'],
      shell_mode: false,
      expected_ports: [3062],
    },
  ];
  const promptZh = projectServiceDiscoveryPrompt({ project: targetProject, services: existing });
  assert.ok(promptZh.includes('project: shiyan-parents-guide (/Users/dev/shiyan-parents-guide)'));
  assert.ok(promptZh.includes('project_id: "proj-guide"'));
  assert.ok(promptZh.includes('DevNook 中已登记的服务（请保留，不要重复创建）：'));
  assert.ok(
    promptZh.includes(
      '- frontend (service_id: "svc-fe", cwd: ./frontend, command: npm "run" "dev", ports: 3062)',
    ),
  );
  assert.ok(promptZh.includes('--dry-run'));
  assert.ok(promptZh.includes('--inspect'));
  assert.ok(promptZh.includes('--apply --plan-id'));
  assert.ok(promptZh.includes('不要读取 .env'));

  const emptyZh = projectServiceDiscoveryPrompt({ project: targetProject, services: [] });
  assert.ok(emptyZh.includes('DevNook 中当前尚未登记任何服务。'));
  assert.ok(!emptyZh.includes('DevNook 中已登记的服务'));

  initializeLanguage('en-US');
  const promptEn = projectServiceDiscoveryPrompt({ project: targetProject, services: existing });
  assert.ok(promptEn.includes('Use devnook-register to complete the local service configurations'));
  assert.ok(promptEn.includes('Services already registered in DevNook'));
  assert.ok(promptEn.includes('--dry-run'));
  assert.ok(promptEn.includes('--inspect'));
  assert.ok(promptEn.includes('--apply --plan-id'));
  initializeLanguage('zh-CN');
});

test('service pickers identify projects, duplicate names and configurations sharing a directory', () => {
  const projects = [
    { id: 'a', name: 'Alpha', canonical_path: '/a' },
    { id: 'b', name: 'Beta', canonical_path: '/b' },
  ];
  const services = [
    ['a1', 'a', '/a/one'],
    ['a2', 'a', '/a/two'],
    ['a3', 'a', '/a/two'],
    ['b1', 'b', '/b'],
  ].map(([id, project_id, working_directory]) => ({
    definition: { id, project_id, name: 'api', working_directory },
  }));
  const labels = serviceChoiceLabels(services, projects);
  assert.equal(labels.get('b1'), 'Beta / api');
  assert.equal(labels.get('a1'), 'Alpha / api · ./one');
  assert.notEqual(labels.get('a2'), labels.get('a3'));
  projects[1].name = 'Alpha';
  assert.match(serviceChoiceLabels(services, projects).get('b1'), / · \/b$/);
});

test('progress counts only matching plan instances and the exact reused run', () => {
  const step = (id, workspace = 'plan', state = 'READY') => ({
    definition: { id, project_id: 'project', name: id },
    current_run: {
      id: 'r-' + id,
      service_id: id,
      project_id: 'project',
      workspace_run_id: workspace,
      state,
    },
  });
  const db = step('db', 'existing');
  const api = step('api');
  const worker = step('worker', 'plan', 'STARTING');
  const plan = { id: 'plan', plan: [db, api, worker], reused_service_ids: ['db'] };
  assert.deepEqual(workspaceProgress(plan, [db, worker, api]), {
    total: 3,
    ready: 2,
    states: ['READY', 'READY', 'STARTING'],
    waiting: 'worker',
  });
  const replacement = { ...db, current_run: { ...db.current_run, id: 'later' } };
  const mismatch = step('api');
  mismatch.current_run.project_id = 'different-project';
  assert.deepEqual(
    workspaceProgress(plan, [replacement, mismatch, step('worker', 'another-plan')]),
    {
      total: 3,
      ready: 0,
      states: [null, null, null],
      waiting: 'db',
    },
  );
  assert.equal(workspaceProgress(plan, [db, step('api', 'plan', 'CRASHED')]).ready, 1);
  assert.equal(workspaceProgress(plan, [db, api, step('worker')]).waiting, undefined);
});

test('restart preview must still target the selected live instance', () => {
  const service = { id: 'api', project_id: 'project' };
  const run = {
    id: 'first',
    service_id: service.id,
    project_id: service.project_id,
    state: 'READY',
  };
  const target = { definition: service, current_run: run };
  const preview = { action: 'restart', service, run };
  assert.equal(matchesRestartTarget(target, preview), true);
  for (const changed of [
    null,
    { ...run, id: 'second' },
    { ...run, project_id: 'other' },
    { ...run, state: 'STOPPED' },
    { ...run, state: 'UNKNOWN' },
  ]) {
    assert.equal(matchesRestartTarget(target, { ...preview, run: changed }), false);
  }
});

test('project badge counts configured entries plus actionable primary suggestions only', () => {
  const root = '/Projects/store';
  const draft = (name, dir, command = 'pnpm run dev') => ({
    definition: {
      project_id: 'shop',
      name,
      working_directory: dir,
      executable: command ? 'pnpm' : '',
    },
    command,
  });
  const web = {
    ...draft('web', root + '/web'),
    workspace_launch: { working_directory: root, package_name: '@shop/web', script: 'dev' },
  };
  const api = draft('api', root + '/api');
  const drafts = [web, api, draft('root', root), draft('placeholder', root + '/empty', '')];
  const saved = [
    {
      definition: {
        project_id: 'shop',
        id: 'web-id',
        name: 'Storefront',
        executable: '/bin/pnpm',
        working_directory: root,
        args: ['--filter', '@shop/web', 'dev'],
      },
      current_run: { state: 'STOPPED' },
    },
    {
      definition: {
        project_id: 'shop',
        id: 'job-id',
        name: 'Importer',
        executable: 'node',
        working_directory: root + '/jobs',
      },
      current_run: { state: 'CRASHED' },
    },
  ];
  assert.deepEqual(projectServiceItems(root, saved, drafts), [
    { id: 'web-id', name: 'Storefront', draft: false, state: 'STOPPED' },
    { id: 'job-id', name: 'Importer', draft: false, state: 'CRASHED' },
    { id: 'draft:' + root + '/api', name: 'api', draft: true, state: undefined },
  ]);
  assert.deepEqual(projectServiceItems(root, [], [draft('blank', root, '')]), []);
  assert.equal(
    projectServiceItems(
      root,
      [],
      [...drafts, { ...draft('FastAPI', root, 'python3 -m server'), independent_entrypoint: true }],
    ).length,
    3,
  );
});

test('preview ports use verified service bindings only, independent of the project listener line', () => {
  const entry = { service_id: 'api', source: 'DEVNOOK', process_kind: 'SERVICE', port: 3081 };
  const byService = projectServicePorts([
    entry,
    entry,
    { ...entry, port: 3082 },
    { ...entry, source: 'OBSERVED', port: 8886 },
    { ...entry, service_id: null, port: 8887 },
    { ...entry, process_kind: 'UNKNOWN', port: 8888 },
    { ...entry, process_kind: 'TOOL', port: 8889 },
  ]);
  assert.equal(byService.size, 1);
  assert.deepEqual([...byService.get('api')], [3081, 3082]);
});
