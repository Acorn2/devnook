import WorkspaceProgress from './WorkspaceProgress';
import { useEffect, useState } from 'react';
import {
  Check,
  ChevronRight,
  History,
  LoaderCircle,
  RotateCcw,
  SquareTerminal,
} from 'lucide-react';
import { t, dateLocale } from './i18n';
import { call } from './api';
import { Modal } from './components';
import { ServiceBadge } from './ServicesPage';
import { workspaceProgress, serviceChoiceLabels } from './ServicePresentation';
import { usePreference } from './WorkbenchPreferences';
import { captureSession, readSessions, sessionRows } from './SessionModel';
import type { Project, ServiceView, WorkspacePreview, WorkspaceRun } from './types';
import './session.css';

const isBusy = (run: WorkspaceRun | null) =>
  !!run && ['STARTING', 'ROLLING_BACK', 'STOPPING'].includes(run.state);
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
const progress: Record<string, string> = {
  STARTING: '正在恢复',
  ROLLING_BACK: '失败回滚中',
  STOPPING: '停止中',
  READY: '恢复完成',
  FAILED: '启动失败 · 已回滚',
  ROLLBACK_FAILED: '停止未完成 · 需检查',
  STOPPED: '已停止',
};
export function useSessions(
  services: ServiceView[] | null,
  visible: boolean,
  refresh: () => Promise<void>,
) {
  const history = usePreference('devnook.sessions', readSessions);
  const job = usePreference('devnook.restore', (v) =>
    typeof v === 'string' && /^restore:[a-zA-Z0-9-]{1,64}$/.test(v) ? v : '',
  );
  const [run, setRun] = useState<WorkspaceRun | null>(null);
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  const active = job.value && run?.workspace_id === job.value ? run : null;
  const pending = !!job.value && (!active || isBusy(active));
  useEffect(() => {
    if (!visible || pending) return;
    const next = captureSession(history.value, services, Date.now());
    if (next !== history.value) history.change(next);
  }, [visible, pending, services, history.value]);
  useEffect(() => {
    if (!visible || !pending) return;
    let cancelled = false;
    let timer: number | undefined;
    async function load() {
      try {
        const [result] = await call<WorkspaceRun[]>('workspace_history', { id: job.value });
        if (cancelled) return;
        if (!result || result.workspace_id !== job.value) throw Error(t('未找到恢复记录。'));
        setError('');
        setRun(result);
        if (!isBusy(result)) {
          void refresh();
          return;
        }
        timer = window.setTimeout(load, 1200);
      } catch (e) {
        if (!cancelled) setError(message(e));
      }
    }
    void load();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [visible, pending, job.value, attempt, refresh]);
  function track(next: WorkspaceRun | null) {
    setError('');
    setRun(next);
    job.change(next?.workspace_id ?? '');
  }
  return {
    history: history.value,
    failed: history.failed || job.failed,
    run: active,
    tracking: !!job.value,
    pending,
    track,
    error,
    retry: () => {
      setError('');
      retry((n) => n + 1);
    },
    count: sessionRows(history.value[0], services).filter((r) => r.status === 'available').length,
  };
}

type Sessions = ReturnType<typeof useSessions>;
export function SessionButton({
  sessions,
  open,
  disabled,
}: {
  sessions: Sessions;
  open: () => void;
  disabled: boolean;
}) {
  const { tracking, pending, run, count, error } = sessions;
  const label = tracking
    ? error || (run && !pending && run.state !== 'READY')
      ? t('恢复记录')
      : t(run ? progress[run.state] : '正在恢复')
    : t('恢复现场');
  return (
    <button className="button secondary small session-trigger" disabled={disabled} onClick={open}>
      {pending && !error ? <LoaderCircle className="spin" size={15} /> : <History size={15} />}
      {label}
      {!tracking && count > 0 && <b>{count}</b>}
    </button>
  );
}

export default function SessionRestore({
  sessions,
  services,
  projects,
  close,
  inspect,
}: {
  sessions: Sessions;
  services: ServiceView[] | null;
  projects: Project[];
  close: () => void;
  inspect: (view: ServiceView) => void;
}) {
  const { run, pending, tracking, track } = sessions;
  // Freeze the list while the user picks services. Live state still updates.
  const [history, setHistory] = useState(sessions.history);
  const [index, setIndex] = useState(0);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [preview, setPreview] = useState<WorkspacePreview | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const snapshot = history[index];
  const rows = sessionRows(snapshot, services);
  const chosen = rows.filter((r) => r.status === 'available' && !excluded.includes(r.entry.id));
  const ready = rows.filter((r) => r.status === 'ready').length;
  const labels = serviceChoiceLabels(services ?? [], projects);
  const live = new Map(services?.map((v) => [v.definition.id, v]));
  const display = preview?.plan ?? run?.plan;

  const steps = run && services ? workspaceProgress(run, services).states : [];
  const title = tracking ? t('恢复记录') : preview ? t('确认恢复') : t('恢复现场');
  useEffect(() => {
    if (!preview) return;
    const deadline = Date.now() + preview.expires_in_seconds * 1000;
    const timer = window.setInterval(
      () => setRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000))),
      500,
    );
    return () => window.clearInterval(timer);
  }, [preview]);
  async function prepare() {
    setBusy(true);
    setError('');
    try {
      const entries = rows.map(({ entry }) => ({
        service_id: entry.id,
        run_id: entry.runId,
        selected: chosen.some((r) => r.entry === entry),
      }));
      const value = await call<WorkspacePreview>('prepare_session_restore', { entries });
      setPreview(value);
      setRemaining(value.expires_in_seconds);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function confirm() {
    if (!preview || busy || remaining <= 0) return;
    setBusy(true);
    setError('');
    try {
      const value = await call<WorkspaceRun>('confirm_workspace_action', { token: preview.token });
      track(value);
    } catch (e) {
      setError(message(e));
    } finally {
      setPreview(null);
      setBusy(false);
    }
  }
  const dismiss = () => {
    if (!busy) {
      if (tracking && !pending) track(null);
      close();
    }
  };
  return (
    <Modal title={title} close={dismiss} className="restore-dialog">
      <div className="modal-body">
        {sessions.failed && (
          <p className="restore-warning" role="alert">
            {t('本机存储不可用，重开后可能无法找回现场。')}
          </p>
        )}
        {tracking ? (
          <>
            <div className="restore-summary" role="status">
              {pending && !sessions.error ? (
                <LoaderCircle size={19} className="spin" />
              ) : (
                <History size={19} />
              )}
              {run ? t(progress[run.state] ?? run.state) : t('正在读取恢复记录')}
            </div>
            {run && pending && !sessions.error && (
              <WorkspaceProgress run={run} services={services} />
            )}
            {run?.error && <p role="alert">{t(run.error)}</p>}
            {sessions.error && (
              <p role="alert">
                {t(sessions.error)}{' '}
                <button className="button small" onClick={sessions.retry}>
                  {t('重试')}
                </button>
              </p>
            )}
          </>
        ) : preview ? (
          <div className="restore-summary">
            <RotateCcw size={18} />
            {t('启动 {{0}} 个服务，复用 {{1}} 个依赖', [
              preview.plan.length - preview.reused_service_ids.length,
              preview.reused_service_ids.length,
            ])}
          </div>
        ) : !snapshot ? (
          <div className="restore-empty">
            <History size={30} />
            <h3>{t('暂无可恢复的现场')}</h3>
            <p>{t('主窗口打开时，DevNook 会自动记住最近 3 组已就绪的托管服务。')}</p>
          </div>
        ) : (
          <>
            <div className="session-tabs">
              {history.map((s, i) => (
                <button
                  key={i}
                  disabled={busy}
                  aria-pressed={index === i}
                  onClick={() => {
                    setIndex(i);
                    setExcluded([]);
                    setError('');
                  }}
                >
                  <strong>
                    {i === 0 ? t('最近现场') : t('更早现场')} ·{' '}
                    {t('{{0}} 个服务', [s.entries.length])}
                  </strong>
                  <span>
                    {s.entries
                      .map((e) => live.get(e.id)?.definition.name ?? t('配置不可用'))
                      .join(' · ')}
                  </span>
                  <time>
                    {new Date(s.at).toLocaleString(dateLocale(), {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                      hour12: false,
                    })}
                  </time>
                </button>
              ))}
            </div>
            <div className="restore-summary">
              <History size={17} />
              {t('已选 {{0}} 个，已就绪 {{1}} 个', [chosen.length, ready])}
            </div>
            {services ? (
              rows.map(({ view, entry, status }) => {
                const available = status === 'available';
                return (
                  <div className="restore-row" key={entry.id}>
                    <label>
                      <input
                        type="checkbox"
                        disabled={!available || busy}
                        checked={available && !excluded.includes(entry.id)}
                        onChange={(e) => {
                          setError('');
                          setExcluded(
                            e.target.checked
                              ? excluded.filter((id) => id !== entry.id)
                              : [...excluded, entry.id],
                          );
                        }}
                      />
                      <span>{labels.get(entry.id) ?? entry.id}</span>
                    </label>
                    {status === 'missing' ? (
                      <small>{t('配置不可用')}</small>
                    ) : status === 'changed' ? (
                      <small>{t('配置已变更')}</small>
                    ) : (
                      <ServiceBadge state={view?.current_run?.state} />
                    )}
                    {view && (
                      <button
                        className="icon-button"
                        aria-label={t('查看服务') + ' ' + view.definition.name}
                        disabled={busy}
                        onClick={() => inspect(view)}
                      >
                        <ChevronRight size={16} />
                      </button>
                    )}
                  </div>
                );
              })
            ) : (
              <p role="alert">{t('服务状态暂不可用。')}</p>
            )}
            <p className="restore-note">
              {t('仅恢复已保存的托管服务。必要依赖会加入预览，外部进程不受影响。')}
            </p>
          </>
        )}
        {display?.map(({ definition: d }, i) => {
          const service = live.get(d.id);
          const reuse = preview?.reused_service_ids.includes(d.id);
          return (
            <div className="restore-step" key={d.id}>
              <div>
                <b>{i + 1}</b>
                <strong>{labels.get(d.id) ?? d.name}</strong>
                {preview ? (
                  <small>
                    {reuse
                      ? t('复用')
                      : preview.workspace.service_ids.includes(d.id)
                        ? t('启动')
                        : t('补启依赖')}
                  </small>
                ) : service ? (
                  <>
                    <ServiceBadge
                      state={steps[i] ?? undefined}
                      unavailable={!steps[i] && !pending}
                    />
                    <button
                      className="icon-button"
                      aria-label={t('查看服务') + ' ' + d.name}
                      onClick={() => inspect(service)}
                    >
                      <ChevronRight size={16} />
                    </button>
                  </>
                ) : (
                  <small>{t('状态不可用')}</small>
                )}
              </div>
              {preview && !reuse && (
                <>
                  <code>
                    {d.shell_mode ? '/bin/zsh -lc ' : ''}
                    {[d.executable, ...d.args].map((arg) => JSON.stringify(arg)).join(' ')}
                  </code>
                  <small>
                    {d.working_directory} · {d.readiness.kind}{' '}
                    {d.expected_ports.length > 0
                      ? ' · ' + t('预期端口：') + d.expected_ports.join(', ')
                      : ''}
                  </small>
                </>
              )}
            </div>
          );
        })}
        {preview && !services && <p role="alert">{t('服务状态暂不可用。')}</p>}
        {preview && (
          <p className="restore-note">
            {t('按顺序等待就绪。失败时仅回滚本次新增的实例，不保存启动方案。')}
          </p>
        )}
        {tracking && pending && !sessions.error && (
          <p className="restore-note">{t('关闭窗口后恢复会继续，可从工作台查看进度。')}</p>
        )}
        {error && <p role="alert">{t(error)}</p>}
      </div>
      <footer className="modal-actions">
        {tracking ? (
          <>
            {(!pending || sessions.error) && (
              <button
                className="button secondary"
                onClick={() => {
                  track(null);
                  setHistory(sessions.history);
                  setIndex(0);
                  setExcluded([]);
                }}
              >
                {t('返回现场')}
              </button>
            )}
            <button className="button primary" onClick={dismiss}>
              {t('关闭')}
            </button>
          </>
        ) : preview ? (
          <>
            <span>{remaining ? t('确认剩余') + remaining + t('秒。') : t('已过期')}</span>
            <button className="button secondary" disabled={busy} onClick={() => setPreview(null)}>
              {t('返回选择')}
            </button>
            <button
              className="button primary"
              disabled={busy || !remaining || !services}
              onClick={() => void confirm()}
            >
              <Check size={16} />
              {t('确认恢复')}
            </button>
          </>
        ) : (
          <>
            <button className="button secondary" disabled={busy} onClick={dismiss}>
              {t('关闭')}
            </button>
            {snapshot && (
              <button
                className="button primary"
                disabled={busy || !chosen.length}
                onClick={() => void prepare()}
              >
                {busy ? <LoaderCircle size={16} className="spin" /> : <SquareTerminal size={16} />}
                {t('预览恢复')}
              </button>
            )}
          </>
        )}
      </footer>
    </Modal>
  );
}
