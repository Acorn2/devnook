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
const { scenarioPrompt, scenarios, installAction, reviewRows } = await import(
  dataUrl(
    compile(await load('AiRegistration.ts')).replace(
      /from ['"]\.\/i18n['"]/,
      `from ${JSON.stringify(i18nUrl)}`,
    ),
  )
);

test('installation controls leave linked, unknown and newer installations alone', () => {
  initializeLanguage('zh-CN');
  for (const state of ['missing', 'outdated', 'modified', 'ready', 'blocked', 'newer']) {
    assert.equal(installAction({ state, linked: true }), null);
    assert.equal(
      Boolean(installAction({ state, linked: false })),
      ['missing', 'outdated', 'modified'].includes(state),
    );
  }
});
test('single-project prompts delegate verified saves and preserve the CLI path', () => {
  for (const language of ['zh-CN', 'en-US']) {
    initializeLanguage(language);
    const cli = '/Local Apps/DevNook';
    const prompts = scenarios.slice(0, 4).map((_, i) => scenarioPrompt(i, cli));
    assert.equal(new Set(prompts).size, 4);
    for (const text of prompts) {
      assert.ok(text.includes('--cli "/Local Apps/DevNook"'));
      assert.ok(text.includes('devnook-register'));
      assert.match(text, /--apply --plan-id/);
      assert.match(text, language === 'zh-CN' ? /直接保存/ : /save verified changes directly/);
      assert.doesNotMatch(text, /桌面确认保存|I will confirm/);
    }
    assert.ok(!scenarioPrompt(0, '').includes('--cli'));
  }
});
test('review shows both argument lists, resolves references and exposes only environment keys', () => {
  const base = { name: 'Example', action: 'keep', changes: {} };
  const review = {
    plan_summary: {
      services: [
        {
          id: 'new:0',
          name: 'API',
          executable: 'python3',
          args: ['my app.py'],
          working_directory: '/Project',
        },
      ],
    },
    actions: {
      project: base,
      services: [
        {
          ...base,
          name: 'API',
          action: 'update',
          changes: {
            args: { before: ['old.py'], after: ['my app.py'] },
            environment: {
              changed_keys: ['MODE'],
              before: { MODE: 'hidden-old' },
              after: { MODE: 'hidden-new' },
            },
          },
        },
      ],
      workspaces: [{ ...base, action: 'create', changes: { service_ids: { after: ['new:0'] } } }],
      pages: [],
    },
  };
  for (const language of ['zh-CN', 'en-US']) {
    initializeLanguage(language);
    const rows = reviewRows(review);
    assert.equal(rows[1].launch.command, 'python3 "my app.py"');
    assert.equal(rows[1].fields[0].before, '"old.py"');
    assert.equal(rows[1].fields[0].after, '"my app.py"');
    assert.equal(rows[1].fields[1].after, 'MODE');
    assert.equal(rows[2].fields[0].after, 'API');
    assert.ok(!JSON.stringify(rows).includes('hidden-'));
    if (language === 'en-US') assert.doesNotMatch(JSON.stringify(rows), /\p{Script=Han}/u);
  }
});

test('folder prompts authorize saving only within the selected directory', () => {
  for (const language of ['zh-CN', 'en-US']) {
    initializeLanguage(language);
    const index = scenarios.findIndex(([name]) => name === '批量接入');
    const root = '/Work/Projects "local"';
    assert.equal(scenarioPrompt(index, '/bin/devnook'), '');
    const prompt = scenarioPrompt(index, '/bin/devnook', root);
    assert.ok(prompt.includes(JSON.stringify(root)));
    assert.ok(prompt.includes('--cli "/bin/devnook"'));
    assert.match(prompt, /--batch - --dry-run/);
    assert.match(prompt, /--apply --batch-id/);
    assert.doesNotMatch(prompt, /--desktop|本次对话中确认/);
    assert.ok(!scenarioPrompt(0, '', root).includes(root));
  }
});

test('sync prompt delegates saving for selected projects without scanning their parents', () => {
  for (const language of ['zh-CN', 'en-US']) {
    initializeLanguage(language);
    const index = scenarios.findIndex(([name]) => name === '多项目同步');
    const dirs = ['/Projects/A "local"', '/Clients/B'];
    assert.equal(scenarioPrompt(index, '', '/other'), '');
    const text = scenarioPrompt(index, '/Local Apps/DevNook', '/other', dirs);
    assert.ok(text.includes(JSON.stringify(dirs)));
    assert.ok(text.includes('--cli "/Local Apps/DevNook"'));
    assert.match(text, /--inspect-projects -/);
    assert.match(text, /--sync - --dry-run/);
    assert.match(text, /--apply --batch-id/);
    assert.doesNotMatch(text, /--scan|--desktop|\/other/);
    assert.match(
      text,
      language === 'zh-CN'
        ? /补齐空白的代码仓库和成品主页/
        : /Fill missing repository and product URLs/,
    );
    assert.ok(!scenarioPrompt(0, '', '', dirs).includes(dirs[1]));
    assert.doesNotMatch(
      scenarioPrompt(2, ''),
      /补齐空白的代码仓库和成品主页|Fill missing repository and product URLs/,
    );
  }
});
