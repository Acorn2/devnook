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
const { issueName, taskMatches, taskLocation, taskState, triggerLabel } = await import(
  dataUrl(
    compile(await load('BackgroundTaskPresentation.ts')).replace(
      /from ['"]\.\/i18n['"]/,
      `from ${JSON.stringify(i18nUrl)}`,
    ),
  )
);

const task = {
  source: 'user',
  name: 'local.tools.cleanup',
  project_name: 'Meridian',
  file: 'cleanup.plist',
  command: 'python3 clean.py …',
  cwd: '/Projects/Meridian',
  line: null,
  pid: null,
  loaded: true,
  exit_code: 2,
  issues: ['exit'],
  triggers: [{ kind: 'calendar', expression: '0 8 * * 1-5' }, { kind: 'load' }],
};
test('all trigger filters and search terms work on the same task', () => {
  initializeLanguage('zh-CN');
  assert.equal(taskMatches(task, 'load', 'meridian 08:00'), true);
  assert.equal(taskMatches(task, 'scheduled', '用户代理 clean.py'), true);
  assert.equal(taskMatches(task, 'attention', '~/Library/LaunchAgents'), true);
  assert.equal(taskMatches(task, 'persistent', ''), false);
  assert.equal(taskMatches(task, 'other', ''), false);
  assert.equal(taskMatches(task, 'all', 'tools missing'), false);
  assert.equal(taskMatches({ ...task, issues: [] }, 'attention', ''), false);
});
test('localizes wall clocks, intervals and preserves complex expressions', () => {
  initializeLanguage('zh-CN');
  assert.equal(triggerLabel(task.triggers[0], 'cron'), '周一至周五 08:00');
  assert.equal(triggerLabel({ kind: 'interval', seconds: 900 }, 'user'), '每 15 分钟');
  assert.equal(
    triggerLabel({ kind: 'calendar', expression: '*/7 * * * *' }, 'cron'),
    '*/7 * * * *',
  );
  initializeLanguage('en-US');
  assert.equal(triggerLabel(task.triggers[0], 'user'), 'Mon–Fri at 08:00');
  assert.equal(
    triggerLabel({ kind: 'calendar', expression: '5 9 * * 7' }, 'user'),
    'Sundays 09:05',
  );
  assert.equal(triggerLabel({ kind: 'interval', seconds: 3600 }, 'daemon'), 'Hourly');
  assert.equal(taskLocation({ ...task, source: 'cron', line: 7 }), 'crontab -l · line 7');
});
test('unknown, configured, loaded and running remain distinct', () => {
  initializeLanguage('en-US');
  assert.equal(taskState(task), 'Loaded');
  assert.equal(taskState({ ...task, pid: 2 }), 'Running');
  assert.equal(taskState({ ...task, loaded: null }), 'Status unknown');
  assert.equal(taskState({ ...task, loaded: null, source: 'daemon' }), 'Config only');
  assert.equal(issueName('exit', task), 'Last exit code 2');
  assert.equal(issueName('exit', { exit_code: -9 }), 'Last signal 9');
});
