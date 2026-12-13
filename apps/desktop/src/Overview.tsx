import { useMemo, useState, type ReactNode, type RefObject } from 'react';
import {
  ArrowUpRight,
  Play,
  RotateCw,
  Square,
  FileText,
  ChevronRight,
  Folder,
  FolderSearch,
  Network,
  RefreshCw,
  Search,
  Unlink,
} from 'lucide-react';
import { t, dateLocale } from './i18n';
import { ProjectWelcome, Reading } from './components';
import { projectColor } from './ColorLabels';
import { runtimeRows, type RuntimeRow, type RuntimeScope } from './RuntimeModel';
import { runFeedback } from './ServicePresentation';
import { ServiceBadge } from './ServicesPage';
import { overviewMode } from './WorkbenchModel';
import type { PortBinding, Project, ServiceView } from './types';
import QuickLaunch, { type QuickTarget } from './QuickLaunch';
import type { ShortcutGroups } from './WorkbenchPreferences';
import './overview.css';

interface Props {
  shortcutGroups: ShortcutGroups;
  loading: boolean;
  restore: ReactNode;
  hasSession: boolean;
  serviceViews: ServiceView[] | null;
  visible: boolean;
  openTarget: (target: QuickTarget) => void;
  ports: PortBinding[];
  projects: Project[];
  stop: (view: ServiceView) => void;
  busy: boolean;
  offline: boolean;
  ready: boolean;
  lastRefresh: Date | null;
  refreshing: boolean;
  refresh: () => void;
  searchRef: RefObject<HTMLInputElement | null>;
  scan: () => void;
  browseProjects: () => void;
  quickLaunch: () => void;
  inspect: (pid: number | null) => void;
  openProject: (id: string) => void;
}

export default function Overview({
  shortcutGroups,
  loading,
  restore,
  hasSession,
  serviceViews,
  visible,
  openTarget,
  ports,
  projects,
  stop,
  busy,
  offline,
  ready,
  lastRefresh,
  refreshing,
  refresh,
  searchRef,
  scan,
  browseProjects,
  quickLaunch,
  inspect,
  openProject,
}: Props) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<RuntimeScope>('all');
  const rows = useMemo(
    () => runtimeRows(projects, serviceViews, ports, query),
    [projects, serviceViews, ports, query],
  );
  const count = (kind: RuntimeScope) => rows.filter((row) => row.kind === kind).length;
  const filters = [
    ['all', t('全部'), lastRefresh && serviceViews ? rows.length : null],
    ['running', t('运行中'), serviceViews && count('running')],
    ['starting', t('启动中'), serviceViews && count('starting')],
    ['attention', t('异常'), serviceViews && count('attention')],
    ['external', t('外部'), lastRefresh && count('external')],
  ] as const;
  const groups = new Map<Project | undefined, RuntimeRow[]>();
  // Bring affected projects to the front without separating them from their other services.
  for (const row of [...rows].sort(
    (a, b) => Number(b.kind === 'attention') - Number(a.kind === 'attention'),
  )) {
    if (scope !== 'all' && row.kind !== scope) continue;
    const group = groups.get(row.project);
    if (group) group.push(row);
    else groups.set(row.project, [row]);
  }
  const term = query.trim();
  const searchLabel = t('搜索端口、项目、服务或 PID');
  const filtered = !!term || scope !== 'all';
  if (loading && !projects.length) return <Reading label={t('正在读取工作台…')} />;
  if (!ready) return null;
  const mode = overviewMode({
    projects,
    services: serviceViews,
    shortcuts: shortcutGroups.value,
    hasSession,
    listeners: lastRefresh ? rows.length : null,
    filtered,
  });
  const allPorts = (
    <button className="button secondary small" onClick={() => inspect(null)}>
      <Network size={14} />
      {t('查看全部监听端口')}
    </button>
  );
  const refreshButton = (
    <button
      disabled={!ready || refreshing}
      className="icon-button overview-refresh"
      title={t('刷新')}
      aria-label={t('刷新')}
      onClick={refresh}
    >
      <RefreshCw className={refreshing ? 'spin' : ''} size={15} />
    </button>
  );
  if (mode === 'welcome' && lastRefresh) {
    return (
      <>
        <ProjectWelcome scan={scan} />
        <div className="overview-note welcome-listeners">
          <span>{t('未检测到服务监听')}</span>
          <span>TCP · {lastRefresh.toLocaleTimeString(dateLocale(), { hour12: false })}</span>
          {refreshButton}
          {allPorts}
        </div>
      </>
    );
  }
  return (
    <>
      {mode === 'scan' ? (
        <div className="overview-import">
          <span>{t('导入本地项目，查看启动建议。')}</span>
          <button disabled={offline} className="button primary small" onClick={scan}>
            <FolderSearch size={15} />
            {t('扫描项目')}
          </button>
        </div>
      ) : (
        <QuickLaunch
          shortcutGroups={shortcutGroups}
          loading={loading}
          actions={
            <>
              {restore}
              <button
                disabled={!ready || offline}
                title={t('扫描项目')}
                aria-label={t('扫描项目')}
                className={`button ${projects.length ? 'secondary' : 'primary'} small quick-scan`}
                onClick={scan}
              >
                <FolderSearch size={15} />
                <span>{t('扫描项目')}</span>
              </button>
            </>
          }
          projects={projects}
          services={serviceViews}
          enabled={ready && !offline && visible}
          openProject={openProject}
          openTarget={openTarget}
        />
      )}
      <div className="overview-toolbar">
        <div role="group" className="overview-summary" aria-label={t('服务总览')}>
          {filters.map(([key, label, count]) => (
            <button
              key={key}
              data-scope={key}
              data-attention={key === 'attention' && !!count}
              aria-pressed={scope === key}
              disabled={key !== 'all' && count === null}
              onClick={() => setScope(key)}
            >
              <span>{label}</span>
              <strong>{count ?? '—'}</strong>
            </button>
          ))}
        </div>
        <div className="overview-tools">
          <label className="search-field">
            <Search size={16} />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchLabel}
              aria-label={searchLabel}
            />
            <kbd>⌘ F</kbd>
          </label>
          {allPorts}
        </div>
      </div>
      <div className="overview-list">
        {!!groups.size && (
          <div className="overview-columns" aria-hidden="true">
            <span>{t('服务')}</span>
            <span>{t('实际监听')}</span>
            <span>{t('运行状态')}</span>
            <span>PID</span>
            <span>{t('操作')}</span>
          </div>
        )}
        {!groups.size ? (
          <div className="overview-empty" role="status">
            {filtered && lastRefresh ? <Search size={26} /> : <Network size={30} />}
            {(!serviceViews && scope !== 'external') ||
            (!lastRefresh && (scope === 'all' || scope === 'external')) ? (
              refreshing || loading ? (
                t('正在读取 TCP 监听…')
              ) : (
                t(!serviceViews ? '服务状态暂不可用。' : '端口状态未知')
              )
            ) : filtered ? (
              <>
                {t('没有符合条件的服务进程')}
                <button
                  className="button small secondary"
                  onClick={() => {
                    setQuery('');
                    setScope('all');
                    searchRef.current?.focus();
                  }}
                >
                  {t('清除筛选')}
                </button>
              </>
            ) : (
              <>
                <strong>{t('当前没有活动服务')}</strong>
                {!!projects.length &&
                  (serviceViews?.length ? (
                    <button className="button secondary small" onClick={quickLaunch}>
                      {t('快速启动')} <kbd>⌘ K</kbd>
                    </button>
                  ) : (
                    <button className="button secondary small" onClick={browseProjects}>
                      <Folder size={15} /> {t('查看全部项目')}
                    </button>
                  ))}
              </>
            )}
          </div>
        ) : (
          Array.from(groups, ([project, items]) => (
            <section
              className="overview-group"
              key={project?.id ?? ''}
              data-color={projectColor(project?.id)}
            >
              <header>
                {project ? (
                  <>
                    <Folder size={17} />
                    <button title={project.name} onClick={() => openProject(project.id)}>
                      <strong>{project.name}</strong>
                      <ArrowUpRight size={14} />
                    </button>
                  </>
                ) : (
                  <>
                    <Unlink size={15} />
                    <strong>{t('未关联项目')}</strong>
                  </>
                )}
                <span>{items.length}</span>
              </header>
              {items.map((row) => {
                const { view, name, kind, bindings, pid } = row;
                const run = view?.current_run;
                const state = run?.state;
                const attention = kind === 'attention';
                const feedback = view && runFeedback(view);
                const hint = attention
                  ? state !== 'UNKNOWN' && run?.error
                    ? t(run.error)
                    : state === 'CRASHED' && run?.log_path && run.exit_code == null
                      ? t('查看日志排查原因')
                      : feedback?.label
                  : state === 'STARTING' || state === 'RUNNING' || state === 'STOPPING'
                    ? feedback?.label
                    : null;
                const detail = hint || row.path?.replace(/^\/Users\/[^/]+/, '~');
                const target = view && {
                  kind: 'service' as const,
                  id: view.definition.id,
                  projectId: view.definition.project_id,
                  start: false,
                };
                const inspectRow = () => (target ? openTarget(target) : inspect(pid ?? null));
                const canRetry =
                  view &&
                  project &&
                  !bindings.length &&
                  (kind === 'idle' || state === 'BLOCKED' || state === 'CRASHED');
                const canRestart = run && (state === 'READY' || state === 'RUNNING');
                const canStop = run && (canRestart || state === 'STARTING');
                const portNumbers = [...new Set(bindings.map((b) => b.port))].sort((a, b) => a - b);
                return (
                  <div key={row.key} className="overview-process" data-kind={kind}>
                    <button
                      className="overview-identity"
                      onClick={inspectRow}
                      title={
                        [row.path, detail !== row.path && hint].filter(Boolean).join(' · ') || name
                      }
                    >
                      <span className="overview-name">
                        <strong>{name}</strong>
                      </span>
                      {detail && <small>{detail}</small>}
                    </button>
                    <span className="overview-ports">
                      {portNumbers.length ? (
                        portNumbers.map((port) => (
                          <button
                            key={port}
                            title={t('进程详情') + ' · :' + port}
                            onClick={() => inspect(bindings.find((b) => b.port === port)!.pid)}
                          >
                            <code>:{port}</code>
                          </button>
                        ))
                      ) : (
                        <small>{t(lastRefresh ? '无 TCP 监听' : '端口状态未知')}</small>
                      )}
                    </span>
                    <span>
                      {kind === 'external' ? (
                        <span className="overview-source">{t('外部')}</span>
                      ) : (
                        <ServiceBadge compact state={state} unavailable={!view} />
                      )}
                    </span>
                    <span className="overview-pid">
                      {pid ? (
                        <>
                          <span>PID </span>
                          {pid}
                        </>
                      ) : (
                        '—'
                      )}
                    </span>
                    <div className="overview-actions">
                      {view && run?.log_path && (
                        <button
                          title={t('查看日志')}
                          aria-label={t('查看日志') + ' · ' + name}
                          onClick={() => target && openTarget({ ...target, logs: true })}
                        >
                          <FileText size={15} />
                        </button>
                      )}
                      {target && canRetry && (
                        <button
                          disabled={busy}
                          className="overview-start"
                          title={t('启动…')}
                          aria-label={t('启动…') + ' · ' + name}
                          onClick={() => openTarget({ ...target, start: true })}
                        >
                          <Play size={15} />
                        </button>
                      )}
                      {target && project && canRestart && (
                        <button
                          disabled={busy}
                          title={t('重启…')}
                          aria-label={t('重启…') + ' · ' + name}
                          onClick={() => openTarget({ ...target, restartRunId: run.id })}
                        >
                          <RotateCw size={15} />
                        </button>
                      )}
                      {view && canStop && (
                        <button
                          disabled={busy}
                          className="overview-stop"
                          title={t('正常停止')}
                          aria-label={t('正常停止 {{0}}', [name])}
                          onClick={() => stop(view)}
                        >
                          <Square size={11} fill="currentColor" />
                        </button>
                      )}
                      {!view && (
                        <button
                          title={t('进程详情')}
                          aria-label={t('进程详情') + ' · ' + name}
                          onClick={inspectRow}
                        >
                          <ChevronRight size={16} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </section>
          ))
        )}
      </div>
      <div className="overview-note">
        <span>{t('托管服务按运行状态显示，外部服务按实际监听显示。')}</span>
        <span>
          {lastRefresh
            ? 'TCP · ' + lastRefresh.toLocaleTimeString(dateLocale(), { hour12: false })
            : loading
              ? t('正在读取快照…')
              : t('端口状态未知')}
        </span>
        {refreshButton}
      </div>
    </>
  );
}
