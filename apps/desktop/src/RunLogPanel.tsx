import {
  memo,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { ArrowDown, Copy, FileText, Pause, Play, Search, Trash2, X } from 'lucide-react';
import { t } from './i18n';
import ServiceOptions from './ServiceOptions';
import {
  classifyLogStream,
  filterLogLines,
  formatLogTimestamp,
  highlightTextParts,
  logColumns,
  serviceIsActive,
  type LogStreamFilter,
} from './ServicePresentation';
import type { ServiceRun } from './types';
import { useRunLog } from './useRunLog';

function highlight(text: string, query: string) {
  if (!query) return text;
  return highlightTextParts(text, query).map((part, i) =>
    part.match ? (
      <mark key={i} className="log-highlight">
        {part.text}
      </mark>
    ) : (
      part.text
    ),
  );
}

const LogLine = memo(function LogLine({ line, query }: { line: string; query: string }) {
  const stream = classifyLogStream(line);
  const formatted = formatLogTimestamp(line);
  const parts = logColumns(formatted);
  // Keep a match that crosses two columns together, including its whitespace.
  const spansColumns = query.includes(']') && /\s/.test(query);
  return (
    <div className={'log-line ' + stream + '-line'}>
      {parts && !spansColumns ? (
        <>
          <span className="log-time">{highlight(parts.time, query)}</span>
          <span className="log-source">{highlight(parts.source, query)}</span>
          <span className="log-message">{highlight(parts.message, query)}</span>
        </>
      ) : (
        <span className="log-raw">{highlight(formatted, query)}</span>
      )}
    </div>
  );
});

export default function RunLogPanel({
  runId,
  limitKb,
  disabled,
  picker,
  searchRef,
  onClear,
  managedRun,
  notify,
  report,
}: {
  runId?: string;
  limitKb: number;
  disabled: boolean;
  picker?: ReactNode;
  searchRef?: RefObject<HTMLInputElement | null>;
  onClear?: (run: ServiceRun, invalidate: () => void) => void;
  managedRun?: ServiceRun | null;
  notify: (text: string) => void;
  report: (e: unknown) => void;
}) {
  const [logQuery, setLogQuery] = useState('');
  const [streamFilter, setStreamFilter] = useState<LogStreamFilter>('ALL');
  const [atBottom, setAtBottom] = useState(true);
  const runLog = useRunLog(disabled ? '' : runId || '', logQuery);
  const log = runLog.page;
  const logContainerRef = useRef<HTMLDivElement>(null);
  const wasAtBottomRef = useRef(true);
  const viewport = useRef({ width: 0, height: 0 });

  const { visibleLines, counts } = useMemo(() => {
    const lines = log?.lines || [];
    const counts = { stdout: 0, stderr: 0, system: 0, unmarked: 0 };
    for (const line of lines) counts[classifyLogStream(line)]++;
    return { visibleLines: filterLogLines(lines, streamFilter), counts };
  }, [log?.lines, streamFilter]);

  const handleScroll = () => {
    const el = logContainerRef.current;
    if (!el) return;
    // A resize can deliver a scroll event before ResizeObserver sees the reflow.
    if (viewport.current.width !== el.clientWidth || viewport.current.height !== el.clientHeight)
      return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 35;
    wasAtBottomRef.current = nearBottom;
    setAtBottom((prev) => (prev === nearBottom ? prev : nearBottom));
  };

  function jumpToBottom() {
    const el = logContainerRef.current;
    if (!el) return;
    wasAtBottomRef.current = true;
    setAtBottom(true);
    el.scrollTop = el.scrollHeight;
  }

  useLayoutEffect(() => {
    jumpToBottom();
  }, [runId, streamFilter, logQuery]);

  useLayoutEffect(() => {
    const el = logContainerRef.current;
    if (!el) return;
    const onResize = () => {
      viewport.current = { width: el.clientWidth, height: el.clientHeight };
      if (wasAtBottomRef.current) el.scrollTop = el.scrollHeight;
      else handleScroll();
    };
    onResize();
    const observer = new ResizeObserver(onResize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (wasAtBottomRef.current) jumpToBottom();
  }, [visibleLines]);

  async function copyVisibleLog() {
    if (!visibleLines.length) return;
    try {
      if (!navigator.clipboard) throw new Error(t('无法访问剪贴板，请手动选择文字复制。'));
      await navigator.clipboard.writeText(visibleLines.map(formatLogTimestamp).join('\n'));
      notify(t('已复制当前显示的日志'));
    } catch (e) {
      report(e);
    }
  }

  function logStatus() {
    if (disabled) return t('等待本地引擎就绪');
    if (runLog.error) return t('正在重试读取日志…');
    if (runLog.paused) return t('日志刷新已暂停');
    if (!runId) return managedRun ? t('暂无日志文件') : t('尚未运行');
    if (runLog.loading) return t('正在等待日志…');
    return t('每秒更新 · 最多显示最近 500 行');
  }

  const trimmedQuery = logQuery.trim();
  const total = log?.lines.length ?? 0;
  const filters = [
    ['ALL', t('全部'), total],
    ['STDOUT', 'stdout', counts.stdout],
    ['STDERR', 'stderr', counts.stderr],
    ['SYSTEM', t('系统'), counts.system],
  ] as const;

  return (
    <section className="service-log-section" aria-label={t('运行日志')}>
      <div className="log-toolbar">
        <div className="log-heading">
          <h3>
            <FileText size={15} />
            {t('运行日志')}
          </h3>
          {picker}
        </div>
        <div className="log-controls">
          <button
            type="button"
            className="icon-button"
            aria-label={runLog.paused ? t('继续刷新日志') : t('暂停刷新日志')}
            title={runLog.paused ? t('继续刷新日志') : t('暂停刷新日志')}
            aria-pressed={runLog.paused}
            disabled={!log}
            onClick={runLog.togglePause}
          >
            {runLog.paused ? <Play size={15} /> : <Pause size={15} />}
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={t('复制当前显示的日志')}
            title={t('复制当前显示的日志')}
            disabled={!visibleLines.length}
            onClick={copyVisibleLog}
          >
            <Copy size={15} />
          </button>
          {onClear && (
            <ServiceOptions label={t('更多日志操作')}>
              <button
                className="text-button"
                disabled={disabled || !runId || !managedRun || serviceIsActive(managedRun.state)}
                onClick={() => managedRun && onClear(managedRun, runLog.invalidate)}
              >
                <Trash2 size={13} />
                {t('清理本次日志…')}
              </button>
            </ServiceOptions>
          )}
        </div>
        <div className="log-stream-tabs" role="group" aria-label={t('按输出流筛选日志')}>
          {filters.map(([id, label, count]) => (
            <button
              type="button"
              key={id}
              aria-pressed={id === streamFilter}
              className="log-stream-tab"
              data-stream={id}
              data-output={count > 0}
              onClick={() => setStreamFilter(id)}
            >
              {label}
              {log && <span>{count}</span>}
            </button>
          ))}
        </div>
        <div className="search-field">
          <Search size={14} />
          <input
            ref={searchRef}
            aria-label={t('搜索服务日志')}
            placeholder={t('筛选日志关键字…')}
            value={logQuery}
            onChange={(e) => setLogQuery(e.target.value)}
          />
          {logQuery && (
            <button
              className="icon-button"
              aria-label={t('清空日志搜索')}
              onClick={() => setLogQuery('')}
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>
      <div className="service-log-wrap">
        <div
          ref={logContainerRef}
          onScroll={handleScroll}
          className="service-log"
          role="log"
          aria-busy={runLog.loading}
          aria-label={t('服务输出日志')}
          aria-live="off"
          tabIndex={0}
        >
          {runLog.error ? (
            <span className="log-error">{t(runLog.error)}</span>
          ) : runLog.loading ? (
            <span className="log-empty">{t('正在读取日志…')}</span>
          ) : disabled ? (
            <span className="log-empty">{t('本地引擎不可用，暂时无法读取日志。')}</span>
          ) : !runId && !managedRun ? (
            <span className="log-empty">{t('启动后，在这里查看带时间戳的 stdout / stderr。')}</span>
          ) : !visibleLines.length ? (
            <span className="log-empty">
              {logQuery || streamFilter !== 'ALL'
                ? t('没有匹配的日志行。')
                : t('本次运行暂时没有可显示的输出。')}
            </span>
          ) : (
            visibleLines.map((line, i) => <LogLine line={line} query={trimmedQuery} key={i} />)
          )}
        </div>
        {!atBottom && visibleLines.length > 0 && (
          <button
            type="button"
            className="log-jump-bottom"
            onClick={jumpToBottom}
            aria-label={t('回到底部')}
          >
            <ArrowDown size={13} />
            {t('回到底部')}
          </button>
        )}
      </div>
      <div className="log-footer" data-paused={runLog.paused}>
        <span>
          <span
            className={!log || runLog.paused || disabled ? 'status-dot inactive' : 'status-dot'}
          />
          {logStatus()}
        </span>
        <span>
          {log?.truncated || managedRun?.log_truncated
            ? t('日志已达到限制或仅显示尾部')
            : t('每次运行最多 ') + limitKb + ' KiB'}
        </span>
      </div>
    </section>
  );
}
