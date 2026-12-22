import { useEffect, useRef, useState } from 'react';
import { FolderOpen, ChevronRight, Pause, RefreshCw } from 'lucide-react';
import { t } from './i18n';
import { call } from './api';
import { ReviewContent } from './RegistrationInbox';
import type { Review, Outcome } from './AiRegistration';

type Progress = {
  root: string | null;
  sync: boolean;
  project_count: number;
  started: boolean;
  total: number;
  pending: number;
  remaining: number;
};
type Entry = Progress & { review_id: string };
const labels = {
  ready: '待登记',
  review: '待确认',
  keep: '保留',
  blocked: '已阻止',
  skipped: '未选中',
  complete: '已保存',
  partial: '部分保存',
  failed: '失败',
};
type Row = {
  index: number;
  status: keyof typeof labels;
  path?: string;
  service?: string;
  kind?: 'links';
  error?: string;
  preview?: Pick<Review, 'actions' | 'plan_summary' | 'warnings'>;
  completed?: Outcome['completed'];
  remaining?: Outcome['remaining'];
};
type Batch = Entry & {
  ticket?: string;
  preview: {
    results: Row[];
    excluded: string[];
    incomplete: boolean;
    warnings: string[];
    summary: {
      updated_services: number;
      new_services: number;
      link_projects?: number;
      review: number;
      discovered: number;
      blocked: number;
      keep: number;
    };
  };
};
type Step = Progress & { ticket?: string; row: Row };
type Props = { visible: boolean; reload: number; saved: () => void };
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const nameOf = (r: Row) =>
  ((r.service || r.kind === 'links') &&
    [
      r.preview?.plan_summary.project.name || r.path?.split('/').pop(),
      r.kind === 'links' ? t('外部链接') : r.service,
    ]
      .filter(Boolean)
      .join(' · ')) ||
  r.preview?.plan_summary.project.name ||
  r.path?.split('/').pop() ||
  t('清单第 {{0}} 项', [r.index + 1]);

function ProjectRow({
  row,
  checked,
  locked,
  toggle,
  current,
}: {
  row: Row;
  checked: boolean;
  locked: boolean;
  toggle: () => void;
  current: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const name = nameOf(row);
  const count = row.preview?.actions.services.filter((a) => a.action === 'create').length;
  const detail = !!(row.preview || row.error);
  const operation =
    row.service && row.status === 'ready' ? row.preview?.actions.services[0]?.action : undefined;
  return (
    <div className={'batch-project' + (current ? ' current' : '')}>
      <div className="batch-line">
        <input
          type="checkbox"
          checked={checked}
          disabled={locked || row.status !== 'ready'}
          aria-label={t('选择 {{0}}', [row.service || row.kind ? name : row.path || name])}
          onChange={toggle}
        />
        <button
          className="batch-title"
          aria-expanded={detail ? expanded : undefined}
          disabled={!detail}
          onClick={() => setExpanded(!expanded)}
        >
          <span>
            <strong>{name}</strong>
            {row.path && <code>{row.path}</code>}
          </span>
          {detail && <ChevronRight size={14} />}
        </button>
        <span className={'batch-state ' + (operation || row.status)}>
          {current
            ? t('正在保存')
            : operation
              ? t(operation === 'update' ? '更新' : '新增')
              : row.status === 'ready' && count
                ? t('新增 {{0}} 个服务', [count])
                : t(labels[row.status])}
        </span>
      </div>
      {expanded && (
        <div className="batch-detail">
          {row.error && <p className="warn">{t(row.error)}</p>}
          {row.status === 'partial' && (
            <>
              <p>
                {t('完成')} · {row.completed?.map((x) => x.name).join(' · ')}
              </p>
              <p>
                {t('待处理')} · {row.remaining?.map((x) => x.name).join(' · ')}
              </p>
            </>
          )}
          {row.preview && <ReviewContent review={row.preview} serviceOnly={!!row.service} />}
        </div>
      )}
    </div>
  );
}

export default function BatchInbox({ visible, reload, saved }: Props) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [batch, setBatch] = useState<Batch | null>(null);
  const [chosen, choose] = useState<Set<number>>(new Set());
  const [error, fail] = useState('');
  const [problem, problemSet] = useState('');
  const [query, search] = useState('');
  const [busy, setBusy] = useState(false);
  const [running, run] = useState(false);
  const [stopping, stop] = useState(false);
  const [confirmClose, askClose] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [refresh, request] = useState(0);
  const deadline = useRef(0);
  const pause = useRef(false);
  const locked = useRef(false);
  const activeId = batch?.review_id;
  useEffect(() => {
    if (!visible || activeId) return;
    let done = false;
    let timer: number;
    async function list() {
      try {
        const values = await call<Entry[]>('registration_batch_list');
        if (!done) {
          setEntries(values);
          problemSet('');
        }
      } catch (e) {
        if (!done) problemSet(message(e));
      }
      if (!done) timer = window.setTimeout(list, 4000);
    }
    void list();
    return () => {
      done = true;
      clearTimeout(timer);
    };
  }, [visible, activeId, reload, refresh]);
  useEffect(() => {
    if (!visible) return;
    const tick = () => setSeconds(Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000)));
    const timer = activeId ? window.setInterval(tick, 1000) : undefined;
    tick();
    return () => {
      pause.current = true;
      window.clearInterval(timer);
    };
  }, [visible, activeId]);
  function resetDeadline(start: number, remaining: number) {
    deadline.current = start + remaining * 1000;
    setSeconds(Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000)));
  }
  function back() {
    setBatch(null);
    fail('');
    search('');
    askClose(false);
    request((n) => n + 1);
  }
  async function inspect(reviewId: string) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    fail('');
    askClose(false);
    try {
      const start = Date.now();
      const value = await call<Batch>('registration_batch_review', { reviewId });
      resetDeadline(start, value.remaining);
      setBatch(value);
      search('');
      if (value.started || activeId !== reviewId) {
        choose(
          value.sync && !value.started
            ? new Set<number>()
            : new Set(
                value.preview.results.filter((r) => r.status === 'ready').map((r) => r.index),
              ),
        );
      }
    } catch (e) {
      fail(message(e));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  async function dismiss() {
    if (!batch || locked.current) return;
    if (batch.pending && !confirmClose) {
      askClose(true);
      return;
    }
    locked.current = true;
    setBusy(true);
    try {
      await call('registration_batch_dismiss', { reviewId: batch.review_id });
      setEntries((items) => items.filter((b) => b.review_id !== batch.review_id));
      back();
    } catch (e) {
      fail(message(e));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  async function save() {
    if (
      !batch ||
      locked.current ||
      !visible ||
      !batch.ticket ||
      !batch.pending ||
      Date.now() >= deadline.current
    )
      return;
    locked.current = true;
    pause.current = false;
    run(true);
    stop(false);
    fail('');
    search('');
    let state = batch;
    try {
      while (state.pending && !pause.current) {
        const start = Date.now();
        const result: Step = await call<Step>('registration_batch_step', {
          reviewId: state.review_id,
          ticket: state.ticket,
          selected: state.started ? [] : [...chosen],
        });
        const { row, ticket, ...progress } = result;
        const results: Row[] = state.preview.results.map((r) => {
          if (r.index === row.index) return row;
          return !state.started && r.status === 'ready' && !chosen.has(r.index)
            ? { ...r, status: 'skipped' }
            : r;
        });
        state = { ...state, ...progress, ticket, preview: { ...state.preview, results } };
        resetDeadline(start, result.remaining);
        setBatch(state);
        // Let WebKit paint progress and deliver pause/navigation events between projects.
        if (state.pending) await new Promise((resolve) => window.setTimeout(resolve, 40));
      }
    } catch (e) {
      fail(message(e));
    } finally {
      locked.current = false;
      run(false);
      stop(false);
      saved();
    }
  }
  if (!batch) {
    if (!entries.length && !problem && !error) return null;
    return (
      <section className="ai-pane ai-inbox batch-pane">
        <div className="ai-head">
          <FolderOpen size={18} />
          <h2>{t('批量登记')}</h2>
          <button
            className="button secondary small ai-end"
            onClick={() => {
              fail('');
              request((n) => n + 1);
            }}
          >
            <RefreshCw size={13} />
            {t('刷新预览')}
          </button>
        </div>
        {(problem || error) && (
          <p role="alert" className="ai-error">
            {t(error || problem)}
          </p>
        )}
        {entries.map((e) => (
          <div key={e.review_id} className="ai-plan">
            <div className="batch-path">
              <strong>
                {e.started
                  ? t(e.sync ? '已处理 {{0}} / {{1}} 个服务' : '已处理 {{0}} / {{1}} 个项目', [
                      e.total - e.pending,
                      e.total,
                    ])
                  : t(e.sync ? '{{0}} 个服务可同步' : '{{0}} 个项目可登记', [e.total])}
              </strong>
              <code>{e.sync ? t('多项目同步 · {{0}} 个项目', [e.project_count]) : e.root}</code>
            </div>
            <span className="ai-empty">{t('剩余 {{0}} 秒', [e.remaining])}</span>
            <button
              className="button secondary small ai-end"
              disabled={busy || !!problem}
              onClick={() => void inspect(e.review_id)}
            >
              {t(e.started ? '查看进度' : '查看批次')}
              <ChevronRight size={13} />
            </button>
          </div>
        ))}
      </section>
    );
  }
  const { preview, started, pending, total, sync } = batch;
  const rows = preview.results;
  const shown = rows.filter((r) =>
    (nameOf(r) + ' ' + (r.path || '')).toLowerCase().includes(query.trim().toLowerCase()),
  );
  const eligible = shown.filter((r) => r.status === 'ready');
  const hiddenCount = chosen.size - eligible.filter((r) => chosen.has(r.index)).length;
  const all = eligible.length > 0 && eligible.every((r) => chosen.has(r.index));
  const done = rows.filter((r) => r.status === 'complete').length;
  const problems = rows.filter((r) => r.status === 'partial' || r.status === 'failed').length;
  const current = running
    ? rows.find((r) => r.status === 'ready' && chosen.has(r.index))
    : undefined;
  const stale = !seconds || !!error;
  const { summary } = preview;
  return (
    <section className="ai-pane ai-inbox batch-pane">
      <div className="ai-head">
        <FolderOpen size={18} />
        <h2>{t(sync ? '多项目同步' : '批量登记')}</h2>
        <span className="ai-count">{t('剩余 {{0}} 秒', [seconds])}</span>
        <button className="button secondary small ai-end" disabled={running || busy} onClick={back}>
          {t('返回列表')}
        </button>
      </div>
      {sync ? (
        <p className="ai-note">{t('仅保存勾选的服务。待确认项请与助手核对。')}</p>
      ) : (
        <code className="batch-root">{batch.root}</code>
      )}
      <div className="batch-summary" role="status">
        {started || running ? (
          <>
            <strong>
              {t(sync ? '已处理 {{0}} / {{1}} 个服务' : '已处理 {{0}} / {{1}} 个项目', [
                started ? total - pending : 0,
                started ? total : chosen.size,
              ])}
            </strong>
            <span className="ok">
              {t('已保存')} {done}
            </span>
            {problems > 0 && (
              <span className="warn">
                {t('需复核')} {problems}
              </span>
            )}
            {!!pending && <span>{running ? t('正在保存') : t('已暂停')}</span>}
          </>
        ) : (
          <>
            <strong>
              {t(sync ? '已选 {{0}} 个项目' : '发现 {{0}} 个项目', [summary.discovered])}
            </strong>
            {sync ? (
              <>
                <span className="ok">
                  {t('新增')} {summary.new_services}
                </span>
                <span>
                  {t('更新')} {summary.updated_services}
                </span>
                {!!summary.link_projects && (
                  <span>{t('补齐 {{0}} 个项目的链接', [summary.link_projects])}</span>
                )}
                <span className={summary.review ? 'warn' : ''}>
                  {t('待确认')} {summary.review}
                </span>
              </>
            ) : (
              <span>
                {t('待登记')} {pending}
              </span>
            )}
            <span>
              {t('保留')} {summary.keep}
            </span>
            <span className={summary.blocked ? 'warn' : ''}>
              {t('已阻止')} {summary.blocked}
            </span>
            <span>
              {t('未纳入')} {preview.excluded.length}
            </span>
          </>
        )}
      </div>
      {(started || running) && (
        <progress
          aria-label={t('登记进度')}
          max={started ? total : chosen.size}
          value={started ? total - pending : 0}
        />
      )}
      {preview.incomplete && <p className="warn">{t('扫描不完整，请核对未纳入的项目。')}</p>}
      {(preview.excluded.length > 0 || preview.warnings.length > 0) && (
        <details className="batch-more">
          <summary>{t('扫描提示与未纳入目录')}</summary>
          {preview.warnings.map((w, i) => (
            <p key={i}>{t(w)}</p>
          ))}
          {preview.excluded.map((path) => (
            <code key={path}>{path}</code>
          ))}
        </details>
      )}
      <div className="batch-tools">
        <input
          type="search"
          value={query}
          placeholder={t(sync ? '搜索服务、项目或路径' : '搜索项目名称或路径')}
          aria-label={t(sync ? '搜索服务、项目或路径' : '搜索项目名称或路径')}
          onChange={(e) => search(e.target.value)}
        />
        {!started && !running && (
          <button
            className="button secondary small"
            disabled={!eligible.length || busy || stale}
            onClick={() => {
              const next = new Set(chosen);
              for (const row of eligible) {
                if (all) next.delete(row.index);
                else next.add(row.index);
              }
              choose(next);
            }}
          >
            {all ? t('取消全选当前结果') : t('全选当前结果')}
          </button>
        )}
      </div>
      {!started && !running && hiddenCount > 0 && (
        <div className="batch-filter-note" role="status">
          {t(
            sync
              ? '另有 {{0}} 个已选服务不在搜索结果中，确认时会一起保存。'
              : '另有 {{0}} 个已选项目不在搜索结果中，确认时会一起保存。',
            [hiddenCount],
          )}
        </div>
      )}
      <div className="batch-list">
        {shown.map((r) => (
          <ProjectRow
            key={r.index}
            row={r}
            checked={
              started
                ? r.status === 'ready' || ['complete', 'failed', 'partial'].includes(r.status)
                : chosen.has(r.index)
            }
            locked={started || running || busy || stale}
            current={current?.index === r.index}
            toggle={() => {
              const next = new Set(chosen);
              if (next.has(r.index)) next.delete(r.index);
              else next.add(r.index);
              choose(next);
            }}
          />
        ))}
        {!shown.length && <p className="ai-note">{t('没有匹配的项目')}</p>}
      </div>
      {error && (
        <p className="ai-error" role="alert">
          {t(error)} {error !== '请重新打开批次核对进度。' && t('请重新打开批次核对进度。')}
        </p>
      )}
      {!seconds && <p className="warn">{t('批量预览已失效，请让助手重新盘点。')}</p>}
      {problems > 0 && (
        <p className="warn">
          {t(
            sync
              ? '请展开失败或部分保存的服务，核对后让助手重新预览。'
              : '请展开失败或部分保存的项目，核对后让助手重新预览。',
          )}
        </p>
      )}
      <div className="ai-approval">
        {running ? (
          <>
            <span className="ai-empty">{current ? nameOf(current) : t('已完成')}</span>
            <button
              className="button secondary small"
              disabled={stopping}
              onClick={() => {
                pause.current = true;
                stop(true);
              }}
            >
              <Pause size={13} />
              {stopping ? t('正在暂停') : t('暂停')}
            </button>
          </>
        ) : confirmClose ? (
          <>
            <span className="ai-empty">
              {t(
                sync ? '丢弃剩余预览？已保存的服务会保留。' : '丢弃剩余预览？已保存的项目会保留。',
              )}
            </span>
            <button className="button secondary small" onClick={() => askClose(false)}>
              {t('取消')}
            </button>
            <button
              className="button secondary small"
              disabled={busy}
              onClick={() => void dismiss()}
            >
              {t('丢弃预览')}
            </button>
          </>
        ) : (
          <>
            <span className="ai-empty">{t('只保存配置，不会启动服务。')}</span>
            <button
              className="button secondary small"
              disabled={busy}
              onClick={() => void dismiss()}
            >
              {pending ? t('丢弃预览') : t('关闭')}
            </button>
            {error ? (
              <button
                className="button primary small"
                disabled={busy}
                onClick={() => void inspect(batch.review_id)}
              >
                {t('刷新预览')}
              </button>
            ) : (
              pending > 0 && (
                <button
                  className="button primary small"
                  disabled={busy || stale || !visible || (!started && !chosen.size)}
                  onClick={() => void save()}
                >
                  {started
                    ? t('继续保存 {{0}} 项', [pending])
                    : t('确认保存 {{0}} 项', [chosen.size])}
                </button>
              )
            )}
          </>
        )}
      </div>
    </section>
  );
}
