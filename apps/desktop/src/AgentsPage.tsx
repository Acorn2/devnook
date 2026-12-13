import { t } from './i18n';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpCircle,
  Blocks,
  CircleCheck,
  CircleAlert,
  Copy,
  Download,
  Link2,
  RefreshCw,
  Sparkles,
  SquareTerminal,
  Sun,
  Wrench,
} from 'lucide-react';
import { open } from '@tauri-apps/plugin-dialog';
import { call } from './api';
import type { Project } from './types';
import { installAction, scenarioPrompt, scenarios, type SkillStatus } from './AiRegistration';
import BatchInbox from './BatchInbox';
import RegistrationInbox from './RegistrationInbox';
import './ai-integration.css';

type IntegrationProps = {
  report: (e: unknown) => void;
  notify: (text: string) => void;
  visible: boolean;
  saved: () => void;
};
const clients = {
  codex: { name: 'Codex', folder: '.codex', Icon: SquareTerminal },
  claude: { name: 'Claude Code', folder: '.claude', Icon: Sun },
  agents: { name: '通用 / Antigravity', folder: '.agents', Icon: Blocks },
};
const labels = {
  ready: '已安装',
  missing: '未安装',
  outdated: '可更新',
  newer: '版本较新',
  modified: '文件有改动',
  blocked: '目录受保护',
};
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function SkillInstaller({ reload }: { reload: () => void }) {
  const [items, setItems] = useState<SkillStatus[]>([]);
  const [busy, setBusy] = useState(true);
  const [active, setActive] = useState<SkillStatus | null>(null);
  const [last, setLast] = useState<SkillStatus | null>(null);
  const [error, setError] = useState('');
  const sequence = useRef(0);
  const check = useCallback(async () => {
    const id = ++sequence.current;
    setBusy(true);
    setActive(null);
    setLast(null);
    setError('');
    try {
      const values = await call<SkillStatus[]>('skill_status');
      if (id === sequence.current) setItems(values);
    } catch (e) {
      if (id === sequence.current) {
        setItems([]);
        setError(message(e));
      }
    } finally {
      if (id === sequence.current) setBusy(false);
    }
  }, []);
  useEffect(() => {
    void check();
    return () => {
      sequence.current++;
    };
  }, [check]);
  async function install(item: SkillStatus) {
    setBusy(true);
    setError('');
    setLast(null);
    try {
      const result = await call<SkillStatus>('install_skill', {
        target: item.target,
        fingerprint: item.fingerprint,
      });
      setItems((values) => values.map((v) => (v.target === result.target ? result : v)));
      if (result.state === 'ready') setLast(result);
      else setError('安装后核验失败，请重新检测');
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
      setActive(null);
    }
  }
  return (
    <section className="ai-pane">
      <div className="ai-head">
        <h2>devnook-register</h2>
        {items[0] && <span className="ai-version">{t('内置 v{{0}}', [items[0].bundled])}</span>}
        <button
          className="button secondary small ai-end"
          disabled={busy}
          onClick={() => {
            void check();
            reload();
          }}
        >
          <RefreshCw size={13} />
          {t('重新检测')}
        </button>
      </div>
      {busy && !items.length && <p role="status">{t('正在检查本机目录…')}</p>}
      {items.map((item) => {
        const { Icon, name, folder } = clients[item.target];
        const action = installAction(item);
        return (
          <div key={item.target} className="ai-client-block">
            <div className="ai-client">
              <span className={'ai-logo ' + item.target}>
                <Icon size={18} />
              </span>
              <div className="ai-identity">
                <strong>{t(name)}</strong>
                <code>~/{folder}/skills/devnook-register</code>
              </div>
              <div className="ai-client-actions">
                <span
                  className={
                    'ai-status ' +
                    (item.state === 'ready' ? 'ok' : item.state === 'missing' ? '' : 'warn')
                  }
                >
                  {item.state === 'ready' ? (
                    <CircleCheck size={14} />
                  ) : item.state !== 'missing' ? (
                    <CircleAlert size={14} />
                  ) : null}
                  {t(labels[item.state])}
                  {item.version ? ' v' + item.version : ''}
                </span>
                {item.linked ? (
                  <span className="ai-linked">
                    <Link2 size={13} />
                    {t('链接管理')}
                  </span>
                ) : (
                  action && (
                    <button
                      disabled={busy}
                      className="button small secondary"
                      onClick={() => {
                        if (item.state === 'missing') void install(item);
                        else setActive(item);
                      }}
                    >
                      {item.state === 'missing' ? (
                        <Download size={14} />
                      ) : item.state === 'modified' ? (
                        <Wrench size={14} />
                      ) : (
                        <ArrowUpCircle size={14} />
                      )}
                      {action}
                    </button>
                  )
                )}
              </div>
            </div>
            {active?.target === item.target && (
              <div className="ai-update">
                <p>
                  {t('将备份整个原目录，再换成内置 v{{0}}。本地改动只保留在备份中。', [
                    item.bundled,
                  ])}
                </p>
                <button
                  className="button secondary small"
                  disabled={busy}
                  onClick={() => setActive(null)}
                >
                  {t('取消')}
                </button>
                <button
                  className="button primary small"
                  disabled={busy}
                  onClick={() => void install(item)}
                >
                  {t('备份并更新')}
                </button>
              </div>
            )}
            {item.linked && item.state !== 'ready' && (
              <p className="warn">{t('请在链接源目录更新，DevNook 不会覆盖链接。')}</p>
            )}
            {item.state === 'blocked' && (
              <p className="warn">{t('目录不可访问或内容无法识别，请检查后重新检测。')}</p>
            )}
            {item.state === 'newer' && <p>{t('本机版本较新，兼容性待核对。不会降级。')}</p>}
          </div>
        );
      })}
      {error && (
        <p role="alert" className="ai-error">
          {t(error)}
        </p>
      )}
      {last && (
        <p className="ok" role="status">
          {t('已为 {{0}} 安装。请在助手中新开会话加载 Skill。', [t(clients[last.target].name)])}{' '}
          {last.backup && t('旧版备份在 {{0}}', [last.backup])}
        </p>
      )}
      <p className="ai-note">{t('仅检查本机文件。AI 助手需能使用 Node.js 20 或更高版本。')}</p>
    </section>
  );
}

function PromptComposer({ notify, report }: Pick<IntegrationProps, 'notify' | 'report'>) {
  const [index, select] = useState(0);
  const [cli, setCli] = useState('');
  useEffect(() => {
    void call<string>('cli_executable_path')
      .then(setCli)
      .catch(() => setCli(''));
  }, []);
  const [root, setRoot] = useState('');
  const batch = scenarios[index][0] === '批量接入';
  const sync = scenarios[index][0] === '多项目同步';
  const [projects, setProjects] = useState<Project[]>([]);
  const [paths, setPaths] = useState<string[]>([]);
  const [query, filter] = useState('');
  const [loading, setLoading] = useState(false);
  const [lookupError, setLookupError] = useState('');
  useEffect(() => {
    if (!sync) return;
    let disposed = false;
    setLoading(true);
    setLookupError('');
    void call<Project[]>('list_projects')
      .then((values) => {
        if (disposed) return;
        setProjects(values);
        const known = new Set(values.map((p) => p.canonical_path));
        setPaths((old) => old.filter((dir) => known.has(dir)));
      })
      .catch((e) => {
        if (!disposed) setLookupError(message(e));
      })
      .finally(() => {
        if (!disposed) setLoading(false);
      });
    return () => {
      disposed = true;
    };
  }, [sync]);
  const matches = sync
    ? projects.filter((p) =>
        (p.name + ' ' + p.canonical_path).toLowerCase().includes(query.trim().toLowerCase()),
      )
    : [];
  const text = scenarioPrompt(index, cli, root, paths);
  async function chooseRoot() {
    try {
      const path = await open({ directory: true, multiple: false });
      if (typeof path === 'string') setRoot(path);
    } catch (e) {
      report(e);
    }
  }
  async function copy() {
    try {
      if (!navigator.clipboard) throw new Error(t('当前窗口无法访问剪贴板，请手动选择文本复制。'));
      await navigator.clipboard.writeText(text);
      notify(
        sync
          ? t('同步指令已复制，请发给助手，再回到这里勾选服务。')
          : batch
            ? t('指令已复制，请发给助手，再回到这里勾选项目。')
            : t('指令已复制，请在目标项目的 AI 会话中发送。'),
      );
    } catch (e) {
      report(e);
    }
  }
  return (
    <section className="ai-pane ai-prompts">
      <div className="ai-head">
        <Sparkles size={17} />
        <h2>{t('项目指令')}</h2>
        <button
          className="button primary small ai-end"
          disabled={!text || (sync && (loading || !!lookupError))}
          onClick={() => void copy()}
        >
          <Copy size={14} />
          {t('复制指令')}
        </button>
      </div>
      <div role="group" className="segmented-control" aria-label={t('选择接入场景')}>
        {scenarios.map(([name], i) => (
          <button type="button" key={name} aria-pressed={index === i} onClick={() => select(i)}>
            {t(name)}
          </button>
        ))}
      </div>
      {sync && (
        <div className="sync-projects">
          <div className="batch-tools">
            <input
              type="search"
              value={query}
              placeholder={t('搜索项目名称或路径')}
              aria-label={t('搜索项目名称或路径')}
              onChange={(e) => filter(e.target.value)}
            />
            <span>{t('已选 {{0}} 个项目', [paths.length])}</span>
            <button
              type="button"
              className="button secondary small"
              disabled={!paths.length}
              onClick={() => setPaths([])}
            >
              {t('清空选择')}
            </button>
          </div>
          {loading ? (
            <p>{t('正在读取项目…')}</p>
          ) : lookupError ? (
            <p className="ai-error" role="alert">
              {t(lookupError)}
            </p>
          ) : (
            <div className="batch-list">
              {matches.map((project) => {
                const dir = project.canonical_path;
                return (
                  <label key={project.id} className="batch-project batch-line">
                    <input
                      type="checkbox"
                      checked={paths.includes(dir)}
                      onChange={(e) =>
                        setPaths(
                          e.target.checked ? [...paths, dir] : paths.filter((p) => p !== dir),
                        )
                      }
                    />
                    <span>
                      <strong>{project.name}</strong>
                      <code>{dir}</code>
                    </span>
                  </label>
                );
              })}
              {!matches.length && <p className="ai-note">{t('没有匹配的项目')}</p>}
            </div>
          )}
          <p className="ai-note">
            {t('只将勾选的路径写入指令。发送后，助手会读取这些项目的文件。')}
          </p>
        </div>
      )}
      {batch && (
        <div className="ai-batch-root">
          <button
            type="button"
            className="button secondary small"
            onClick={() => void chooseRoot()}
          >
            {root ? t('更换目录') : t('选择目录')}
          </button>
          <span>{t('仅生成指令。发送后，AI 助手将读取所选目录中的项目文件。')}</span>
        </div>
      )}
      <div className="ai-prompt" aria-live="polite">
        <p>
          {scenarioPrompt(index, '', root, paths) ||
            t(
              sync
                ? '勾选要同步的项目，复制指令给助手，再回到这里核对服务差异。'
                : '选择包含多个项目的目录，复制指令给助手，再回到这里勾选项目。',
            )}
        </p>
        {text && cli && (
          <details>
            <summary>{t('复制时附带本机 CLI 路径')}</summary>
            <code>{cli}</code>
          </details>
        )}
      </div>
    </section>
  );
}

export function AgentSkillSetup({ notify, report, visible, saved }: IntegrationProps) {
  const [reload, setReload] = useState(0);
  return (
    <div className="ai-integration">
      <BatchInbox visible={visible} reload={reload} saved={saved} />
      <RegistrationInbox visible={visible} reload={reload} saved={saved} notify={notify} />
      <SkillInstaller reload={() => setReload((n) => n + 1)} />
      <PromptComposer notify={notify} report={report} />
    </div>
  );
}

export default AgentSkillSetup;
