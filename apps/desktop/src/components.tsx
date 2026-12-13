import { t } from './i18n';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Copy, Folder, FolderSearch, LoaderCircle, ShieldCheck, X } from 'lucide-react';
import { typeNames, type Candidate } from './types';

export function Reading({ label }: { label: string }) {
  return (
    <div className="reading" role="status">
      <LoaderCircle className="spin" size={17} aria-hidden="true" />
      {label}
    </div>
  );
}

export function Modal({
  title,
  subtitle,
  children,
  close,
  wide = false,
  className = '',
  headerActions,
  busy = false,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  close: () => void;
  wide?: boolean;
  className?: string;
  headerActions?: ReactNode;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const subtitleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={subtitle ? subtitleId : undefined}
      className={`modal ${wide ? 'modal-wide' : ''} ${className}`}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onClick={(e) => {
        if (!busy && e.target === e.currentTarget) close();
      }}
    >
      <header className="modal-head">
        <div>
          <h2 id={titleId}>{title}</h2>
          {subtitle && <p id={subtitleId}>{subtitle}</p>}
        </div>
        {headerActions}
        <button
          type="button"
          className="icon-button"
          disabled={busy}
          aria-label={t('关闭对话框')}
          onClick={close}
        >
          <X size={17} />
        </button>
      </header>
      {children}
    </dialog>
  );
}

export function ProjectGlyph({ type, small = false }: { type: string; small?: boolean }) {
  return (
    <span
      className={`project-glyph type-${type.toLowerCase()} ${small ? 'small' : ''}`}
      aria-hidden="true"
    >
      {(
        {
          NODE: 'JS',
          JAVA: 'J',
          PYTHON: 'Py',
          RUST: 'Rs',
          GO: 'Go',
          DOTNET: 'C#',
          PHP: 'PHP',
          RUBY: 'Rb',
          DART: 'Dt',
          SWIFT: 'Sw',
          CPP: 'C++',
          MIXED: '{ }',
        } as Record<string, string>
      )[type] || <Folder size={22} />}
    </span>
  );
}

export function Tags({ project }: { project: Candidate }) {
  const labels = [
    t(typeNames[project.project_type]) || project.project_type,
    ...project.frameworks.slice(0, 3),
    ...(project.is_monorepo ? ['Monorepo'] : []),
  ];
  return (
    <div className="tags" title={labels.join(' · ')}>
      {labels.map((label, index) => (
        <span key={`${index}:${label}`}>{label}</span>
      ))}
    </div>
  );
}

function ProjectArtwork() {
  const id = useId();
  return (
    <svg className="project-art" viewBox="0 0 248 156" aria-hidden="true">
      <defs>
        <linearGradient id={id + 'back'} x2="0" y2="1">
          <stop stopColor="var(--folder-light)" />
          <stop offset="1" stopColor="var(--primary)" />
        </linearGradient>
        <linearGradient id={id + 'front'} x2="0.2" y2="1">
          <stop stopColor="var(--folder-light)" />
          <stop offset="1" stopColor="var(--folder-ink)" />
        </linearGradient>
      </defs>
      <g fill="var(--accent-line)">
        <path d="M34 62q0 8 8 8-8 0-8 8 0-8-8-8 8 0 8-8M199 28q0 11 11 11-11 0-11 11 0-11-11-11 11 0 11-11" />
        <circle cx="53" cy="110" r="2.5" />
        <circle cx="220" cy="84" r="2" />
      </g>
      <path
        fill={`url(#${id}back)`}
        d="M55 54Q55 44 65 44H96Q100 44 104 48L110 54H178Q188 54 188 64V119Q188 131 176 131H67Q55 131 55 119Z"
      />
      <g className="project-terminal">
        <rect
          x="79"
          y="24"
          width="98"
          height="80"
          rx="10"
          fill="var(--folder-terminal)"
          stroke="var(--folder-rim)"
        />
        <path d="M80 42h96" stroke="var(--highlight)" />
        <g fill="var(--folder-light)">
          <circle cx="89" cy="33" r="2" />
          <circle cx="96" cy="33" r="2" />
          <circle cx="103" cy="33" r="2" />
        </g>
        <path
          d="M93 53l7 6-7 6m13 0h11"
          fill="none"
          stroke="var(--on-accent)"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
      <path
        d="M51 86Q49 76 60 76H182Q193 76 191 87L186 123Q185 133 174 133H68Q57 133 56 122Z"
        fill={`url(#${id}front)`}
        stroke="var(--folder-rim)"
      />
      <path
        d="M107 103l-5 5 5 5m10-12-5 14m10-12 5 5-5 5"
        stroke="var(--on-accent)"
        strokeWidth="2.6"
        strokeLinecap="round"
        fill="none"
        opacity=".8"
      />
      <g className="project-play">
        <circle cx="176" cy="115" r="24" fill="var(--on-accent)" />
        <path d="M170 105q0-2 2-1l16 10q2 1 0 2l-16 10q-2 1-2-1Z" fill="var(--primary)" />
      </g>
    </svg>
  );
}

export function ProjectWelcome({ scan }: { scan: () => void }) {
  return (
    <section className="project-welcome">
      <div>
        <ProjectArtwork />
        <h2>{t('从这里启动本地服务')}</h2>
        <p>{t('导入项目后，不用打开 IDE 就能启动服务、看日志和查端口。')}</p>
        <button type="button" className="button primary" onClick={scan}>
          <FolderSearch size={17} />
          {t('扫描项目')}
        </button>
        <small>
          <ShieldCheck size={14} />
          {t('只读扫描，预览后再导入。服务需单独确认启动。')}
        </small>
      </div>
    </section>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  children,
}: {
  icon: ReactNode;
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <section className="empty-state">
      {icon}
      <h2>{title}</h2>
      {description && <p>{description}</p>}
      {children}
    </section>
  );
}

export function CopyButton({
  text,
  label,
  done,
  failed,
}: {
  text: string;
  label?: string;
  done: () => void;
  failed: (e: unknown) => void;
}) {
  return (
    <button
      type="button"
      className="icon-button"
      aria-label={label ?? t('复制路径')}
      title={label}
      onClick={async () => {
        try {
          if (!navigator.clipboard)
            throw new Error(t('当前窗口无法访问剪贴板，请手动选择文本复制。'));
          await navigator.clipboard.writeText(text);
          done();
        } catch (e) {
          failed(e);
        }
      }}
    >
      <Copy size={15} />
    </button>
  );
}
