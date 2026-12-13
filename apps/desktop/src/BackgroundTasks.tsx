import { useEffect, useState, type RefObject } from 'react';
import {
  ArrowUpRight,
  CalendarClock,
  Clock3,
  FolderSearch,
  Infinity as Loop,
  MonitorCog,
  RefreshCw,
  Search,
  TriangleAlert,
  X,
} from 'lucide-react';
import { call } from './api';
import { CopyButton, EmptyState, Modal } from './components';
import { dateLocale, t } from './i18n';
import {
  filters,
  issueName,
  sources,
  taskLocation,
  taskMatches,
  taskState,
  triggerLabel,
  type BackgroundTask,
  type Filter,
  type Inventory,
} from './BackgroundTaskPresentation';
import './background-tasks.css';

type Actions = {
  openProject: (id: string) => void;
  notify: (message: string) => void;
  report: (error: unknown) => void;
};
const taskKey = (task: BackgroundTask) => task.source + '/' + (task.file ?? task.line);
function Details({ task, openProject, notify, report }: Actions & { task: BackgroundTask }) {
  const [failed, setFailed] = useState(false);
  const [opening, setOpening] = useState(false);
  async function reveal() {
    setOpening(true);
    setFailed(false);
    try {
      await call('reveal_background_task', { file: task.file, source: task.source });
    } catch {
      setFailed(true);
    } finally {
      setOpening(false);
    }
  }
  const location = taskLocation(task);
  return (
    <div className="task-details">
      <header>
        <span>{t(sources[task.source])}</span>
        <h2>{task.name}</h2>
        {task.project_id && (
          <button
            className="task-project"
            title={t('打开项目服务')}
            onClick={() => openProject(task.project_id!)}
          >
            {task.project_name}
            <ArrowUpRight size={14} />
          </button>
        )}
      </header>
      {task.issues.length > 0 && (
        <div className="task-warning">
          <TriangleAlert size={15} />
          <div>
            {task.issues.map((issue) => (
              <div key={issue}>{issueName(issue, task)}</div>
            ))}
          </div>
        </div>
      )}
      <dl>
        <dt>{t('触发条件')}</dt>
        <dd>
          {task.triggers.length
            ? task.triggers.map((item, i) => (
                <div key={i} className="task-trigger">
                  <strong>{triggerLabel(item, task.source)}</strong>
                  {item.kind === 'calendar' && item.next !== null && (
                    <small>
                      {t('按配置预计 {{0}}', [
                        new Date(item.next).toLocaleString(dateLocale(), {
                          year:
                            new Date(item.next).getFullYear() !== new Date().getFullYear()
                              ? 'numeric'
                              : undefined,
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                          hourCycle: 'h23',
                        }),
                      ])}
                    </small>
                  )}
                </div>
              ))
            : t('未知')}
        </dd>
        <dt>{t('运行状态')}</dt>
        <dd>
          {taskState(task)}
          {task.pid ? ' · PID ' + task.pid : ''}
          {(task.source === 'daemon' || task.source === 'cron') && (
            <small>{t('未核验该来源的运行状态。')}</small>
          )}
        </dd>
        <dt>{t('命令摘要')}</dt>
        <dd>
          <code>{task.command || t('无法安全解析')}</code>
        </dd>
        <dt>{t('工作目录')}</dt>
        <dd>{task.cwd ? <code>{task.cwd}</code> : t('未指定或无法识别')}</dd>
        <dt>{t('配置来源')}</dt>
        <dd>
          <div className="task-location">
            <code>{location}</code>
            <CopyButton
              text={task.file ? location : 'crontab -l'}
              label={task.file ? t('复制路径') : t('复制查看指令')}
              done={() => notify(t('已复制到剪贴板'))}
              failed={report}
            />
          </div>
          {task.file && (
            <button className="button secondary small" disabled={opening} onClick={reveal}>
              <FolderSearch size={14} />
              {t('在 Finder 中显示')}
            </button>
          )}
          {failed && <small role="alert">{t('无法定位配置，请刷新后重试。')}</small>}
        </dd>
      </dl>
    </div>
  );
}

function TaskRow({
  task,
  selected,
  select,
}: {
  task: BackgroundTask;
  selected: boolean;
  select: () => void;
}) {
  const Icon = taskMatches(task, 'scheduled', '')
    ? Clock3
    : taskMatches(task, 'persistent', '')
      ? Loop
      : MonitorCog;
  const trigger = task.triggers[0];
  const label = trigger ? triggerLabel(trigger, task.source) : t('未知');
  const summary = task.issues.length ? issueName(task.issues[0], task) : taskState(task);
  return (
    <button className="task-row" aria-current={selected ? 'true' : undefined} onClick={select}>
      <span className="task-title">
        <span className={'task-symbol ' + (trigger?.kind ?? '')}>
          <Icon size={17} />
        </span>
        <span>
          <strong title={task.name}>{task.name}</strong>
          <small title={task.command ?? ''}>
            {task.project_name ?? task.command ?? taskLocation(task)}
          </small>
        </span>
      </span>
      <span>
        <span title={label}>
          {label}
          {task.triggers.length > 1 ? ' +' + (task.triggers.length - 1) : ''}
        </span>
        <small>{t(sources[task.source])}</small>
      </span>
      <span
        className={task.issues.length ? 'has-issue' : task.pid ? 'has-pid' : ''}
        title={summary}
      >
        {task.issues.length > 0 ? <TriangleAlert size={13} /> : task.pid ? <i /> : null}
        <span>{summary}</span>
      </span>
    </button>
  );
}

export function BackgroundTasks({
  visible,
  searchRef,
  ...actions
}: Actions & { visible: boolean; searchRef: RefObject<HTMLInputElement | null> }) {
  const [snapshot, setSnapshot] = useState<(Inventory & { updated: Date }) | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [selection, setSelection] = useState('');
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 1100px)').matches);
  const [showDialog, setShowDialog] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1100px)');
    function resize() {
      setCompact(mq.matches);
      setShowDialog(false);
    }
    mq.addEventListener('change', resize);
    return () => mq.removeEventListener('change', resize);
  }, []);
  useEffect(() => {
    if (!visible) {
      setSnapshot(null);
      setShowDialog(false);
      return;
    }
    let current = true;
    setFailed(false);
    setSnapshot(null);
    setShowDialog(false);
    call<Inventory>('list_background_tasks')
      .then((data) => {
        if (current) setSnapshot({ ...data, updated: new Date() });
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [visible, attempt]);
  const tasks = snapshot?.tasks ?? [];
  const matched = tasks.filter((task) => taskMatches(task, filter, query));
  const selected = matched.find((task) => taskKey(task) === selection) ?? matched[0];
  const details = selected && <Details key={taskKey(selected)} task={selected} {...actions} />;
  return (
    <section className="task-browser">
      <div className="task-toolbar">
        <label className="search-field">
          <Search size={16} />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('搜索任务、项目或脚本')}
            aria-label={t('搜索任务、项目或脚本')}
          />
          {query ? (
            <button
              className="icon-button"
              aria-label={t('清除搜索')}
              onClick={() => {
                setQuery('');
                searchRef.current?.focus();
              }}
            >
              <X size={14} />
            </button>
          ) : (
            <kbd>⌘ F</kbd>
          )}
        </label>
        {snapshot && (
          <small>
            {t('更新于 {{0}}', [
              snapshot.updated.toLocaleTimeString(dateLocale(), { hour12: false }),
            ])}
          </small>
        )}
        <button
          className="button secondary small"
          disabled={!visible || (!snapshot && !failed)}
          onClick={() => setAttempt((n) => n + 1)}
        >
          <RefreshCw size={14} />
          {t('刷新')}
        </button>
      </div>
      {snapshot ? (
        <>
          <div className="task-filters" role="group" aria-label={t('筛选后台任务')}>
            {(Object.keys(filters) as Filter[]).map((id) => (
              <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>
                {t(filters[id])}
                {(id === 'all' || id === 'attention') && (
                  <span>
                    {id === 'all' ? tasks.length : tasks.filter((x) => x.issues.length).length}
                  </span>
                )}
              </button>
            ))}
          </div>
          {(snapshot.incomplete.length > 0 || snapshot.status_unavailable) && (
            <div className="task-warning" role="status">
              <TriangleAlert size={15} />
              <span>
                {snapshot.incomplete.length > 0 &&
                  t('部分配置未读取（{{0}}）。', [
                    snapshot.incomplete.map((source) => t(sources[source])).join(' / '),
                  ])}{' '}
                {snapshot.status_unavailable && t('无法核验用户代理的运行状态。')}
              </span>
            </div>
          )}
          {selected ? (
            <div className="task-content">
              <section className="task-list">
                <div className="task-head">
                  <span>
                    {t('任务名称')} · {matched.length}
                  </span>
                  <span>{t('触发条件')}</span>
                  <span>{t('状态')}</span>
                </div>
                <div className="task-scroll" key={filter + query}>
                  {matched.map((task) => (
                    <TaskRow
                      key={taskKey(task)}
                      task={task}
                      selected={!compact && selected === task}
                      select={() => {
                        setSelection(taskKey(task));
                        setShowDialog(compact);
                      }}
                    />
                  ))}
                </div>
              </section>
              {compact ? (
                showDialog && (
                  <Modal title={t('任务详情')} close={() => setShowDialog(false)}>
                    <div className="modal-body">{details}</div>
                  </Modal>
                )
              ) : (
                <aside
                  className="task-inspector"
                  key={taskKey(selected)}
                  aria-label={t('任务详情')}
                >
                  {details}
                </aside>
              )}
            </div>
          ) : (
            <EmptyState
              icon={<CalendarClock size={28} />}
              title={
                tasks.length
                  ? t('没有匹配的任务')
                  : snapshot.incomplete.length
                    ? t('可读取的来源中没有任务')
                    : t('未发现后台任务')
              }
              description={
                tasks.length
                  ? t('试试其他关键词或筛选条件。')
                  : t('检查用户与第三方 launchd 配置及当前用户 Cron。')
              }
            />
          )}
        </>
      ) : (
        <EmptyState
          icon={<CalendarClock size={28} />}
          title={failed || !visible ? t('无法读取后台任务') : t('正在读取后台任务…')}
        />
      )}
    </section>
  );
}
