import { t } from './i18n';

export type SkillStatus = {
  target: 'agents' | 'codex' | 'claude';
  state: 'missing' | 'ready' | 'outdated' | 'modified' | 'newer' | 'blocked';
  linked: boolean;
  version: string | null;
  bundled: string;
  fingerprint: string;
  backup: string | null;
};

export function installAction(item: SkillStatus) {
  if (item.linked) return null;
  switch (item.state) {
    case 'missing':
      return t('安装');
    case 'outdated':
      return t('更新');
    case 'modified':
      return t('修复安装');
    default:
      return null;
  }
}

export const scenarios = [
  [
    '当前项目',
    '用 devnook-register 核对并同步当前项目的本地服务、启动方案、快捷页面及空白的仓库/主页链接。直接保存有依据的变更，不执行项目命令、不启停服务。',
  ],
  [
    '批量接入',
    '用 devnook-register 批量接入 {{0}} 下的项目，只补缺失项并保留已有配置。直接保存，不执行项目命令、不启停服务。',
  ],
  [
    '多项目同步',
    '用 devnook-register 仅同步以下已登记项目（不扫描父目录）：{{0}}。直接保存有依据的变更，不执行项目命令、不启停服务。',
  ],
] as const;
export function scenarioPrompt(index: number, cli: string, root = '', paths: string[] = []) {
  const scenario = scenarios[index];
  if (!scenario) return '';
  const sync = scenario[0] === '多项目同步';
  if (sync && !paths.length) return '';
  const batch = scenario[0] === '批量接入';
  if (batch && !root) return '';
  const text = t(scenario[1], [JSON.stringify(sync ? paths : root)]);
  return [text, cli ? t('使用 {{0}}。', ['--cli ' + JSON.stringify(cli)]) : '']
    .filter(Boolean)
    .join('\n');
}

export type Pending = {
  review_id: string;
  name: string;
  path: string;
  services: number;
  remaining: number;
};
type Action = {
  name: string;
  action: 'create' | 'update' | 'keep';
  changes: Record<string, { before?: unknown; after?: unknown; changed_keys?: string[] }>;
};
export type Warning = { service: string; secret_keys: string[] };
export type Review = {
  review_id: string;
  ticket: string;
  remaining: number;
  plan_summary: {
    project: { name: string; path: string };
    services: {
      id: string;
      name: string;
      working_directory: string;
      executable: string;
      args: string[] | string;
    }[];
  };
  actions: { project: Action; services: Action[]; workspaces: Action[]; pages: Action[] };
  warnings: Warning[];
};
type Step = {
  kind: 'project' | 'services' | 'workspaces' | 'pages' | 'verify';
  name: string;
  action: Action['action'];
};
export type Outcome = {
  status: 'complete' | 'partial' | 'failed';
  completed: Step[];
  remaining: Step[];
  failed_step?: Step | { kind: 'verify'; name?: never };
  warnings: Warning[];
  error?: string;
};
export const kinds = {
  project: '项目',
  services: '服务',
  workspaces: '启动方案',
  pages: '快捷页面',
  verify: '回读核验',
};
export const operations = { create: '新增', update: '更新', keep: '保留' };
const fields: Record<string, string> = {
  path: '项目目录',
  name: '名称',
  category: '分类',
  project_type: '项目类型',
  frameworks: '框架',
  repo_url: '代码仓库地址',
  homepage_url: '成品 / 主页地址',
  runtime_type: '运行类型',
  executable: '可执行文件',
  args: '启动参数',
  shell_mode: 'Shell 模式',
  working_directory: '工作目录',
  expected_ports: '预期端口',
  environment: '环境变量',
  environment_keys: '环境变量名',
  secret_keys: '密钥名称',
  dependencies: '依赖服务',
  readiness: '就绪检测',
  stop_grace_seconds: '停止宽限（秒）',
  log_limit_kb: '日志上限（KiB）',
  description: '说明',
  service_ids: '入口服务',
  service_id: '关联服务',
  relative_path: '相对路径',
  kind: '页面类型',
};
export function reviewRows(review: Pick<Review, 'actions' | 'plan_summary' | 'warnings'>) {
  const names = new Map(review.plan_summary.services.map((s) => [s.id, s.name]));
  const display = (key: string, value: unknown): string => {
    if (value == null || value === '') return '—';
    if (typeof value === 'boolean') return t(value ? '是' : '否');
    if (Array.isArray(value)) {
      if (!value.length) return '—';
      if (key === 'args') return value.map((v) => JSON.stringify(v)).join(' ');
      return value.map((v) => display(key, v)).join(', ');
    }
    if (['service_id', 'service_ids', 'dependencies'].includes(key))
      return names.get(String(value)) ?? String(value);
    if (key === 'readiness' && typeof value === 'object') {
      const r = value as Record<string, unknown>;
      return [
        r.kind,
        r.port,
        r.url,
        r.phrase,
        r.timeout_seconds != null ? t('超时 {{0}} 秒', [r.timeout_seconds]) : '',
        r.interval_ms != null ? t('间隔 {{0}} ms', [r.interval_ms]) : '',
        r.grace_ms != null ? t('宽限 {{0}} ms', [r.grace_ms]) : '',
      ]
        .filter(Boolean)
        .join(' · ');
    }
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
  };
  const { project, ...rest } = review.actions;
  function launch(index: number) {
    const service = review.plan_summary.services[index];
    if (!service?.executable) return null;
    const args = Array.isArray(service.args)
      ? service.args.map((a) => JSON.stringify(a)).join(' ')
      : service.args;
    return {
      dir: service.working_directory,
      command: [service.executable, args].filter(Boolean).join(' '),
    };
  }
  return (['project', 'services', 'workspaces', 'pages'] as const).flatMap((kind) =>
    (kind === 'project' ? [project] : rest[kind]).map((a, index) => ({
      launch: kind === 'services' && a.action === 'update' ? launch(index) : null,
      kind,
      name: a.name,
      action: a.action,
      fields: Object.entries(a.changes).flatMap(([key, v]) => {
        if (key === 'environment')
          return [
            { label: t('变更的变量名'), before: null, after: (v.changed_keys ?? []).join(', ') },
          ];
        const after = display(key, v.after);
        if (
          a.action === 'create' &&
          (after === '—' ||
            v.after === false ||
            (key === 'stop_grace_seconds' && v.after === 5) ||
            (key === 'log_limit_kb' && v.after === 1024))
        )
          return [];
        return [
          {
            label: t(fields[key] || key),
            before: a.action === 'create' ? null : display(key, v.before),
            after,
          },
        ];
      }),
    })),
  );
}
