import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { SquareTerminal, ChevronRight } from 'lucide-react';
import { call } from './api';
import { t } from './i18n';
import { projectServiceItems } from './ServicePresentation';
import { ServiceBadge } from './ServicesPage';
import type { Project, ServiceDraft, ServiceView } from './types';

type Drafts = Record<string, ServiceDraft[] | null>;

// Cache only discovery. Service state and actual listening ports always come
// from the live snapshot. Refreshing or importing invalidates the cache.
export function useProjectDrafts(projects: Project[], enabled: boolean) {
  const [generation, setGeneration] = useState(0);
  const [cache, setCache] = useState<{ key: string; data: Drafts }>();
  const key = useMemo(
    () =>
      JSON.stringify([
        generation,
        projects.map((p) => [p.id, p.canonical_path, p.components?.map((c) => c.canonical_path)]),
      ]),
    [projects, generation],
  );
  const current = cache?.key === key ? cache.data : undefined;
  const pending = useRef<{ key: string } | null>(null);
  useEffect(() => {
    if (!enabled || current || !projects.length) {
      if (pending.current?.key !== key) pending.current = null;
      return;
    }
    // A focus or refresh can replace the project array while this same batch is in flight.
    if (pending.current?.key === key) return;
    const request = { key };
    pending.current = request;
    void call<Drafts>('project_service_drafts', { projectIds: projects.map((p) => p.id) })
      .catch(() => ({}))
      .then((data) => {
        if (pending.current !== request) return;
        pending.current = null;
        setCache({ key, data });
      });
  }, [enabled, key, current, projects]);
  return { drafts: current, invalidate: () => setGeneration((n) => n + 1) };
}

interface Props {
  project: Project;
  saved: ServiceView[] | null;
  drafts: ServiceDraft[] | null | undefined;
  ports: Map<string, Set<number>> | null;
  disabled: boolean;
  open: (id?: string) => void;
}

export function ProjectServices({ project, saved, drafts, ports, disabled, open }: Props) {
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const panelId = useId();
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const rows = projectServiceItems(project.canonical_path, saved ?? [], drafts ?? []);
  const total = saved && drafts ? rows.length : null;
  const label = t('查看 {{0}} 的服务', [project.name]);
  function cancel() {
    window.clearTimeout(timer.current);
  }
  function close() {
    cancel();
    setAnchor(null);
  }
  function show() {
    cancel();
    if (!disabled && trigger.current) setAnchor(trigger.current.getBoundingClientRect());
  }
  function leave() {
    cancel();
    timer.current = window.setTimeout(() => {
      if (!panel.current?.contains(document.activeElement)) close();
    }, 160);
  }
  useEffect(() => {
    if (disabled) close();
    return cancel;
  }, [disabled]);
  useEffect(() => {
    if (!anchor) return;
    function outside(e: Event) {
      if (
        e.target instanceof Node &&
        (panel.current?.contains(e.target) || trigger.current?.contains(e.target))
      )
        return;
      close();
    }
    function escape(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      if (panel.current?.contains(document.activeElement)) trigger.current?.focus();
      close();
    }
    // Keyboard focus can remain in a preview as the pointer moves to another project.
    function otherTrigger(e: Event) {
      if (e.target instanceof Element && e.target.closest('.project-service-trigger')) outside(e);
    }
    document.addEventListener('pointerover', otherTrigger);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape);
    window.addEventListener('scroll', outside, true);
    window.addEventListener('resize', close);
    window.addEventListener('blur', close);
    return () => {
      document.removeEventListener('pointerover', otherTrigger);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('scroll', outside, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('blur', close);
    };
  }, [anchor]);
  const width = 320;
  const above =
    anchor &&
    innerHeight - anchor.bottom < Math.min(320, 95 + rows.length * 36) &&
    anchor.top > innerHeight - anchor.bottom;
  return (
    <>
      <button
        type="button"
        ref={trigger}
        className="text-button project-service-trigger"
        disabled={disabled}
        aria-label={total === null ? label : t('{{0}}，共 {{1}} 个服务', [label, total])}
        aria-expanded={!!anchor}
        aria-controls={anchor ? panelId : undefined}
        onMouseEnter={() => {
          cancel();
          timer.current = window.setTimeout(show, 300);
        }}
        onMouseLeave={leave}
        onFocus={(e) => {
          if (e.currentTarget.matches(':focus-visible')) show();
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            show();
            requestAnimationFrame(() => panel.current?.querySelector('button')?.focus());
          }
        }}
        onClick={() => {
          close();
          open();
        }}
      >
        <SquareTerminal size={14} />
        <span>{t('服务')}</span>
        <b className="project-service-count" data-empty={!total}>
          {total ?? '—'}
        </b>
      </button>
      {anchor &&
        !disabled &&
        createPortal(
          <div
            id={panelId}
            ref={panel}
            role="group"
            aria-label={label}
            className="project-service-popover"
            style={{
              width,
              left: Math.max(8, Math.min(anchor.left, innerWidth - width - 8)),
              maxHeight: Math.min(320, (above ? anchor.top : innerHeight - anchor.bottom) - 14),
              ...(above ? { bottom: innerHeight - anchor.top + 5 } : { top: anchor.bottom + 5 }),
            }}
            onMouseEnter={cancel}
            onMouseLeave={leave}
            onKeyDown={(e) => {
              if (
                e.key === 'Tab' &&
                ((e.shiftKey && e.target === panel.current?.querySelector('button')) ||
                  (!e.shiftKey && e.target === panel.current?.lastElementChild))
              ) {
                trigger.current?.focus();
                close();
                if (e.shiftKey) e.preventDefault();
              }
            }}
          >
            <header>
              <strong title={project.name}>{project.name}</strong>
              <span>
                {t('服务')} · {total ?? '—'}
              </span>
            </header>
            <div className="project-service-list">
              {saved === null ? (
                <p>{t('服务状态暂不可用。')}</p>
              ) : drafts === undefined ? (
                <p>{t('正在读取启动建议…')}</p>
              ) : drafts === null ? (
                <p>{t('启动建议不可用，请刷新重试。')}</p>
              ) : !total ? (
                <p>{t('暂无服务')}</p>
              ) : null}
              {saved &&
                rows.map((row) => {
                  const name = row.draft && row.name === '根目录启动' ? t('根目录启动') : row.name;
                  const numbers = Array.from(ports?.get(row.id) ?? [])
                    .sort((a, b) => a - b)
                    .map((n) => ':' + n)
                    .join(' ');
                  return (
                    <button
                      type="button"
                      className="project-service-item"
                      key={row.id}
                      onClick={() => open(row.id)}
                    >
                      <span title={name}>{name}</span>
                      {numbers && <code title={numbers}>{numbers}</code>}
                      {row.draft ? (
                        <small className="service-badge state-stopped">{t('待配置')}</small>
                      ) : (
                        <ServiceBadge state={row.state} compact />
                      )}
                    </button>
                  );
                })}
              {saved && !ports && <p>{t('监听状态未获取')}</p>}
            </div>
            <button type="button" className="project-service-more" onClick={() => open()}>
              {t('打开项目服务')}
              <ChevronRight size={14} />
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}
