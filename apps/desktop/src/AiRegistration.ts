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
    '首次接入',
    '用 devnook-register 接入当前项目，核实启动命令、工作目录和端口，整理本地服务、启动方案与页面。',
  ],
  [
    '补全服务',
    '用 devnook-register 对照当前项目和已有配置，只补充漏掉的本地服务，保留所有已有条目。',
  ],
  [
    '修复启动',
    '用 devnook-register 排查当前项目无法启动的服务。核实目标，按已有 ID 只修正错误字段，不新建服务。',
  ],
  [
    '同步配置',
    '用 devnook-register 核对当前项目与已保存的配置，补全遗漏并修正有依据的错误。失效项只提示，不删除。',
  ],
  [
    '批量接入',
    '用 devnook-register 批量接入 {{0}} 下的项目。只读扫描，分组核实服务的启动命令、工作目录和端口。只新增项目和缺失的服务，保留已有配置。',
  ],
  [
    '多项目同步',
    '用 devnook-register 仅同步这些已登记项目 {{0}}。用 --inspect-projects - 逐个盘点，不扫描父目录。核实启动命令、工作目录和端口，补充遗漏服务，已有服务按 ID 和版本仅修正错误字段。',
  ],
] as const;
export function scenarioPrompt(index: number, cli: string, root = '', paths: string[] = []) {
  const sync = scenarios[index][0] === '多项目同步';
  if (sync && !paths.length) return '';
  const batch = scenarios[index][0] === '批量接入';
  if (batch && !root) return '';
  const text = t(scenarios[index][1], [JSON.stringify(sync ? paths : root)]);
  return [
    text,
    sync
      ? t(
          '保留个人偏好。用 --sync - --dry-run 核对差异，再用 --apply --batch-id 保存本次核实的变更。请直接保存并回读，报告跳过与失败项。不要执行项目命令或启停服务。',
        )
      : batch
        ? t(
            '用 --batch - --dry-run 核对批次，再用 --apply --batch-id 保存本次核实的新增项并回读。报告保留、跳过与失败项。不要执行项目命令或启停服务。',
          )
        : t(
            '先只读核实并预检差异，再用 --apply --plan-id 直接保存有依据的变更并回读。报告跳过与失败项。不要执行项目命令或启停服务。',
          ),
    cli ? t('本次调用 Skill 脚本请使用 {{0}}。', ['--cli ' + JSON.stringify(cli)]) : '',
    index !== 2
      ? t('补齐空白的代码仓库和成品主页。核实本地证据，有把握才保存，保留用户已有设置。')
      : '',
  ]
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
