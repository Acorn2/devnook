import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import {
  constants,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createConnection } from 'node:net';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { buildActions, findCli, validatePlan } from './apply-registration.mjs';

const SCRIPT = fileURLToPath(new URL('./apply-registration.mjs', import.meta.url));
const CLI = fileURLToPath(new URL('../../../target/debug/devnook', import.meta.url));
const EXISTING_ID = '8ca93225-897f-4553-9065-51cb41d29bda';

function fixture(t) {
  // A short canonical path also fits macOS's 104-byte Unix socket path limit.
  const parent = mkdtempSync(path.join(realpathSync('/tmp'), 'dnr-'));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const root = path.join(parent, 'project fixture');
  for (const directory of ['backend', 'frontend', 'reports']) {
    mkdirSync(path.join(root, directory), { recursive: true });
  }
  writeFileSync(
    path.join(root, 'backend/app.py'),
    "raise RuntimeError('fixture must not execute')\n",
  );
  writeFileSync(path.join(root, 'frontend/package.json'), '{"private":true}');
  writeFileSync(
    path.join(root, 'reports/dashboard.html'),
    '<!doctype html><title>Dashboard</title>',
  );
  return {
    parent,
    plan: {
      project: {
        path: root,
        name: '全栈示例',
        category: 'Data',
        project_type: 'PYTHON',
        frameworks: ['FastAPI', 'Vue'],
      },
      services: [
        {
          name: 'Web',
          runtime_type: 'NODE',
          executable: 'pnpm',
          args: ['dev', '--port', '5173'],
          working_directory: 'frontend',
          expected_ports: [5173],
          dependencies: ['API'],
          readiness: { kind: 'PORT', port: 5173 },
        },
        {
          name: 'API',
          runtime_type: 'PYTHON',
          executable: 'python3',
          args: ['app.py', '--port', '8000'],
          working_directory: 'backend',
          environment: { PYTHONUNBUFFERED: '1' },
          expected_ports: [8000],
          readiness: { kind: 'PORT', port: 8000 },
        },
      ],
      workspaces: [{ name: '联调', description: '先 API 再 Web', services: ['Web'] }],
      pages: [
        { name: '报告', kind: 'LOCAL_HTML', relative_path: 'reports/dashboard.html' },
        {
          name: 'API 文档',
          kind: 'SERVICE_PATH',
          service: 'API',
          relative_path: '/docs?tab=api#schemas',
        },
      ],
    },
  };
}

test('按拓扑顺序解析服务、工作目录和默认就绪参数', (t) => {
  const { plan } = fixture(t);
  const result = validatePlan(plan);
  assert.deepEqual(
    result.services.map(({ definition }) => definition.name),
    ['API', 'Web'],
  );
  assert.equal(
    result.services[0].definition.working_directory,
    path.join(plan.project.path, 'backend'),
  );
  assert.deepEqual(result.services[0].definition.readiness, {
    kind: 'PORT',
    port: 8000,
    url: '',
    phrase: '',
    timeout_seconds: 30,
    interval_ms: 500,
    grace_ms: 500,
  });
  assert.equal(result.services[1].definition.shell_mode, false);
  plan.services[1].dependencies = ['Web'];
  assert.throws(() => validatePlan(plan), /形成循环/);
  plan.services[1].dependencies = ['missing'];
  assert.throws(() => validatePlan(plan), /服务引用不存在/);
  plan.services[1].dependencies = ['API'];
  assert.throws(() => validatePlan(plan), /形成循环/);
});

test('拒绝敏感环境变量、secret_values、疑似命令凭据及 Shell Mode 冲突', (t) => {
  const { plan } = fixture(t);
  const [, api] = plan.services;
  for (const key of [
    'token',
    'DB_PASSWORD',
    'PASSWD',
    'MY_SECRET',
    'OPENAI_API_KEY',
    'PRIVATE_KEY',
    'AUTHORIZATION',
    'BASIC_AUTH',
    'SESSION_COOKIE',
    'ACCESS_KEY_ID',
    'CREDENTIALS',
    'SIGNING_KEY',
  ]) {
    api.environment = { [key]: 'fixture' };
    assert.throws(() => validatePlan(plan), /敏感变量名/, key);
  }
  api.environment = { NORMAL: 'https://example:fixture@localhost/' };
  assert.throws(() => validatePlan(plan), /明文凭据/);
  api.environment = {};
  api.secret_values = {};
  assert.throws(() => validatePlan(plan), /禁止提供 secret_values/);
  delete api.secret_values;
  api.secret_keys = ['OPENAI_API_KEY'];
  for (const args of [
    ['--password=fixture'],
    ['--password', 'fixture'],
    ['--private-key=fixture'],
    ['--env=AUTH=fixture'],
    ['sk-fixture'],
    ['ghp_fixture'],
  ]) {
    api.args = args;
    assert.throws(() => validatePlan(plan), /明文凭据/);
  }
  api.args = ['app.py'];
  api.shell_mode = true;
  assert.throws(() => validatePlan(plan), /shell_mode.*args/);
  api.shell_mode = false;
  api.args = ['--tokenizer', 'local-model', '--auth-mode=anonymous'];
  assert.deepEqual(validatePlan(plan).services[0].requestedSecrets, ['OPENAI_API_KEY']);
});

test('校验项目、工作目录边界及项目根符号链接', (t) => {
  const { parent, plan } = fixture(t);
  const project = plan.project.path;
  for (const invalid of ['..', parent, '../project fixture backup']) {
    plan.services[0].working_directory = invalid;
    assert.throws(() => validatePlan(plan), /working_directory/);
  }
  symlinkSync(parent, path.join(project, 'outside'), 'dir');
  plan.services[0].working_directory = 'outside';
  assert.throws(() => validatePlan(plan), /working_directory.*项目内/);
  plan.services[0].working_directory = path.join(project, 'frontend');
  assert.equal(
    validatePlan(plan).services[1].definition.working_directory,
    path.join(project, 'frontend'),
  );
  const alias = path.join(parent, 'alias');
  symlinkSync(project, alias, 'dir');
  plan.project.path = `${alias}/./`;
  assert.throws(() => validatePlan(plan), /符号链接/);
  plan.project.path = 'relative';
  assert.throws(() => validatePlan(plan), /绝对路径/);
});

test('逐段校验 LOCAL_HTML 并约束 SERVICE_PATH 的路径和服务', (t) => {
  const { plan } = fixture(t);
  const [html, web] = plan.pages;
  const root = plan.project.path;
  symlinkSync('dashboard.html', path.join(root, 'reports/link.html'));
  symlinkSync('reports', path.join(root, 'alias'), 'dir');
  writeFileSync(path.join(root, 'reports/plain.txt'), 'fixture');
  mkdirSync(path.join(root, 'reports/directory.html'));
  for (const target of [
    '../dashboard.html',
    'reports/../reports/dashboard.html',
    'reports/./dashboard.html',
    'reports//dashboard.html',
    '/reports/dashboard.html',
    'reports/link.html',
    'alias/dashboard.html',
    'reports/plain.txt',
    'reports/directory.html',
  ]) {
    html.relative_path = target;
    assert.throws(() => validatePlan(plan), /LOCAL_HTML|HTML|\.html/, target);
  }
  html.relative_path = 'reports/dashboard.html';
  for (const target of [
    'docs',
    '//evil.com',
    '/\\evil.com',
    '/with space',
    '/docs?other=https://evil.com',
    '/docs\u0085',
  ]) {
    web.relative_path = target;
    assert.throws(() => validatePlan(plan), /SERVICE_PATH|relative_path/, target);
  }
  web.relative_path = '/docs';
  web.service = 'missing';
  assert.throws(() => validatePlan(plan), /服务引用不存在/);
});

test('校验 Core 的端口、长度、就绪条件及配置大小', (t) => {
  const { plan } = fixture(t);
  const [, api] = plan.services;
  api.readiness = { kind: 'HTTP', url: 'http://[::1]:8765/health?format=json' };
  assert.equal(validatePlan(plan).services[0].detectedPort, 8765);
  api.readiness.url = 'http://localhost/?%74oken=fixture';
  assert.throws(() => validatePlan(plan), /禁止凭据参数/);
  api.readiness.url = 'https://localhost/';
  assert.throws(() => validatePlan(plan), /loopback HTTP/);
  api.readiness.url = 'http://localhost:0/';
  assert.throws(() => validatePlan(plan), /url 的端口/);
  api.readiness = { kind: 'PORT', port: 0 };
  assert.throws(() => validatePlan(plan), /port.*整数/);
  api.readiness = { kind: 'PROCESS', timeout_seconds: 1, grace_ms: 1001 };
  assert.throws(() => validatePlan(plan), /grace_ms.*整数/);
  api.readiness = { kind: 'PROCESS' };
  api.expected_ports = Array.from({ length: 32 }, (_, i) => i + 1);
  assert.doesNotThrow(() => validatePlan(plan));
  api.readiness = { kind: 'PORT', port: 1 };
  assert.throws(() => validatePlan(plan), /expected_ports.*31/);
  api.expected_ports = [];
  api.name = '测'.repeat(54);
  assert.throws(() => validatePlan(plan), /name 最多 160 UTF-8 字节/);
  api.name = 'API';
  api.environment = Object.fromEntries(
    Array.from({ length: 33 }, (_, i) => [`FIXTURE_${i}`, 'a'.repeat(4096)]),
  );
  assert.throws(
    () => buildActions(validatePlan(plan), { definitions: [], workspaces: [], pages: [] }),
    /128 KiB/,
  );
});

test('现有状态校验 ID、跨项目页面、混合依赖图及页面容量', (t) => {
  const { plan } = fixture(t);
  const [web, api] = plan.services;
  const project = { id: 'project' };
  const external = {
    id: EXISTING_ID,
    name: 'Independent',
    project_id: 'another',
    dependencies: [],
  };
  const state = { project, definitions: [external], workspaces: [], pages: [] };
  web.dependencies.push(EXISTING_ID);
  assert.throws(() => buildActions(validatePlan(plan), state), /必须关联本项目服务/);
  assert.throws(
    () => buildActions(validatePlan(plan), { ...state, definitions: [] }),
    /不存在或已归档/,
  );
  web.dependencies = ['API'];
  plan.pages[1].service = EXISTING_ID;
  assert.throws(() => buildActions(validatePlan(plan), state), /关联本项目服务/);
  plan.pages[1].service = 'API';
  api.id = '5f9a5c02-28ac-4563-91aa-7537d4fe812f';
  const stored = {
    name: 'old API',
    id: api.id,
    project_id: project.id,
    dependencies: [],
    secret_keys: ['EXISTING_KEY'],
  };
  const localId = '712c4930-cba7-45a3-aba1-81ab0a874bc8';
  const local = { id: localId, project_id: project.id, dependencies: [api.id] };
  const updated = { ...state, definitions: [...state.definitions, stored, local] };
  api.secret_keys = ['EXISTING_KEY', 'OPENAI_API_KEY'];
  const actions = buildActions(validatePlan(plan), updated);
  assert.equal(actions.services[0].existing.id, api.id);
  assert.deepEqual(actions.services[0].definition.secret_keys, ['EXISTING_KEY']);
  assert.deepEqual(actions.services[0].pending, ['OPENAI_API_KEY']);
  api.dependencies = [localId];
  assert.throws(() => buildActions(validatePlan(plan), updated), /形成循环/);
  local.dependencies = [EXISTING_ID];
  assert.throws(() => buildActions(validatePlan(plan), updated), /必须关联本项目服务/);
  api.dependencies = [];
  updated.pages = Array.from({ length: 32 }, (_, i) => ({
    id: `page-${i}`,
    kind: 'LOCAL_HTML',
    relative_path: `reports/${i}.html`,
  }));
  assert.throws(() => buildActions(validatePlan(plan), updated), /最多保存 32/);
});

test('同名或显式 ID 都无法覆盖含其他项目入口的启动方案', (t) => {
  const { plan } = fixture(t);
  const project = { id: 'app' };
  const otherService = { id: EXISTING_ID, project_id: 'other', dependencies: [] };
  const otherWorkspace = {
    id: '64339a10-45f9-4775-842a-3e0608622244',
    name: '联调',
    service_ids: [EXISTING_ID],
  };
  const state = { project, definitions: [otherService], workspaces: [otherWorkspace], pages: [] };
  assert.throws(() => buildActions(validatePlan(plan), state), /本项目独有的启动方案名称/);
  plan.workspaces[0].id = otherWorkspace.id;
  assert.throws(() => buildActions(validatePlan(plan), state), /本项目独有的启动方案名称/);
  delete plan.workspaces[0].id;
  plan.workspaces[0].name = '本项目联调';
  plan.workspaces[0].services = [EXISTING_ID];
  assert.throws(() => buildActions(validatePlan(plan), state), /必须关联本项目服务/);
  plan.workspaces[0].services = ['Web'];
  assert.equal(buildActions(validatePlan(plan), state).workspaces[0].existing, undefined);
});

test('静态错误发生在 CLI 定位之前，敏感输入不进入诊断', (t) => {
  const { parent, plan } = fixture(t);
  plan.services[0].args = ['--password=fixture-only-value'];
  const result = spawnSync(
    process.execPath,
    [
      SCRIPT,
      '--cli',
      path.join(parent, 'absent'),
      '--data-dir',
      path.join(parent, 'data'),
      '--plan',
      '-',
      '--apply',
    ],
    {
      input: JSON.stringify(plan),
      encoding: 'utf8',
    },
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /明文凭据/);
  assert.doesNotMatch(result.stderr, /fixture-only-value|不可执行/);
  assert.equal(result.stdout, '');
});

test('优先探测的旧版 .app 安全跳过，带布尔标记的 .app 可用于预览', (t) => {
  const { parent, plan } = fixture(t);
  const oldApp = path.join(parent, 'system/DevNook.app/contents');
  const newApp = path.join(parent, 'user/DevNook.app/Contents');
  const oldCli = path.join(oldApp, 'macos/DEVNOOK-DESKTOP');
  const newCli = path.join(newApp, 'MacOS/devnook-desktop');
  for (const cli of [oldCli, newCli]) mkdirSync(path.dirname(cli), { recursive: true });
  writeFileSync(oldCli, '#!/bin/sh\nprintf called > "$0.called"\nexit 42\n', { mode: 0o700 });
  writeFileSync(newCli, '#!/bin/sh\ncase "$*" in *status) echo "true";; *) echo "[]";; esac\n', {
    mode: 0o700,
  });
  writeFileSync(
    path.join(newApp, 'Info.plist'),
    '<plist version="1.0"><dict>\n<key>DevNookEmbeddedCLI</key>\n  <true />\n</dict></plist>',
  );
  assert.equal(findCli([oldCli, newCli]), newCli);
  const args = [SCRIPT, '--plan', '-', '--data-dir', path.join(parent, 'data')];
  const options = { input: JSON.stringify(plan), encoding: 'utf8' };
  const preview = spawnSync(process.execPath, [...args, '--cli', newCli], options);
  assert.equal(preview.status, 0, preview.stderr);
  assert.equal(JSON.parse(preview.stdout).cli, newCli);
  const alias = path.join(parent, 'devnook');
  symlinkSync(oldCli, alias);
  const oldPlist = path.join(oldApp, 'Info.plist');
  for (const value of [
    '<key>CFBundleIdentifier</key><string>com.devnook.desktop</string>',
    '<key>DevNookEmbeddedCLI</key><false/>',
    '<!-- <key>DevNookEmbeddedCLI</key><true/> -->',
  ]) {
    writeFileSync(oldPlist, `<plist version="1.0"><dict>${value}</dict></plist>`);
    const skipped = spawnSync(process.execPath, [...args, '--cli', alias], options);
    assert.equal(skipped.status, 1);
    assert.match(skipped.stderr, /旧版 DevNook\.app.*pnpm build:cli.*--cli \/ DEVNOOK_CLI/);
    assert.equal(skipped.stdout, '');
    assert.equal(existsSync(`${oldCli}.called`), false);
  }
});

test('保留主模块符号链接时仍从脚本真实位置发现仓库 CLI', (t) => {
  const { parent, plan } = fixture(t);
  const repo = path.join(parent, 'repo');
  const source = path.join(repo, 'skills/devnook-register/scripts/apply-registration.mjs');
  const cli = path.join(repo, 'target/debug/devnook');
  const link = path.join(parent, 'registration.mjs');
  for (const file of [source, cli]) mkdirSync(path.dirname(file), { recursive: true });
  copyFileSync(SCRIPT, source);
  symlinkSync(source, link);
  writeFileSync(cli, '#!/bin/sh\ncase "$*" in *status) echo "true";; *) echo "[]";; esac\n', {
    mode: 0o700,
  });
  const result = spawnSync(
    process.execPath,
    ['--preserve-symlinks', '--preserve-symlinks-main', link, '--plan', '-'],
    { input: JSON.stringify(plan), encoding: 'utf8', env: { PATH: '' } },
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).cli, cli);
});

function rpc(socket, method, params = {}) {
  return new Promise((resolve, reject) => {
    const stream = createConnection(socket);
    let message = '';
    stream.setEncoding('utf8');
    stream.setTimeout(3000, () => stream.destroy(new Error(`隔离 Core RPC 超时：${method}`)));
    stream.on('error', reject);
    stream.on('data', (chunk) => {
      message += chunk;
    });
    stream.on('connect', () => {
      stream.end(
        JSON.stringify({
          version: 10,
          method,
          params,
          context: { origin: 'CLI', credential: '', read_only: false },
        }),
      );
    });
    stream.on('end', () => {
      try {
        const response = JSON.parse(message);
        if (response.error) throw new Error(response.error);
        resolve(response.result);
      } catch (error) {
        reject(error);
      }
    });
  });
}

async function waitUntil(ready, ms) {
  const deadline = Date.now() + ms;
  while (!ready()) {
    if (Date.now() >= deadline) return false;
    await delay(20);
  }
  return true;
}

async function withIsolatedCore(t, dataDir, run) {
  const socket = path.join(dataDir, 'core.sock');
  // Capture bind errors directly. CLI autostart discards the background Core's stderr.
  const core = spawn(CLI, ['--devnook-core', dataDir], { stdio: ['ignore', 'ignore', 'pipe'] });
  const closed = once(core, 'close');
  let diagnostic = '';
  core.stderr.setEncoding('utf8').on('data', (chunk) => {
    diagnostic += chunk;
  });
  const exited = () => core.exitCode !== null || core.signalCode !== null;
  const listening = () => {
    const metadata = statSync(socket, { throwIfNoEntry: false });
    return metadata?.isSocket() && (metadata.mode & 0o077) === 0;
  };
  try {
    assert.ok(await waitUntil(() => listening() || exited(), 5000), '隔离 Core 启动超时');
    if (exited()) {
      const [code, signal] = await closed;
      if (code === 1 && /无法创建 Core UDS：Operation not permitted/.test(diagnostic)) {
        t.skip(`沙箱禁止绑定隔离 UDS socket：${diagnostic.trim()}`);
        return;
      }
      assert.fail(`隔离 Core 启动失败 (${code ?? signal})：${diagnostic.trim()}`);
    }
    await run(socket);
  } finally {
    if (!exited()) {
      try {
        if (listening()) {
          await rpc(socket, 'shutdown');
          assert.ok(await waitUntil(exited, 3000), '隔离 Core 未在 shutdown 后退出');
          assert.equal(core.exitCode, 0, diagnostic);
        }
      } finally {
        // Only the child owned by this test, if startup or its shutdown RPC failed.
        if (!exited()) core.kill('SIGTERM');
        await closed;
      }
    }
  }
}

test('真实 CLI：隔离预览无写入、登记回读、复跑复用 ID 和偏好', async (t) => {
  if (
    !existsSync(CLI) ||
    !(statSync(CLI).mode & (constants.S_IXUSR | constants.S_IXGRP | constants.S_IXOTH))
  ) {
    t.skip('缺少可执行的 target/debug/devnook，请先运行 pnpm build:cli');
    return;
  }
  const { parent, plan } = fixture(t);
  const dataDir = path.join(parent, 'data');
  const planFile = path.join(parent, 'plan.json');
  mkdirSync(dataDir, { mode: 0o700 });
  writeFileSync(planFile, JSON.stringify(plan), { mode: 0o600 });
  const execute = (file, args, input) =>
    JSON.parse(
      execFileSync(file, args, {
        input,
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe'],
        timeout: 15_000,
      }),
    );
  const cli = (...args) => execute(CLI, ['--data-dir', dataDir, '--json', ...args]);
  const script = (args = [], input) =>
    execute(
      process.execPath,
      [
        SCRIPT,
        '--cli',
        CLI,
        '--data-dir',
        dataDir,
        '--plan',
        input === undefined ? planFile : '-',
        ...args,
      ],
      input,
    );

  await withIsolatedCore(t, dataDir, async (socket) => {
    const preview = script();
    assert.equal(preview.mode, 'dry-run');
    assert.equal(preview.cli, CLI);
    assert.equal('startup_warnings' in preview, false);
    assert.equal(preview.actions.project.action, 'create');
    for (const key of ['services', 'workspaces', 'pages']) {
      assert.equal(preview.actions[key].length, plan[key].length);
      assert.ok(preview.actions[key].every(({ action, id }) => action === 'create' && id === null));
    }
    assert.deepEqual(
      preview.actions.services.map(({ name }) => name),
      ['API', 'Web'],
    );
    assert.deepEqual(cli('project', 'list'), []);
    assert.deepEqual(cli('service', 'list'), []);
    assert.deepEqual(cli('workspace', 'list'), []);

    // New Keychain keys stay pending. This test never writes real Keychain values.
    plan.services[1].secret_keys = ['DEVNOOK_FIXTURE_TOKEN'];
    const first = script(['--apply'], JSON.stringify(plan));
    assert.equal(first.mode, 'apply');
    const { id: projectId } = first.project;
    assert.equal(first.project.project_type, 'PYTHON');
    assert.deepEqual(first.project.frameworks, ['FastAPI', 'Vue']);
    const [api, web] = first.services;
    assert.deepEqual(web.dependencies, [api.id]);
    assert.deepEqual(first.workspaces[0].service_ids, [web.id]);
    assert.equal(first.pages.find(({ kind }) => kind === 'SERVICE_PATH').service_id, api.id);
    assert.equal(
      first.pages.find(({ kind }) => kind === 'LOCAL_HTML').relative_path,
      'reports/dashboard.html',
    );
    assert.deepEqual(first.warnings[0].secret_keys, ['DEVNOOK_FIXTURE_TOKEN']);

    await rpc(socket, 'edit_project', {
      edit: {
        id: projectId,
        name: first.project.name,
        category: '自定义分类',
        default_ide: 'CURSOR',
        is_favorite: true,
      },
    });
    delete plan.project.category;
    plan.pages[0].description = '新版说明';
    plan.services[1].readiness.port = 8001;
    plan.services[1].expected_ports = [8001];
    plan.services[1].args[2] = '8001';
    // Exercise ID references as well as manifest names.
    plan.services[0].dependencies = [api.id];
    plan.pages[1].service = api.id;
    plan.workspaces[0].services = [web.id];
    writeFileSync(planFile, JSON.stringify(plan));
    const update = script(['--dry-run']);
    assert.equal(update.actions.project.action, 'update');
    assert.equal(update.actions.services[0].revision, api.revision);
    assert.ok(update.actions.pages.every(({ action }) => action === 'update'));
    const second = script(['--apply']);
    assert.equal(second.project.id, projectId);
    for (const key of ['services', 'workspaces', 'pages']) {
      assert.deepEqual(
        second[key].map(({ id }) => id),
        first[key].map(({ id }) => id),
      );
      assert.deepEqual(
        second[key].map(({ created_at }) => created_at),
        first[key].map(({ created_at }) => created_at),
      );
    }
    assert.notEqual(second.services[0].revision, api.revision);

    const projects = cli('project', 'list');
    assert.equal(projects.length, 1);
    assert.equal(projects[0].id, projectId);
    assert.equal(projects[0].is_favorite, true);
    assert.equal(projects[0].default_ide, 'CURSOR');
    assert.equal(projects[0].category, '自定义分类');
    const services = cli('service', 'list');
    assert.equal(services.length, 2);
    assert.ok(services.every(({ current_run }) => current_run === null));
    assert.deepEqual(
      services.find(({ definition }) => definition.id === web.id).definition.dependencies,
      [api.id],
    );
    const definition = services.find(({ definition }) => definition.id === api.id).definition;
    assert.deepEqual(definition.expected_ports, [8001]);
    assert.deepEqual(definition.secret_keys, []);
    assert.equal(definition.readiness.port, 8001);
    const workspaces = cli('workspace', 'list');
    assert.equal(workspaces.length, 1);
    assert.deepEqual(workspaces[0].service_ids, [web.id]);
    assert.deepEqual(cli('workspace', 'history', workspaces[0].id), []);
    const pages = cli('project', 'page', 'list', projectId);
    assert.equal(pages.length, 2);
    assert.equal(pages.find(({ kind }) => kind === 'SERVICE_PATH').service_id, api.id);
    assert.equal(pages.find(({ kind }) => kind === 'LOCAL_HTML').description, '新版说明');
  });
});
