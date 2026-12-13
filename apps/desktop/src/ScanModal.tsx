import { t } from './i18n';
import { useEffect, useRef, useState } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import {
  ArrowRight,
  CheckCheck,
  ChevronDown,
  Folder,
  FolderSearch,
  LoaderCircle,
  Search,
  ShieldCheck,
  Sparkles,
  SquareTerminal,
  X,
} from 'lucide-react';
import { call } from './api';
import { AgentSkillSetup } from './AgentsPage';
import { Modal, ProjectGlyph, Tags } from './components';
import Select from './Select';
import {
  typeNames,
  type Candidate,
  type ComponentCandidate,
  type Project,
  type ProjectRegisterInput,
  type ScanProgress,
  type Settings,
} from './types';

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
const shortPath = (path: string) => path.replace(/^\/Users\/[^/]+/, '~');
const components = (candidate: Candidate) => candidate.components || [];
const boundaryNames: Record<string, string> = {
  GIT: '仓库项目',
  WORKSPACE: '工作区项目',
  COMBINED: '前后端目录组合',
  MANIFEST: '清单识别',
};
function matches(value: Candidate | ComponentCandidate, terms: string[]) {
  const text = [
    value.name,
    value.canonical_path,
    value.project_type,
    t(typeNames[value.project_type]),
    ...value.frameworks,
    ...value.build_tools,
    ...value.evidence,
  ]
    .join(' ')
    .toLocaleLowerCase();
  return terms.every((term) => text.includes(term));
}
const termsOf = (value: string) => value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
const matchesProject = (candidate: Candidate, terms: string[]) =>
  matches(candidate, terms) || components(candidate).some((component) => matches(component, terms));

const importStatusFilters = [
  { value: 'unimported', label: '未导入' },
  { value: 'imported', label: '已导入' },
  { value: 'all', label: '全部' },
] as const;
type ImportStatusFilter = (typeof importStatusFilters)[number]['value'];

const recentScanRootsKey = 'devnook.scan.recentRoots';
const recentScanRootsLimit = 5;

function readRecentScanRoots(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(recentScanRootsKey) || 'null');
    if (Array.isArray(saved)) {
      const roots = saved.filter(
        (path): path is string => typeof path === 'string' && !!path.trim(),
      );
      if (roots.length) return [...new Set(roots)].slice(0, recentScanRootsLimit);
    }
  } catch {
    // An unreadable history can still fall back to the previous preference.
  }
  try {
    const lastRoot = localStorage.getItem('devnook.scan.lastRoot');
    return lastRoot?.trim() ? [lastRoot] : [];
  } catch {
    return [];
  }
}

export default function ScanModal({
  visible: windowVisible,
  saved,
  settings,
  close,
  imported,
  registered,
  notify,
  report,
}: {
  visible: boolean;
  saved: () => void;
  settings: Settings;
  close: () => void;
  imported: (projects: Project[], paths: string[]) => void;
  registered: (project: Project) => void;
  notify: (text: string) => void;
  report: (error: unknown) => void;
}) {
  const [mode, setMode] = useState<'scan' | 'ai'>('scan');
  const [recentScanRoots, setRecentScanRoots] = useState(readRecentScanRoots);
  const [root, setRoot] = useState(recentScanRoots[0] ?? '');
  const [storageError, setStorageError] = useState(false);
  const [depth, setDepth] = useState(settings.scan_depth);
  const [limited, setLimited] = useState(false);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<ImportStatusFilter>('unimported');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<ScanProgress | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState<'scan' | 'register' | 'import' | null>(null);
  const busy = pending !== null;
  const [showConfig, setShowConfig] = useState(false);
  const [retry, setRetry] = useState(0);
  const rootRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [localError, setLocalError] = useState('');
  const scanRef = useRef<{ id: string; root: string } | null>(null);
  const closingRef = useRef(false);
  const initialized = useRef<string | null>(null);
  const allRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const scanning = progress?.status === 'scanning';
  const completed = progress?.status === 'completed';
  const isLastScanRoot = root === recentScanRoots[0];
  const isRecentScanRoot = recentScanRoots.includes(root);
  const candidates = completed ? progress.candidates : [];
  const terms = termsOf(query);
  const importedCount = candidates.filter((candidate) => candidate.imported).length;
  const counts = {
    unimported: candidates.length - importedCount,
    imported: importedCount,
    all: candidates.length,
  };
  const visible = candidates.filter(
    (candidate) =>
      (statusFilter === 'all' || candidate.imported === (statusFilter === 'imported')) &&
      matchesProject(candidate, terms),
  );
  const visibleIds = new Set(visible.map((candidate) => candidate.id));
  const eligible = visible.filter((candidate) => !candidate.imported);
  const selectedVisible = eligible.filter((candidate) => selected.has(candidate.id)).length;
  const hiddenSelected = candidates.filter(
    (candidate) => selected.has(candidate.id) && !visibleIds.has(candidate.id),
  ).length;
  const updating = candidates.filter(
    (candidate) => candidate.imported && selected.has(candidate.id),
  ).length;
  const importing = selected.size - updating;
  const selectionSummary = [
    importing ? t('导入 {{0}} 项', [importing]) : '',
    updating ? t('更新 {{0}} 项', [updating]) : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const submitLabel = updating ? (importing ? t('导入并更新') : t('更新档案')) : t('导入项目');
  const serviceCount = candidates.reduce(
    (count, candidate) =>
      count + components(candidate).filter((component) => component.runnable).length,
    0,
  );

  useEffect(() => {
    rootRef.current?.focus();
  }, []);
  useEffect(() => {
    if (mode !== 'scan' || !completed || !candidates.length) return;
    const find = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        event.shiftKey ||
        !(event.metaKey || event.ctrlKey) ||
        event.key.toLowerCase() !== 'f'
      )
        return;
      event.preventDefault();
      searchRef.current?.focus();
      searchRef.current?.select();
    };
    window.addEventListener('keydown', find);
    return () => window.removeEventListener('keydown', find);
  }, [mode, completed, candidates.length]);
  useEffect(() => {
    if (allRef.current)
      allRef.current.indeterminate = selectedVisible > 0 && selectedVisible < eligible.length;
  }, [selectedVisible, eligible.length, completed, mode]);
  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [statusFilter, query]);
  useEffect(() => {
    closingRef.current = false;
    return () => {
      closingRef.current = true;
      if (scanRef.current) void call('scan_cancel', { id: scanRef.current.id }).catch(() => {});
    };
  }, []);
  useEffect(() => {
    if (!progress || progress.status !== 'scanning') return;
    const scan = scanRef.current;
    let cancelled = false;
    let inFlight = false;
    const timer = setInterval(() => {
      if (inFlight) return;
      inFlight = true;
      call<ScanProgress>('scan_status', { id: progress.id })
        .then((result) => {
          if (cancelled) return;
          setProgress(result);
          if (result.status === 'completed' && initialized.current !== result.id) {
            initialized.current = result.id;
            if (scan?.id === result.id) {
              const roots = [
                ...new Set([scan.root, ...readRecentScanRoots(), ...recentScanRoots]),
              ].slice(0, recentScanRootsLimit);
              setRecentScanRoots(roots);
              try {
                localStorage.setItem(recentScanRootsKey, JSON.stringify(roots));
                setStorageError(false);
              } catch {
                setStorageError(true);
              }
            }
            setSelected(
              new Set(
                result.candidates
                  .filter(
                    (candidate) =>
                      !candidate.imported && !candidate.parent_path && !candidate.needs_review,
                  )
                  .map((candidate) => candidate.id),
              ),
            );
          }
        })
        .catch((error) => {
          if (!cancelled) {
            setLocalError(message(error));
            clearInterval(timer);
          }
        })
        .finally(() => {
          inFlight = false;
        });
    }, 350);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [progress?.id, progress?.status, recentScanRoots, retry]);

  function changeRoot(value: string) {
    setRoot(value);
    setLocalError('');
    if (progress) {
      if (scanRef.current) void call('scan_cancel', { id: scanRef.current.id }).catch(() => {});
      scanRef.current = null;
      setProgress(null);
      setSelected(new Set());
      setQuery('');
    }
  }
  function search(value: string) {
    setQuery(value);
    if (value.trim())
      setExpanded(
        new Set(
          candidates
            .filter((candidate) => matchesProject(candidate, termsOf(value)))
            .map((candidate) => candidate.id),
        ),
      );
  }
  async function start() {
    setPending('scan');
    initialized.current = null;
    setShowConfig(false);
    setLocalError('');
    setProgress(null);
    setSelected(new Set());
    setQuery('');
    setStatusFilter('unimported');
    setExpanded(new Set());
    try {
      const id = await call<string>('scan_start', { root, depth: limited ? depth : 0 });
      scanRef.current = { id, root };
      if (closingRef.current) {
        await call('scan_cancel', { id });
        return;
      }
      setProgress({
        id,
        status: 'scanning',
        visited: 0,
        entries: 0,
        current_path: root,
        candidates: [],
        warnings: [],
        incomplete: false,
      });
    } catch (error) {
      setLocalError(message(error));
    } finally {
      setPending(null);
    }
  }
  function toggle(id: string) {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function emptyResultsMessage() {
    if (!candidates.length) return t('未识别到项目，可选择更具体的目录或检查高级设置。');
    if (!counts[statusFilter]) {
      if (statusFilter === 'unimported') return t('本次扫描未发现未导入项目。');
      if (statusFilter === 'imported') return t('本次扫描未发现已导入项目。');
      return t('未识别到项目，可选择更具体的目录或检查高级设置。');
    }
    return t('没有匹配的项目或组件，试试其他关键词。');
  }
  return (
    <Modal
      title={t('发现本地项目')}
      wide
      className={`scan-dialog ${mode === 'ai' || progress ? 'scan-preview' : ''}`}
      close={close}
      busy={pending === 'import' || pending === 'register'}
      headerActions={
        <nav className="service-section-switch" aria-label={t('项目登记方式')}>
          <button
            type="button"
            aria-pressed={mode === 'scan'}
            disabled={busy}
            onClick={() => setMode('scan')}
          >
            <FolderSearch size={15} />
            {t('本地目录扫描')}
          </button>
          <button
            type="button"
            aria-pressed={mode === 'ai'}
            disabled={busy}
            onClick={() => setMode('ai')}
          >
            <Sparkles size={15} />
            {t('AI 助手一键登记')}
          </button>
        </nav>
      }
    >
      {mode === 'ai' ? (
        <>
          <div className="modal-body scan-ai-body">
            <AgentSkillSetup
              notify={notify}
              report={report}
              visible={windowVisible}
              saved={saved}
            />
          </div>
          <div className="modal-actions">
            <span className="flex-spacer" />
            <button type="button" className="button secondary" onClick={close}>
              {t('关闭')}
            </button>
          </div>
        </>
      ) : (
        <>
          {progress && (
            <div className="scan-source">
              <Folder size={15} />
              <code title={root}>{shortPath(root)}</code>
              <span>
                <ShieldCheck size={14} />
                {t('只读扫描，不执行命令')}
              </span>
              {!scanning && (
                <button
                  type="button"
                  className="text-button"
                  disabled={busy}
                  aria-expanded={showConfig}
                  aria-controls="scan-config"
                  onClick={() => setShowConfig(!showConfig)}
                >
                  {showConfig ? t('收起') : t('调整扫描范围')}
                  <ChevronDown size={14} />
                </button>
              )}
            </div>
          )}
          {(!progress || showConfig) && (
            <div id="scan-config" className="modal-body scan-config">
              {!progress && (
                <div className="scan-intro">
                  <FolderSearch size={21} />
                  <div>
                    <h3>{t('选择项目目录或包含多个项目的文件夹')}</h3>
                    <p>{t('自动识别项目边界，预览内部服务与共享组件后再导入。')}</p>
                  </div>
                </div>
              )}
              <label htmlFor="scan-root">
                {isLastScanRoot ? t('上次扫描目录') : t('扫描目录')}
              </label>
              <div className="directory-input">
                <Folder size={17} />
                <input
                  id="scan-root"
                  ref={rootRef}
                  placeholder="/Users/you/Projects"
                  value={root}
                  onChange={(event) => changeRoot(event.target.value)}
                  onKeyDown={(event) => {
                    if (
                      event.key === 'Enter' &&
                      !event.nativeEvent.isComposing &&
                      !event.repeat &&
                      root.trim() &&
                      !busy &&
                      !scanning
                    ) {
                      event.preventDefault();
                      void start();
                    }
                  }}
                  disabled={scanning || busy}
                />
                {recentScanRoots.length > 0 && (
                  <Select
                    aria-label={t('最近扫描')}
                    displayLabel={t('最近扫描')}
                    value={root}
                    options={recentScanRoots.map((path) => ({ value: path, label: path }))}
                    disabled={scanning || busy}
                    onValueChange={changeRoot}
                  />
                )}
                <button
                  className="button secondary small"
                  disabled={scanning || busy}
                  onClick={async () => {
                    try {
                      const value = await open({
                        directory: true,
                        multiple: false,
                        title: t('选择项目扫描目录'),
                      });
                      if (typeof value === 'string') changeRoot(value);
                    } catch (error) {
                      setLocalError(message(error));
                    }
                  }}
                >
                  {t('选择目录')}
                </button>
              </div>
              <div className="scan-mode">
                <span>
                  {limited
                    ? t('深度补扫 · 最多 {{0}} 层', [depth])
                    : t('按项目特征与模块声明发现本机服务')}
                </span>
                {!progress && (
                  <span>
                    <ShieldCheck size={14} />
                    {t('只读扫描，不执行命令')}
                  </span>
                )}
              </div>
              <details className="scan-advanced">
                <summary>{t('高级设置')}</summary>
                <div className="scan-options">
                  <label>
                    <input
                      type="checkbox"
                      checked={limited}
                      onChange={(event) => setLimited(event.target.checked)}
                      disabled={scanning || busy}
                    />
                    {t('深度补扫非标准目录')}
                  </label>
                  {limited && (
                    <Select
                      aria-label={t('扫描深度')}
                      value={String(depth)}
                      onValueChange={(value) => setDepth(Number(value))}
                      disabled={scanning || busy}
                      options={Array.from({ length: 12 }, (_, index) => ({
                        value: String(index + 1),
                        label: t('{{0}} 层', [index + 1]),
                      }))}
                    />
                  )}
                </div>
                <p className="field-hint">
                  {t(
                    '默认识别本机服务、开发服务器及相关组件，过滤纯原生客户端。非标准目录可补扫；补扫仍过滤客户端，并跳过依赖、构建和缓存，不跟随符号链接。',
                  )}
                </p>
              </details>
              {!progress && (
                <div className="scan-idle">
                  <p>
                    {t(
                      '支持 JS/TS、Java/Kotlin、Python、Rust、Go、.NET、PHP、Ruby、Dart/Flutter、Swift 和 C/C++',
                    )}
                  </p>
                  <span>
                    {t('仅收录本机服务与相关组件；纯移动端、桌面 GUI 和游戏工程不单独收录。')}
                  </span>
                </div>
              )}
            </div>
          )}
          {storageError && (
            <p className="field-hint" role="status">
              {t('本次扫描结果可用，但无法记住扫描目录。')}
            </p>
          )}

          {localError && (
            <div className="error-banner" role="alert">
              <span>{t(localError)}</span>
              {scanning && (
                <button
                  type="button"
                  className="button secondary small"
                  onClick={() => {
                    setLocalError('');
                    setRetry((n) => n + 1);
                  }}
                >
                  {t('重试')}
                </button>
              )}
            </div>
          )}
          {progress && (
            <div className="scan-results">
              <div className="scan-result-head" role="status">
                <span>
                  {scanning ? (
                    <>
                      <LoaderCircle className="spin" size={15} />
                      {t('正在识别项目边界')}
                    </>
                  ) : completed ? (
                    <>
                      <CheckCheck size={16} />
                      {progress.incomplete ? t('已发现部分结果') : t('扫描完成')} ·{' '}
                      {candidates.length} {t('个项目 ·')}
                      {serviceCount} {t('个服务候选')}
                    </>
                  ) : (
                    t('扫描已取消')
                  )}
                </span>
                <span>
                  {t('已检查')}
                  {progress.visited} {t('个目录 · 枚举')}
                  {progress.entries} {t('个条目')}
                </span>
              </div>
              {scanning && (
                <>
                  <div className="scan-progress">
                    <span />
                  </div>
                  <div className="current-path">{shortPath(progress.current_path)}</div>
                </>
              )}
              {completed && candidates.length > 0 && (
                <>
                  <div className="scan-search">
                    <div
                      className="scan-status-filter"
                      role="group"
                      aria-label={t('按导入状态筛选')}
                    >
                      {importStatusFilters.map(({ value, label }) => (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={statusFilter === value}
                          onClick={() => setStatusFilter(value)}
                        >
                          {t(label)} <span>{counts[value]}</span>
                        </button>
                      ))}
                    </div>
                    <div className="search-field">
                      <Search size={16} />
                      <input
                        ref={searchRef}
                        aria-label={t('搜索扫描结果')}
                        placeholder={t('搜索项目、路径、技术栈或内部服务…')}
                        value={query}
                        onChange={(event) => search(event.target.value)}
                      />
                      {query ? (
                        <button
                          className="icon-button"
                          aria-label={t('清空扫描搜索')}
                          onClick={() => {
                            search('');
                            searchRef.current?.focus();
                          }}
                        >
                          <X size={14} />
                        </button>
                      ) : (
                        <kbd>⌘ F</kbd>
                      )}
                    </div>
                  </div>
                  <div className="scan-selection">
                    {eligible.length > 0 && (
                      <label className="select-all">
                        <input
                          ref={allRef}
                          type="checkbox"
                          disabled={busy}
                          checked={selectedVisible === eligible.length}
                          onChange={(event) => {
                            const checked = event.target.checked;
                            setSelected((previous) => {
                              const next = new Set(previous);
                              for (const candidate of eligible) {
                                if (checked) next.add(candidate.id);
                                else next.delete(candidate.id);
                              }
                              return next;
                            });
                          }}
                        />
                        {t('选择当前结果中的未导入项目')}
                      </label>
                    )}
                    {terms.length > 0 && (
                      <span role="status">{t('匹配 {{0}} 项', [visible.length])}</span>
                    )}
                    <span className="flex-spacer" />
                    <button
                      className="text-button"
                      disabled={!selected.size || busy}
                      onClick={() => setSelected(new Set())}
                    >
                      {t('清空选择')}
                    </button>
                  </div>
                </>
              )}
              <div
                ref={listRef}
                className="candidate-list"
                role="region"
                aria-label={t('扫描项目结果')}
                tabIndex={0}
              >
                {visible.map((candidate) => {
                  const items = components(candidate);
                  const shown = terms.length ? items.filter((item) => matches(item, terms)) : items;
                  const services = items.filter((item) => item.runnable).length;
                  return (
                    <article
                      className={`candidate-group ${selected.has(candidate.id) ? 'checked' : ''}`}
                      key={candidate.id}
                    >
                      <div className="candidate">
                        <input
                          id={`candidate-${candidate.id}`}
                          type="checkbox"
                          aria-label={t('选择项目 {{0}}', [candidate.name])}
                          disabled={!completed || busy}
                          checked={selected.has(candidate.id)}
                          onChange={() => toggle(candidate.id)}
                        />
                        <ProjectGlyph type={candidate.project_type} small />
                        <div className="candidate-info">
                          <strong>
                            <label title={candidate.name} htmlFor={`candidate-${candidate.id}`}>
                              {candidate.name}
                            </label>
                            <span
                              className={
                                candidate.imported
                                  ? 'candidate-state'
                                  : 'candidate-state unimported'
                              }
                            >
                              {t(candidate.imported ? '已导入' : '未导入')}
                            </span>
                            {candidate.parent_path && (
                              <span className="candidate-state">{t('独立嵌套项目')}</span>
                            )}
                            {candidate.needs_review && (
                              <span className="candidate-state warning">{t('需要确认')}</span>
                            )}
                          </strong>
                          <span className="candidate-path" title={candidate.canonical_path}>
                            {shortPath(candidate.canonical_path)}
                          </span>
                          <span className="candidate-evidence">
                            {t(boundaryNames[candidate.boundary]) || t('项目')} · {services}{' '}
                            {t('个服务候选')}
                            {items.length > services
                              ? t(' · {{0}} 个共享组件', [items.length - services])
                              : ''}
                          </span>
                        </div>
                        <Tags project={candidate} />
                        {items.length > 0 && (
                          <button
                            className="icon-button component-toggle"
                            aria-label={t('{{0}} {{1}} 的组件', [
                              expanded.has(candidate.id) ? t('收起') : t('展开'),
                              candidate.name,
                            ])}
                            aria-expanded={expanded.has(candidate.id)}
                            onClick={() =>
                              setExpanded((previous) => {
                                const next = new Set(previous);
                                if (next.has(candidate.id)) next.delete(candidate.id);
                                else next.add(candidate.id);
                                return next;
                              })
                            }
                          >
                            <ChevronDown size={17} />
                          </button>
                        )}
                      </div>
                      {expanded.has(candidate.id) && (
                        <ul className="candidate-components">
                          {shown.map((item) => (
                            <li key={item.canonical_path}>
                              {item.runnable ? <SquareTerminal size={16} /> : <Folder size={16} />}
                              <div>
                                <strong>
                                  {item.name}
                                  <span className="candidate-state">
                                    {item.runnable ? t('服务候选') : t('共享组件')}
                                  </span>
                                  {item.needs_review && (
                                    <span className="candidate-state warning">{t('需核对')}</span>
                                  )}
                                  {item.imported &&
                                    item.canonical_path !== candidate.canonical_path && (
                                      <span className="candidate-state warning">
                                        {t('已有独立档案')}
                                      </span>
                                    )}
                                </strong>
                                <code title={item.canonical_path}>
                                  {shortPath(item.canonical_path)}
                                </code>
                                <span>
                                  {item.evidence.join(' · ')}
                                  {item.frameworks.length
                                    ? ` · ${item.frameworks.join(' / ')}`
                                    : ''}
                                </span>
                              </div>
                            </li>
                          ))}
                          {!shown.length && (
                            <li className="field-hint">
                              {t('当前关键词匹配项目信息，未匹配内部组件。')}
                            </li>
                          )}
                        </ul>
                      )}
                    </article>
                  );
                })}
                {completed && !visible.length && (
                  <div className="no-results">
                    <FolderSearch size={25} strokeWidth={1.5} />
                    <p>{emptyResultsMessage()}</p>
                    {terms.length > 0 ? (
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => {
                          search('');
                          searchRef.current?.focus();
                        }}
                      >
                        {t('清空扫描搜索')}
                      </button>
                    ) : (
                      candidates.length > 0 && (
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => setStatusFilter('all')}
                        >
                          {t('查看全部项目')}
                        </button>
                      )
                    )}
                  </div>
                )}
                {progress.status === 'cancelled' && (
                  <p className="no-results">{t('扫描已停止，未导入项目。')}</p>
                )}
                {scanning && (
                  <p className="no-results">
                    {t('正在收集清单与仓库信息，完成后可搜索并预览分组。')}
                  </p>
                )}
              </div>
              {progress.warnings.length > 0 && (
                <details className="scan-warnings" key={progress.id}>
                  <summary>{t('扫描提示（{{0}}）', [progress.warnings.length])}</summary>
                  <div className="scan-warning-list">
                    {progress.warnings.map((warning) => (
                      <p className="scan-warning" key={warning}>
                        {t(warning)}
                      </p>
                    ))}
                  </div>
                </details>
              )}
            </div>
          )}
          <div className="modal-actions">
            <span className="modal-hint" role="status">
              {completed
                ? selectionSummary || t('尚未选择项目')
                : t('服务候选仅作配置线索，不自动创建或启动')}
              {hiddenSelected > 0 && (
                <button
                  type="button"
                  className="text-button reveal-selection"
                  disabled={busy}
                  onClick={() => {
                    setStatusFilter('all');
                    search('');
                  }}
                >
                  {t('显示隐藏的 {{0}} 个已选项目', [hiddenSelected])}
                </button>
              )}
            </span>
            <button className="button secondary" disabled={busy} onClick={close}>
              {t('取消')}
            </button>
            {scanning ? (
              <button
                className="button secondary"
                onClick={async () => {
                  try {
                    await call('scan_cancel', { id: progress.id });
                  } catch (error) {
                    setLocalError(message(error));
                  }
                }}
              >
                {t('停止扫描')}
              </button>
            ) : (
              <>
                <button
                  className="button secondary"
                  disabled={!root.startsWith('/') || busy}
                  title={t('将上方目录直接登记为项目，适用于没有项目清单的目录。')}
                  onClick={async () => {
                    setPending('register');
                    setLocalError('');
                    try {
                      const input: ProjectRegisterInput = { path: root };
                      registered(await call<Project>('register_project', { input }));
                    } catch (error) {
                      setLocalError(message(error));
                    } finally {
                      setPending(null);
                    }
                  }}
                >
                  {pending === 'register' && <LoaderCircle size={15} className="spin" />}
                  {t('登记当前目录')}
                </button>
                <button
                  className={`button ${completed ? 'secondary' : 'primary'}`}
                  disabled={!root.trim() || busy}
                  onClick={() => void start()}
                >
                  {pending === 'scan' && <LoaderCircle size={15} className="spin" />}
                  {progress || isRecentScanRoot ? t('重新扫描') : t('开始扫描')}
                  <ArrowRight size={15} />
                </button>
                {completed && (
                  <button
                    className="button primary"
                    disabled={!selected.size || busy}
                    onClick={async () => {
                      setPending('import');
                      setShowConfig(false);
                      setLocalError('');
                      try {
                        imported(
                          await call<Project[]>('import_projects', {
                            scanId: progress.id,
                            ids: [...selected],
                          }),
                          candidates.filter((c) => selected.has(c.id)).map((c) => c.canonical_path),
                        );
                      } catch (error) {
                        setLocalError(message(error));
                      } finally {
                        setPending(null);
                      }
                    }}
                  >
                    {pending === 'import' && <LoaderCircle size={15} className="spin" />}
                    {submitLabel}
                  </button>
                )}
              </>
            )}
          </div>
        </>
      )}
    </Modal>
  );
}
