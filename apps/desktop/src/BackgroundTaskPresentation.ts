import { t } from './i18n';

export const sources = {
  user: '用户代理',
  shared: '共享代理',
  daemon: '系统守护任务',
  cron: '用户 Cron',
};
export type Source = keyof typeof sources;
const issueNames = {
  unreadable: '配置无法读取',
  invalid: '配置格式异常',
  invalid_schedule: '周期无法解析',
  missing_directory: '工作目录不存在',
  missing_executable: '执行文件不存在',
  missing_script: '脚本不存在',
  exit: '上次退出异常',
  duplicate: '任务标识重复',
};
type Issue = keyof typeof issueNames;
type Trigger =
  | { kind: 'calendar'; expression: string; next: number | null }
  | { kind: 'interval'; seconds: number }
  | { kind: 'keep_alive'; conditional: boolean }
  | { kind: 'load' | 'reboot' | 'event' | 'other' };
export type BackgroundTask = {
  source: Source;
  name: string;
  file: string | null;
  line: number | null;
  command: string | null;
  cwd: string | null;
  project_id: string | null;
  project_name: string | null;
  triggers: Trigger[];
  loaded: boolean | null;
  pid: number | null;
  exit_code: number | null;
  issues: Issue[];
};
export type Inventory = {
  tasks: BackgroundTask[];
  incomplete: Source[];
  status_unavailable: boolean;
};
export const filters = {
  all: '全部',
  scheduled: '定时',
  persistent: '常驻',
  load: '加载时',
  other: '其他',
  attention: '需关注',
};
export type Filter = keyof typeof filters;

export function taskLocation(task: BackgroundTask) {
  if (task.source === 'cron') return t('crontab -l · 第 {{0}} 行', [task.line]);
  const roots = {
    user: '~/Library/LaunchAgents',
    shared: '/Library/LaunchAgents',
    daemon: '/Library/LaunchDaemons',
  };
  return roots[task.source] + '/' + task.file;
}
export function issueName(issue: Issue, task: BackgroundTask) {
  if (issue === 'exit' && task.exit_code !== null) {
    return task.exit_code < 0
      ? t('上次收到信号 {{0}}', [-task.exit_code])
      : t('上次退出码 {{0}}', [task.exit_code]);
  }
  return t(issueNames[issue]);
}
export function taskState(task: BackgroundTask) {
  if (task.pid) return t('运行中');
  if (task.loaded === true) return t('已加载');
  if (task.loaded === false) return t('当前会话未加载');
  if (task.source === 'cron' || task.source === 'daemon') return t('仅配置');
  return t('状态未知');
}
function calendarLabel(expression: string) {
  const [minute, hour, day, month, week] = expression.toLowerCase().split(' ');
  const daily = day === '*' && month === '*' && week === '*';
  const numeric = (s: string) => /^\d+$/.test(s);
  if (hour === '*' && daily) {
    if (minute === '*') return t('每分钟');
    if (minute === '*/1') return t('每分钟');
    if (/^\*\/\d+$/.test(minute) && 60 % Number(minute.slice(2)) === 0)
      return t('每 {{0}} 分钟', [minute.slice(2)]);
    if (numeric(minute))
      return Number(minute) === 0 ? t('每小时') : t('每小时第 {{0}} 分钟', [Number(minute)]);
  }
  if (numeric(hour) && numeric(minute)) {
    const time = hour.padStart(2, '0') + ':' + minute.padStart(2, '0');
    if (daily) return t('每天 {{0}}', [time]);
    if (week === '*' && numeric(day)) {
      if (month === '*') return t('每月 {{0}} 日 {{1}}', [day, time]);
      if (numeric(month)) return t('每年 {{0}} 月 {{1}} 日 {{2}}', [month, day, time]);
    }
    if (day === '*' && month === '*') {
      if (['1-5', 'mon-fri', '1,2,3,4,5'].includes(week)) return t('周一至周五 {{0}}', [time]);
      if (['0,6', '6,0', '6,7', 'sat,sun'].includes(week)) return t('周末 {{0}}', [time]);
      const i = numeric(week)
        ? Number(week) % 7
        : ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(week);
      if (i >= 0)
        return (
          t(['每周日', '每周一', '每周二', '每周三', '每周四', '每周五', '每周六'][i]) + ' ' + time
        );
    }
  }
  return expression;
}
export function triggerLabel(trigger: Trigger, source: Source) {
  switch (trigger.kind) {
    case 'calendar':
      return calendarLabel(trigger.expression);
    case 'interval': {
      const n = trigger.seconds;
      if (n % 3600 === 0) return n === 3600 ? t('每小时') : t('每 {{0}} 小时', [n / 3600]);
      if (n % 60 === 0) return n === 60 ? t('每分钟') : t('每 {{0}} 分钟', [n / 60]);
      return t('每 {{0}} 秒', [n]);
    }
    case 'keep_alive':
      return t(trigger.conditional ? '条件常驻' : '常驻');
    case 'load':
      return t(source === 'daemon' ? '守护任务加载时' : '加载时（通常在登录时）');
    case 'reboot':
      return t('Cron 启动时');
    case 'event':
      return t('事件触发');
    case 'other':
      return t('其他触发方式');
  }
}
export function taskMatches(task: BackgroundTask, filter: Filter, query: string) {
  const hasTrigger = task.triggers.some(({ kind }) => {
    switch (filter) {
      case 'scheduled':
        return kind === 'calendar' || kind === 'interval';
      case 'persistent':
        return kind === 'keep_alive';
      case 'load':
        return kind === 'load' || kind === 'reboot';
      case 'other':
        return kind === 'event' || kind === 'other';
      default:
        return false;
    }
  });
  if (filter === 'attention' && task.issues.length === 0) return false;
  if (filter !== 'all' && filter !== 'attention' && !hasTrigger) return false;
  if (!query.trim()) return true;
  const text = [
    task.name,
    task.command,
    task.cwd,
    task.project_name,
    taskLocation(task),
    t(sources[task.source]),
    taskState(task),
    task.pid,
    ...task.issues.map((i) => issueName(i, task)),
    ...task.triggers.flatMap((item) => [
      triggerLabel(item, task.source),
      item.kind === 'calendar' ? item.expression : '',
    ]),
  ]
    .join(' ')
    .toLowerCase();
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((term) => text.includes(term));
}
