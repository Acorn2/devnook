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
  renameSync,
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
import { findCli, validatePlan } from './apply-registration.mjs';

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
  api.readiness = { kind: 'PORT', port: 33 };
  assert.throws(() => validatePlan(plan), /expected_ports.*31/);
  api.expected_ports = [];
  api.name = '测'.repeat(54);
  assert.throws(() => validatePlan(plan), /name 最多 160 UTF-8 字节/);
  api.name = 'API';
  api.environment = Object.fromEntries(
    Array.from({ length: 33 }, (_, i) => [`FIXTURE_${i}`, 'a'.repeat(4096)]),
  );
  assert.throws(() => validatePlan(plan), /128 KiB/);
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
      '--dry-run',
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
  writeFileSync(newCli, '#!/bin/sh\necho \'{"mode":"dry-run","plan_id":"fixture"}\'\n', {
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
  writeFileSync(cli, '#!/bin/sh\necho \'{"mode":"dry-run","plan_id":"fixture"}\'\n', {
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

function rpc(socket, method, params = {}, origin = 'CLI') {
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
          context: { origin, credential: '', read_only: false },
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
        ...(args.includes('--apply') || args.includes('--inspect')
          ? []
          : ['--plan', input === undefined ? planFile : '-']),
        ...args,
      ],
      input,
    );

  await withIsolatedCore(t, dataDir, async (socket) => {
    const previewPlan = (p) => script([], JSON.stringify(p));
    const apply = (preview) => script(['--apply', '--plan-id', preview.plan_id]);
    const inspect = () => script(['--inspect', plan.project.path]);
    const root = plan.project.path;
    writeFileSync(
      path.join(root, 'package.json'),
      JSON.stringify({ private: true, packageManager: 'pnpm@9.15.0', workspaces: ['frontend'] }),
    );
    writeFileSync(path.join(root, 'pnpm-workspace.yaml'), "packages:\n  - 'frontend'\n");
    writeFileSync(
      path.join(root, 'frontend/package.json'),
      JSON.stringify({ name: 'web', scripts: { dev: 'vite' } }),
    );
    const initial = inspect();
    assert.equal(initial.project, null);
    assert.ok(
      initial.drafts.some(
        (d) =>
          d.definition.working_directory === path.join(root, 'frontend') &&
          d.definition.executable === 'pnpm',
      ),
      JSON.stringify(initial),
    );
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
    const first = apply(previewPlan(plan));
    assert.equal(first.status, 'complete');
    assert.deepEqual(first.remaining, []);
    assert.throws(() => apply(preview), /预览/);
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
    plan.services[1].id = api.id;
    plan.services[1].readiness.port = 8001;
    plan.services[1].expected_ports = [8001];
    plan.services[1].args[2] = '8001';
    // Exercise ID references as well as manifest names.
    plan.services[0].dependencies = [api.id];
    plan.pages[1].service = api.id;
    plan.workspaces[0].services = [web.id];
    writeFileSync(planFile, JSON.stringify(plan));
    const update = script(['--dry-run']);
    assert.equal(update.actions.project.action, 'keep');
    assert.equal(update.actions.services[0].revision, api.revision);
    assert.deepEqual(
      update.actions.pages.map((a) => a.action),
      ['update', 'keep'],
    );
    assert.deepEqual(update.actions.services[0].changes.expected_ports, {
      before: [8000],
      after: [8001],
    });
    const second = apply(update);
    assert.throws(() => apply(update), /预览/);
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

    const same = script();
    for (const key of ['services', 'workspaces', 'pages'])
      assert.ok(same.actions[key].every((a) => a.action === 'keep'));
    const third = apply(same);
    assert.deepEqual(third.services, second.services);
    assert.deepEqual(third.workspaces, second.workspaces);
    assert.deepEqual(third.pages, second.pages);
    const context = inspect();
    assert.equal(context.project.id, projectId);
    assert.ok(context.services.every((s) => !('environment' in s)));
    const patch = (...services) => previewPlan({ project: { path: root }, services });
    const stale = patch({ id: api.id, log_limit_kb: 2048 });
    const change = patch({
      id: api.id,
      args: ['app.py', '--port', '8001', '--dev'],
      readiness: { timeout_seconds: 45 },
    });
    assert.deepEqual(Object.keys(change.actions.services[0].changes).sort(), ['args', 'readiness']);
    apply(change);
    assert.throws(() => apply(stale), /重新预览/);
    const current = cli('service', 'list').find((v) => v.definition.id === api.id).definition;
    assert.deepEqual(current.environment, { PYTHONUNBUFFERED: '1' });
    assert.equal(current.readiness.port, 8001);
    assert.equal(current.readiness.timeout_seconds, 45);
    assert.equal(current.log_limit_kb, 1024);
    assert.deepEqual(current.expected_ports, [8001]);
    const rename = patch({ ...plan.services[0], name: 'Vue' });
    assert.equal(rename.actions.services[0].action, 'keep');
    assert.equal(rename.actions.services[0].name, 'Web');
    assert.throws(() => patch({ ...plan.services[0], working_directory: 'backend' }), /入口/);
    assert.throws(() => patch({ id: api.id, dependencies: [web.id] }), /循环/);
    assert.throws(() => patch({ id: api.id, dependencies: [EXISTING_ID] }), /引用/);
    assert.throws(
      () =>
        previewPlan({ project: plan.project, pages: [{ ...plan.pages[1], service: EXISTING_ID }] }),
      /引用/,
    );
    assert.throws(
      () =>
        previewPlan({
          project: plan.project,
          pages: Array.from({ length: 31 }, (_, i) => ({
            ...plan.pages[1],
            relative_path: '/p' + i,
          })),
        }),
      /32/,
    );
    const other = { path: parent };
    const foreign = apply(
      previewPlan({
        project: other,
        services: [{ name: 'Other', runtime_type: 'OTHER', executable: 'worker' }],
      }),
    );
    assert.throws(() => patch({ id: foreign.services[0].id, args: [] }), /当前项目/);
    for (const id of [undefined, first.workspaces[0].id]) {
      assert.throws(
        () =>
          previewPlan({
            project: other,
            workspaces: [{ id, name: '联调', services: [foreign.services[0].id] }],
          }),
        /其他项目/,
      );
    }
    assert.throws(() => script(['--apply']), /plan-id/);
  });
});

test('部分失败保留 CLI 结构化结果，禁止同时替换清单', (t) => {
  const { parent } = fixture(t);
  const cli = path.join(parent, 'devnook');
  const response = {
    mode: 'apply',
    status: 'partial',
    completed: [{ name: 'API' }],
    remaining: [{ name: 'Web' }],
  };
  writeFileSync(cli, `#!/bin/sh\necho '${JSON.stringify(response)}'\nexit 1\n`, { mode: 0o700 });
  const args = [SCRIPT, '--cli', cli, '--apply', '--plan-id', 'fixture'];
  const result = spawnSync(process.execPath, args, { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.deepEqual(JSON.parse(result.stdout), { ...response, cli });
  const replaced = spawnSync(process.execPath, [...args, '--plan', '-'], { encoding: 'utf8' });
  assert.equal(replaced.status, 1);
  assert.equal(replaced.stdout, '');
  assert.match(replaced.stderr, /plan-id/);
});

test('目录批量接入：独立扫描、统一预览、逐项回读、保留已有配置和隔离失败', async (t) => {
  if (!existsSync(CLI)) return t.skip('请先运行 pnpm build:cli');
  const { parent, plan } = fixture(t);
  const root = path.join(parent, 'collection with spaces');
  const dataDir = path.join(parent, 'data');
  mkdirSync(dataDir, { mode: 0o700 });
  const add = (name) => {
    const dir = path.join(root, name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ name, scripts: { dev: 'vite' } }),
    );
    return {
      project: { path: dir },
      services: [{ name: 'Web', runtime_type: 'NODE', executable: 'npm', args: ['run', 'dev'] }],
    };
  };
  const plans = Array.from({ length: 36 }, (_, i) => add('app-' + String(i).padStart(2, '0')));
  mkdirSync(path.join(plans[0].project.path, '.git'));
  add('app-00/frontend');
  add('node_modules/dependency');
  add('.env.local/hidden');
  symlinkSync(plan.project.path, path.join(root, 'linked'));
  await withIsolatedCore(t, dataDir, async () => {
    const run = (args, input, status = 0) => {
      const result = spawnSync(
        process.execPath,
        [SCRIPT, '--cli', CLI, '--data-dir', dataDir, ...args],
        {
          input: JSON.stringify(input),
          encoding: 'utf8',
          maxBuffer: 8 * 1024 * 1024,
          timeout: 30000,
        },
      );
      assert.equal(result.status, status, result.stderr || result.stdout.slice(0, 400));
      return result.stdout ? JSON.parse(result.stdout) : null;
    };
    const preview = (plans) => run(['--batch', '-', '--dry-run'], { root, plans });
    const save = (batch, status) =>
      run(['--apply', '--batch-id', batch.batch_id], undefined, status);
    const list = () =>
      JSON.parse(execFileSync(CLI, ['--data-dir', dataDir, '--json', 'project', 'list']));
    const scan = run(['--scan', root]);
    assert.deepEqual(
      scan.candidates.map((c) => c.path),
      plans.map((p) => p.project.path),
    );
    const page = run(['--scan', root, '--limit', '2', '--offset', '1']);
    assert.equal(page.next_offset, 3);
    assert.equal(
      page.candidates[0].inspect?.path,
      plans[1].project.path,
      JSON.stringify(page.candidates[0]),
    );
    assert.equal(page.candidates[1].inspect.project, null);
    run(['--scan', path.join(root, 'linked')], undefined, 1);
    run(['--scan', path.join(root, 'node_modules')], undefined, 1);
    run(['--scan', root, '--limit', '0'], undefined, 1);
    const lastPage = run(['--scan', root, '--limit', '5', '--offset', '35']);
    assert.equal(lastPage.next_offset, null);
    assert.equal(lastPage.candidates.length, 1);
    run(['--batch', '-', '--apply'], { root, plans }, 1);
    const invalid = structuredClone(plans[35]);
    invalid.services[0].environment = { API_TOKEN: 'test-value-not-for-output' };
    const first = preview([...plans.slice(0, 34), plan, invalid, plans[1]]);
    assert.ok(!JSON.stringify(first).includes('test-value-not-for-output'));
    assert.equal(first.summary.ready, 34, JSON.stringify(first.results[0]));
    assert.equal(first.summary.new_services, 34);
    assert.equal(first.summary.blocked, 3);
    assert.equal(first.summary.excluded, 1);
    assert.deepEqual(first.excluded, [plans[34].project.path]);
    assert.equal(first.results[35].path, plans[35].project.path);
    assert.deepEqual(list(), []);
    const done = save(first);
    assert.equal(done.complete, 34, JSON.stringify(done.results[0]));
    assert.equal(done.status, 'complete');
    assert.ok(done.results.every((r) => r.status === 'complete' && !r.next_id));
    const saved = list();
    assert.equal(saved.length, 34);
    const repo = saved.find((p) => p.canonical_path === plans[0].project.path);
    assert.ok(repo.is_git && repo.components.some((c) => c.canonical_path.endsWith('/frontend')));
    const services = JSON.parse(
      execFileSync(CLI, ['--data-dir', dataDir, '--json', 'service', 'list']),
    );
    assert.equal(services.length, 34);
    assert.ok(services.every((s) => s.current_run === null));
    assert.equal(save(first, 1).status, 'failed');
    const repeat = preview(plans.slice(0, 34));
    assert.equal(repeat.summary.keep, 34, JSON.stringify(repeat.results[0]));
    assert.equal(repeat.batch_id, undefined);
    const edited = structuredClone(plans[0]);
    edited.services[0].args = ['run', 'start'];
    const last = preview([edited, ...plans.slice(34)]);
    assert.equal(last.results[0].status, 'blocked', JSON.stringify(last.results[0]));
    assert.equal(last.summary.ready, 2);
    renameSync(plans[34].project.path, path.join(parent, 'moved'));
    const partial = save(last, 1);
    assert.equal(partial.status, 'partial');
    assert.deepEqual(
      partial.results.map((r) => r.status),
      ['failed', 'complete'],
    );
    assert.equal(list().length, 35);
    assert.equal(preview([plans[0]]).summary.keep, 1);
  });
});

test('桌面批量接入：确认范围固定，断线后以 Core 回读为准，过期凭据不可重放', async (t) => {
  if (!existsSync(CLI)) return t.skip('请先运行 pnpm build:cli');
  const { parent } = fixture(t);
  const root = path.join(parent, 'projects');
  const dataDir = path.join(parent, 'data');
  mkdirSync(dataDir, { mode: 0o700 });
  const plans = ['a', 'b', 'c', 'd', 'e'].map((name) => {
    const dir = path.join(root, name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ name, scripts: { dev: 'vite' } }),
    );
    return {
      project: { path: dir },
      services: [
        {
          name: 'Web',
          runtime_type: 'NODE',
          executable: 'npm',
          args: ['run', 'dev'],
          environment: { DEMO: 'never-show-value' },
        },
      ],
    };
  });
  await withIsolatedCore(t, dataDir, async (socket) => {
    const gui = (method, params) => rpc(socket, 'registration_batch_' + method, params, 'GUI');
    const submit = () =>
      JSON.parse(
        execFileSync(
          process.execPath,
          [SCRIPT, '--cli', CLI, '--data-dir', dataDir, '--batch', '-', '--desktop', '--dry-run'],
          { input: JSON.stringify({ root, plans }) },
        ),
      );
    const invalid = structuredClone(plans[1]);
    invalid.services[0].environment = { API_TOKEN: 'sensitive-test-input' };
    const blocked = JSON.parse(
      execFileSync(
        process.execPath,
        [SCRIPT, '--cli', CLI, '--data-dir', dataDir, '--batch', '-', '--desktop'],
        { input: JSON.stringify({ root, plans: [plans[0], invalid] }) },
      ),
    );
    assert.equal(blocked.summary.blocked, 1);
    const [candidate] = await gui('list');
    const checked = await gui('review', candidate);
    assert.ok(!JSON.stringify(checked).includes('sensitive-test-input'));
    assert.equal(checked.preview.results[1].path, invalid.project.path);
    assert.equal(checked.preview.results[1].status, 'blocked');
    assert.ok(!checked.preview.excluded.includes(invalid.project.path));
    await assert.rejects(
      gui('step', { review_id: candidate.review_id, ticket: checked.ticket, selected: [1] }),
    );
    await gui('dismiss', candidate);
    const first = submit();
    assert.equal(first.desktop, true);
    assert.equal(first.batch_id, undefined);
    await assert.rejects(rpc(socket, 'registration_batch_list'));
    const [entry] = await gui('list');
    assert.equal(entry.ticket, undefined);
    const key = { review_id: entry.review_id };
    await assert.rejects(rpc(socket, 'registration_batch_next', { batch_id: key.review_id }));
    const review = await gui('review', key);
    assert.equal(review.pending, 5);
    assert.ok(!JSON.stringify(review).includes('never-show-value'));
    const commit = (ticket, selected = []) => gui('step', { ...key, ticket, selected });
    await assert.rejects(commit('wrong', [0]));
    for (const invalid of [[], [0, 0], [0, 9]])
      await assert.rejects(commit(review.ticket, invalid));
    assert.deepEqual(await rpc(socket, 'list_projects'), []);
    await commit(review.ticket, [0, 2, 3, 4]); // drop the receipt
    await assert.rejects(commit(review.ticket, [0, 2, 3, 4]));
    const resume = await gui('review', key);
    assert.equal(resume.pending, 3);
    assert.equal(resume.total, 4);
    assert.deepEqual(
      resume.preview.results.map((r) => r.status),
      ['complete', 'skipped', 'ready', 'ready', 'ready'],
    );
    await assert.rejects(commit(resume.ticket, [1]));
    renameSync(plans[2].project.path, path.join(parent, 'moved'));
    const stale = await commit(resume.ticket);
    assert.equal(stale.row.status, 'failed');
    const race = await Promise.allSettled([commit(stale.ticket), commit(stale.ticket)]);
    assert.equal(race.filter((r) => r.status === 'fulfilled').length, 1);
    const last = await gui('review', key);
    assert.equal(last.pending, 1);
    assert.equal((await commit(last.ticket)).pending, 0);
    const done = await gui('review', key);
    assert.equal(done.ticket, undefined);
    assert.deepEqual(
      done.preview.results.map((r) => r.status),
      ['complete', 'skipped', 'failed', 'complete', 'complete'],
    );
    await gui('dismiss', key);
    await assert.rejects(gui('review', key));
    assert.deepEqual((await rpc(socket, 'list_projects')).map((p) => p.name).sort(), [
      'a',
      'd',
      'e',
    ]);
    assert.ok((await rpc(socket, 'list_services')).every((s) => s.current_run === null));
    submit();
    const [pending] = await gui('list');
    const fresh = await gui('review', { review_id: pending.review_id });
    assert.equal(fresh.pending, 1);
    await gui('dismiss', { review_id: pending.review_id });
    await assert.rejects(
      gui('step', { review_id: pending.review_id, ticket: fresh.ticket, selected: [1] }),
    );
  });
});

test('指定多项目同步：不同父目录、逐服务勾选、版本失效与偏好保留', async (t) => {
  if (!existsSync(CLI)) return t.skip('请先运行 pnpm build:cli');
  const { parent } = fixture(t);
  const dataDir = path.join(parent, 'data');
  mkdirSync(dataDir, { mode: 0o700 });
  const dirs = ['projects/alpha', 'clients/beta', 'projects/other'].map((name) => {
    const dir = path.join(parent, name);
    mkdirSync(path.join(dir, 'web'), { recursive: true });
    writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ scripts: { dev: 'vite' } }));
    return dir;
  });
  const [a, b, other] = dirs;
  await withIsolatedCore(t, dataDir, async (socket) => {
    const call = (args, input) =>
      JSON.parse(
        execFileSync(process.execPath, [SCRIPT, '--cli', CLI, '--data-dir', dataDir, ...args], {
          input: JSON.stringify(input),
          stdio: ['pipe', 'pipe', 'pipe'],
        }),
      );
    const apply = (input) => call(['--apply', '--plan-id', call(['--plan', '-'], input).plan_id]);
    const inspect = () => call(['--inspect-projects', '-'], [a, b]);
    const submit = (plans) => call(['--sync', '-'], { paths: [a, b], plans });
    const gui = (method, params) => rpc(socket, 'registration_batch_' + method, params, 'GUI');
    const service = (name) => ({
      name,
      runtime_type: 'NODE',
      executable: 'npm',
      args: ['run', name],
    });
    for (const dir of dirs)
      apply({
        project: { path: dir, category: 'Custom' },
        services: [
          { ...service('Web'), environment: { MODE: 'private-fixture' }, log_limit_kb: 2048 },
          service('API'),
          service('Worker'),
        ],
      });
    const initial = inspect();
    assert.deepEqual(
      initial.results.map((i) => i.path),
      [a, b],
    );
    assert.ok(!JSON.stringify(initial).includes('private-fixture'));
    const patch = (i, name, changes = {}) => {
      const { id, revision } = initial.results[i].services.find((s) => s.name === name);
      return { id, revision, ...changes };
    };
    const absent = path.join(parent, 'clients/new');
    mkdirSync(absent);
    const missing = call(['--inspect-projects', '-'], [a, absent]);
    assert.equal(missing.results[0].path, a);
    assert.match(missing.results[1].error, /未登记/);
    assert.throws(() => call(['--inspect-projects', '-'], [a, a]));
    const guarded = await rpc(socket, 'registration_sync_submit', {
      plan: {
        paths: [a, absent],
        plans: [
          {
            project: { path: a },
            services: [
              { id: patch(0, 'Web').id, args: ['new'] },
              patch(0, 'Web', { name: 'renamed' }),
              patch(0, 'API', { environment: { MODE: 'changed' } }),
              patch(0, 'API', { working_directory: '../other' }),
            ],
          },
          { project: { path: absent }, services: [service('Web')] },
        ],
      },
    });
    assert.equal(guarded.summary.blocked, 5);
    assert.equal(guarded.summary.ready, 0);
    assert.deepEqual(await gui('list'), []);
    assert.equal((await rpc(socket, 'list_projects')).length, 3);
    await assert.rejects(
      rpc(socket, 'registration_sync_submit', {
        plan: {
          paths: [a],
          plans: [{ project: { path: a, category: 'Overwrite' }, services: [] }],
        },
      }),
    );
    const outside = { project: { path: other }, services: [service('Extra')] };
    assert.throws(() => submit([outside]));
    await assert.rejects(
      rpc(socket, 'registration_sync_submit', { plan: { paths: [a], plans: [outside] } }),
    );
    assert.throws(() => call(['--sync', '-', '--apply'], {}));
    const input = [
      {
        project: { path: a },
        services: [
          patch(0, 'Web', {
            args: ['run', 'dev'],
            working_directory: 'web',
            expected_ports: [5173],
          }),
          patch(0, 'API', { args: ['run', 'start'] }),
          patch(0, 'Worker', { args: ['run', 'worker'] }),
          service('Docs'),
        ],
        review: ['Preview'],
      },
      {
        project: { path: b },
        services: [
          patch(1, 'Web', { args: ['run', 'dev'] }),
          patch(1, 'API'),
          patch(0, 'Web', { args: ['run', 'wrong-project'] }),
          { ...service('blocked'), environment: { API_TOKEN: 'test-secret-value' } },
          { ...service('Web'), expected_ports: [5555] },
        ],
      },
    ];
    const preview = submit(input);
    assert.equal(
      preview.summary.ready,
      5,
      JSON.stringify(preview.results.map((r) => [r.service, r.status, r.error])),
    );
    assert.equal(preview.summary.updated_services, 4);
    assert.equal(preview.summary.keep, 1);
    assert.equal(preview.summary.review, 1);
    assert.equal(preview.summary.blocked, 3);
    assert.equal(preview.batch_id, undefined);
    assert.ok(!JSON.stringify(preview).includes('test-secret-value'));
    assert.deepEqual(inspect(), initial);
    const [entry] = await gui('list');
    const key = { review_id: entry.review_id };
    let step = await gui('review', key);
    assert.equal(step.sync, true);
    assert.deepEqual(step.preview.results[0].preview.actions.services[0].changes.args, {
      before: ['run', 'Web'],
      after: ['run', 'dev'],
    });
    await assert.rejects(gui('step', { ...key, ticket: step.ticket, selected: [4] }));
    apply({
      project: { path: b },
      services: [{ id: patch(1, 'Web').id, args: ['run', 'manual'] }],
    });
    const statuses = [];
    while (step.pending) {
      step = await gui('step', {
        ...key,
        ticket: step.ticket,
        selected: step.started ? [] : [0, 1, 3, 5],
      });
      statuses.push(step.status);
    }
    assert.deepEqual(statuses, ['complete', 'complete', 'complete', 'failed']);
    const [alpha, beta] = inspect().results;
    assert.equal(alpha.project.category, 'Custom');
    const web = alpha.services.find((s) => s.name === 'Web');
    assert.equal(web.id, patch(0, 'Web').id);
    assert.equal(web.log_limit_kb, 2048);
    assert.deepEqual(web.environment_keys, ['MODE']);
    assert.equal(web.working_directory, path.join(a, 'web'));
    assert.deepEqual(web.expected_ports, [5173]);
    assert.deepEqual(alpha.services.find((s) => s.name === 'API').args, ['run', 'start']);
    assert.equal(
      alpha.services.find((s) => s.name === 'Worker').revision,
      patch(0, 'Worker').revision,
    );
    assert.equal(alpha.services.length, 4);
    assert.deepEqual(beta.services.find((s) => s.name === 'Web').args, ['run', 'manual']);
    assert.ok((await rpc(socket, 'list_services')).every((s) => s.current_run === null));
    assert.equal(
      submit([{ project: { path: a }, services: [patch(0, 'Web', { args: ['run', 'again'] })] }])
        .summary.blocked,
      1,
    );
    assert.equal(
      submit([
        {
          project: { path: a },
          services: [{ id: web.id, revision: web.revision, args: ['run', 'dev'] }, service('Docs')],
        },
      ]).summary.keep,
      2,
    );

    const syncPreview = (plans) => call(['--sync', '-', '--dry-run'], { paths: [a, b], plans });
    const syncInput = [
      {
        project: { path: a },
        services: [patch(0, 'Worker', { args: ['run', 'worker-cli'] }), service('Admin')],
        review: ['Unknown entry'],
      },
      {
        project: { path: b },
        services: [patch(1, 'API', { args: ['run', 'api-cli'] })],
      },
    ];
    const reviewed = (await gui('list')).map((entry) => entry.review_id);
    const before = inspect();
    const queued = syncPreview(syncInput);
    assert.equal(queued.desktop, false);
    assert.equal(queued.summary.ready, 3);
    assert.equal(queued.summary.review, 1);
    assert.ok(queued.batch_id);
    assert.deepEqual(
      (await gui('list')).map((entry) => entry.review_id),
      reviewed,
    );
    assert.deepEqual(inspect(), before);

    // A stale row is skipped while subsequent valid rows still save.
    apply({
      project: { path: a },
      services: [{ id: patch(0, 'Worker').id, args: ['run', 'manual'] }],
    });
    const applied = spawnSync(
      process.execPath,
      [SCRIPT, '--cli', CLI, '--data-dir', dataDir, '--apply', '--batch-id', queued.batch_id],
      { encoding: 'utf8' },
    );
    assert.equal(applied.status, 1, applied.stderr);
    const report = JSON.parse(applied.stdout);
    assert.equal(report.status, 'partial');
    assert.deepEqual(
      report.results.map((r) => [r.index, r.status]),
      [
        [0, 'failed'],
        [1, 'complete'],
        [3, 'complete'],
      ],
    );
    assert.throws(() => call(['--apply', '--batch-id', queued.batch_id]));
    const [updatedAlpha, updatedBeta] = inspect().results;
    assert.deepEqual(updatedAlpha.services.find(({ name }) => name === 'Worker').args, [
      'run',
      'manual',
    ]);
    assert.ok(updatedAlpha.services.some(({ name }) => name === 'Admin'));
    assert.ok(updatedAlpha.services.every(({ name }) => name !== 'Unknown entry'));
    assert.deepEqual(updatedBeta.services.find(({ name }) => name === 'API').args, [
      'run',
      'api-cli',
    ]);
    assert.ok((await rpc(socket, 'list_services')).every((s) => s.current_run === null));
    assert.equal(
      syncPreview([{ project: { path: a }, services: [service('Admin')] }]).batch_id,
      undefined,
    );
  });
});

test('AI registration fills repository and product URLs across single, sync and folder modes', async (t) => {
  if (!existsSync(CLI)) return t.skip('请先运行 pnpm build:cli');
  const { parent } = fixture(t);
  const dataDir = path.join(parent, 'data');
  mkdirSync(dataDir, { mode: 0o700 });
  const folder = path.join(parent, 'workspace');
  const makeProject = (dir) => {
    mkdirSync(path.join(dir, '.git'), { recursive: true });
    writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ scripts: { dev: 'vite' } }));
    return dir;
  };
  const one = makeProject(path.join(folder, 'one'));
  const two = makeProject(path.join(parent, 'client', 'two'));
  const three = makeProject(path.join(folder, 'three'));
  const gitRemote = (dir, url) =>
    writeFileSync(path.join(dir, '.git/config'), '[remote "origin"]\n    url = ' + url + '\n');
  const homepage = (dir, url) =>
    writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({
        scripts: { dev: 'vite' },
        homepage: url,
      }),
    );

  await withIsolatedCore(t, dataDir, async (socket) => {
    const invoke = (args, input) => {
      const result = spawnSync(
        process.execPath,
        [SCRIPT, '--cli', CLI, '--data-dir', dataDir, ...args],
        {
          input: input === undefined ? undefined : JSON.stringify(input),
          encoding: 'utf8',
        },
      );
      assert.equal(result.status, 0, result.stderr);
      return JSON.parse(result.stdout);
    };
    const inspect = (dir) => invoke(['--inspect', dir]);
    const preview = (input) => invoke(['--plan', '-', '--dry-run'], input);
    const apply = (plan) => invoke(['--apply', '--plan-id', plan.plan_id]);
    const sync = (plans) => invoke(['--sync', '-', '--dry-run'], { paths: [one, two], plans });
    const applyBatch = (plan) => invoke(['--apply', '--batch-id', plan.batch_id]);
    const repo = 'https://github.com/example/one';
    const publicSite = 'https://one.example.org';
    gitRemote(one, 'https://fixturecredential@github.com/example/one.git?token=fixturecredential');
    homepage(one, repo + '#readme');
    const inspection = inspect(one);
    assert.equal(inspection.project, null);
    assert.deepEqual(inspection.link_suggestions, { repo_url: repo });
    assert.ok(!JSON.stringify(inspection).includes('fixturecredential'));
    const first = preview({ project: { path: one }, links: { homepage_url: publicSite } });
    assert.equal(first.actions.project.changes.repo_url.after, repo);
    assert.equal(first.actions.project.changes.homepage_url.after, publicSite);
    assert.equal(inspect(one).project, null);
    assert.equal(apply(first).status, 'complete');
    const saved = inspect(one).project;
    assert.equal(saved.repo_url, repo);
    assert.equal(saved.homepage_url, publicSite);
    await rpc(socket, 'edit_project_links', {
      edit: {
        id: saved.id,
        name: saved.name,
        default_ide: 'VSCODE',
        category: '个人',
        is_favorite: true,
        repo_url: '',
      },
    });

    assert.equal(apply(preview({ project: { path: two } })).status, 'complete');
    homepage(two, 'https://two.example.org');
    gitRemote(two, 'git@github.com:example/two.git');
    assert.deepEqual(inspect(one).link_suggestions, {});
    const plans = [
      {
        project: { path: one },
        links: { repo_url: repo, homepage_url: 'https://ignored.example.org' },
        services: [],
      },
      {
        project: { path: two },
        links: {},
        services: [{ name: 'Web', runtime_type: 'NODE', executable: 'npm', args: ['run', 'dev'] }],
      },
    ];
    const batch = sync(plans);
    assert.equal(batch.summary.ready, 2);
    assert.equal(batch.summary.new_services, 1);
    assert.equal(batch.summary.link_projects, 1);
    assert.deepEqual(
      batch.results.map((r) => [r.kind ?? 'service', r.status]),
      [
        ['links', 'keep'],
        ['service', 'ready'],
        ['links', 'ready'],
      ],
    );
    assert.equal(inspect(two).project.repo_url, null);
    assert.equal(applyBatch(batch).status, 'complete');
    assert.equal(inspect(one).project.repo_url, null);
    assert.equal(inspect(one).project.homepage_url, publicSite);
    assert.equal(inspect(one).project.category, '个人');
    assert.equal(inspect(two).project.repo_url, 'https://github.com/example/two');
    assert.equal(inspect(two).project.homepage_url, 'https://two.example.org');
    assert.equal(sync(plans).batch_id, undefined);

    assert.equal(apply(preview({ project: { path: three } })).status, 'complete');
    homepage(three, 'https://three.example.org');
    const folderBatch = invoke(['--batch', '-', '--dry-run'], {
      root: folder,
      plans: [{ project: { path: three }, links: {} }],
    });
    assert.equal(folderBatch.summary.ready, 1);
    assert.equal(folderBatch.summary.new_services, 0);
    assert.equal(applyBatch(folderBatch).status, 'complete');
    assert.equal(inspect(three).project.homepage_url, 'https://three.example.org');

    const local = makeProject(path.join(folder, 'local-only'));
    homepage(local, 'http://localhost:1420');
    assert.deepEqual(inspect(local).link_suggestions, {});
    const localPlan = preview({ project: { path: local }, links: {} });
    assert.equal(apply(localPlan).project.homepage_url, null);
    gitRemote(three, 'git@github.com:example/old.git');
    const stale = preview({ project: { path: three }, links: {} });
    assert.equal(stale.actions.project.changes.repo_url.after, 'https://github.com/example/old');
    gitRemote(three, 'git@github.com:example/new.git');
    const staleApply = spawnSync(
      process.execPath,
      [SCRIPT, '--cli', CLI, '--data-dir', dataDir, '--apply', '--plan-id', stale.plan_id],
      { encoding: 'utf8' },
    );
    assert.notEqual(staleApply.status, 0);
    assert.match(staleApply.stderr, /配置已变化/);

    const unsafe = spawnSync(
      process.execPath,
      [SCRIPT, '--cli', CLI, '--data-dir', dataDir, '--plan', '-', '--dry-run'],
      {
        input: JSON.stringify({
          project: { path: three },
          links: { repo_url: 'https://fixtureuser:fixturepass@github.com/example/three' },
        }),
        encoding: 'utf8',
      },
    );
    assert.notEqual(unsafe.status, 0);
    assert.ok(!unsafe.stderr.includes('fixturepass'));
    await assert.rejects(
      rpc(socket, 'registration_preview', {
        plan: {
          project: { path: three },
          links: { repo_url: 'https://example.org/?access_token=fixturecredential' },
        },
      }),
      /令牌/,
    );
    assert.equal(inspect(three).project.repo_url, null);
    assert.ok((await rpc(socket, 'list_services')).every((s) => s.current_run === null));
  });
});
