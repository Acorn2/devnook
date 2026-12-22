import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { open } from '@tauri-apps/plugin-dialog';
import { ArrowUpRight, ChevronDown, FileText, Plus, Link2, ExternalLink } from 'lucide-react';
import { call } from './api';
import { t } from './i18n';
import { projectPageService, relativeHtmlSelection } from './ProjectPagePresentation';
import Select from './Select';
import type {
  Project,
  ProjectPage,
  ProjectPageInput,
  ProjectPageKind,
  ServiceDefinition,
  ServiceView,
} from './types';

const pageTarget = (project: Project, page: ProjectPage, services: readonly ServiceDefinition[]) =>
  page.kind === 'LOCAL_HTML'
    ? `HTML · ${page.relative_path}`
    : `${projectPageService(project.id, page, services) || t('关联服务')} · ${page.relative_path}`;

export async function openPage(
  project: Project,
  page: ProjectPage,
  notify: (message: string) => void,
) {
  await call<string>('open_project_page', { projectId: project.id, pageId: page.id });
  notify(t('已请求打开 {{0}}', [page.name]));
}

export function ProjectPagesMenu({
  project,
  services,
  disabled,
  manage,
  customLink,
  report,
  notify,
}: {
  project: Project;
  services: readonly ServiceDefinition[];
  disabled: boolean;
  manage: () => void;
  customLink?: (id: string) => void;
  report: (error: unknown) => void;
  notify: (message: string) => void;
}) {
  const pages = customLink ? [] : (project.pages ?? []);
  const links = customLink ? (project.custom_links ?? []) : [];
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [position, setPosition] = useState<CSSProperties>({});
  const multiple = pages.length > 1 || links.length > 0;
  const visible = multiple && expanded && !disabled;

  function close(restore = false) {
    setExpanded(false);
    if (restore) trigger.current?.focus();
  }

  useLayoutEffect(() => {
    if (!visible || !trigger.current || !menu.current) return;
    const bounds = trigger.current.getBoundingClientRect();
    const width = Math.min(
      20 * parseFloat(getComputedStyle(document.documentElement).fontSize),
      innerWidth - 16,
    );
    menu.current.style.width = `${width}px`;
    const below = innerHeight - bounds.bottom - 14;
    const above = bounds.top - 14;
    const upwards = below < menu.current.scrollHeight && above > below;
    setPosition({
      width,
      maxHeight: Math.max(0, upwards ? above : below),
      left: Math.max(8, Math.min(bounds.right - width, innerWidth - width - 8)),
      ...(upwards ? { bottom: innerHeight - bounds.top + 6 } : { top: bounds.bottom + 6 }),
    });
    menu.current.querySelector('button')?.focus();
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    const outside = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      if (!trigger.current?.contains(event.target) && !menu.current?.contains(event.target))
        close();
    };
    const moved = (event: Event) => {
      if (!(event.target instanceof Node) || !menu.current?.contains(event.target)) close();
    };
    document.addEventListener('pointerdown', outside);
    window.addEventListener('resize', moved);
    window.addEventListener('scroll', moved, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('resize', moved);
      window.removeEventListener('scroll', moved, true);
    };
  }, [visible]);

  useEffect(() => {
    if (disabled || !multiple) setExpanded(false);
  }, [disabled, multiple]);

  async function launch(page: ProjectPage) {
    close(true);
    setBusy(true);
    try {
      await openPage(project, page, notify);
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  }

  if (!pages.length && !links.length) return null;
  const title = customLink
    ? t('{{0}} 的更多链接', [project.name])
    : multiple
      ? t('项目页面')
      : t('打开页面 {{0}}', [pages[0].name]);
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={
          customLink
            ? 'text-button project-pages-trigger custom-links-trigger'
            : 'text-button project-pages-trigger'
        }
        title={title}
        aria-label={title}
        aria-expanded={multiple ? visible : undefined}
        aria-controls={visible ? menuId : undefined}
        disabled={disabled || busy}
        onClick={() => {
          if (!multiple) void launch(pages[0]);
          else setExpanded(!visible);
        }}
        onKeyDown={(event) => {
          if (multiple && event.key === 'ArrowDown') {
            event.preventDefault();
            setExpanded(true);
          }
        }}
      >
        {customLink ? <Link2 size={16} /> : <FileText size={15} />}
        <span>{customLink ? t('更多链接') : multiple ? t('页面') : pages[0].name}</span>
        {!customLink && multiple && <ChevronDown size={12} />}
      </button>
      {visible &&
        createPortal(
          <div
            ref={menu}
            id={menuId}
            className="select-menu project-pages-menu"
            role="group"
            aria-label={title}
            style={position}
            onBlur={(event) => {
              if (
                event.relatedTarget instanceof Node &&
                !event.currentTarget.contains(event.relatedTarget) &&
                !trigger.current?.contains(event.relatedTarget)
              )
                close();
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                close(true);
              } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                const items = Array.from(event.currentTarget.querySelectorAll('button'));
                const index = items.indexOf(document.activeElement as HTMLButtonElement);
                const offset = event.key === 'ArrowDown' ? 1 : -1;
                items[(index + offset + items.length) % items.length]?.focus();
              }
            }}
          >
            {links.map((link) => (
              <button
                key={link.id}
                type="button"
                className="open-with-action project-pages-menu-item"
                title={link.url}
                onClick={() => {
                  close(true);
                  customLink?.(link.id);
                }}
              >
                <ExternalLink size={15} />
                <span>
                  <strong>{link.name}</strong>
                  <small>{link.url}</small>
                </span>
              </button>
            ))}
            {pages.map((page) => (
              <button
                type="button"
                className="open-with-action project-pages-menu-item"
                key={page.id}
                onClick={() => void launch(page)}
              >
                <FileText size={15} />
                <span>
                  <strong>{page.name}</strong>
                  <small>{pageTarget(project, page, services)}</small>
                </span>
              </button>
            ))}
            <button
              type="button"
              className="open-with-action project-pages-menu-manage"
              onClick={() => {
                close(true);
                manage();
              }}
            >
              {customLink ? t('管理链接') : t('管理页面')}
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}

export function ProjectPagesEditor({
  project,
  changed,
  notify,
}: {
  project: Project;
  changed: (project: Project) => void;
  notify: (message: string) => void;
}) {
  const [draft, setDraft] = useState<ProjectPageInput | null>(null);
  const [services, setServices] = useState<ServiceDefinition[] | null>(null);
  const [serviceError, setServiceError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pages = project.pages ?? [];
  const local = draft?.kind === 'LOCAL_HTML';
  const serviceField = useId();
  const pageForm = useRef<HTMLFormElement>(null);
  const editingPage = !!draft;
  useLayoutEffect(() => {
    if (!editingPage) return;
    pageForm.current?.querySelector('input')?.focus({ preventScroll: true });
    pageForm.current?.scrollIntoView({ block: 'nearest' });
  }, [editingPage, draft?.id]);

  useEffect(() => {
    let active = true;
    call<ServiceView[]>('list_services').then(
      (views) => {
        if (active)
          setServices(
            views
              .map((view) => view.definition)
              .filter((service) => service.project_id === project.id),
          );
      },
      (error) => {
        if (active) setServiceError(error instanceof Error ? error.message : String(error));
      },
    );
    return () => {
      active = false;
    };
  }, [project.id]);

  async function perform(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="modal-body project-pages-editor" aria-label={t('项目页面')}>
      <div className="project-pages-editor-heading">
        <h3>{t('项目页面')}</h3>
        {!draft && (
          <button
            type="button"
            className="button secondary small"
            disabled={busy || pages.length >= 32}
            onClick={() => {
              setError('');
              setDraft({
                project_id: project.id,
                name: '',
                kind: 'LOCAL_HTML',
                relative_path: '',
                description: '',
              });
            }}
          >
            <Plus size={15} />
            {t('添加页面')}
          </button>
        )}
      </div>
      {pages.length === 0 && !draft && <p className="field-hint">{t('还没有快捷页面。')}</p>}
      {pages.length > 0 && (
        <ul className="project-pages-list">
          {pages.map((page) => (
            <li key={page.id}>
              <div className="project-page-label">
                <strong>{page.name}</strong>
                <small>{pageTarget(project, page, services ?? [])}</small>
                {page.description && <small>{page.description}</small>}
              </div>
              <div className="project-page-actions">
                <button
                  type="button"
                  className="text-button"
                  disabled={busy}
                  onClick={() => void perform(() => openPage(project, page, notify))}
                >
                  <ArrowUpRight size={14} />
                  {t('打开')}
                </button>
                <button
                  type="button"
                  className="text-button"
                  disabled={busy}
                  onClick={() => {
                    setError('');
                    const { id, name, kind, relative_path, service_id, description } = page;
                    setDraft({
                      id,
                      project_id: project.id,
                      name,
                      kind,
                      relative_path,
                      service_id,
                      description,
                    });
                  }}
                >
                  {t('编辑')}
                </button>
                <button
                  type="button"
                  className="text-button danger-text"
                  disabled={busy}
                  onClick={() =>
                    void perform(async () => {
                      changed(
                        await call<Project>('remove_project_page', {
                          projectId: project.id,
                          pageId: page.id,
                        }),
                      );
                      if (draft?.id === page.id) setDraft(null);
                      notify(t('页面已删除'));
                    })
                  }
                >
                  {t('删除')}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {draft && (
        <form
          ref={pageForm}
          className="form-stack project-page-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (busy) return;
            void perform(async () => {
              changed(await call<Project>('save_project_page', { input: draft }));
              setDraft(null);
              notify(t('页面已保存'));
            });
          }}
        >
          <label>
            {t('页面名称')}
            <input
              required
              maxLength={80}
              value={draft.name}
              disabled={busy}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            />
          </label>
          <div className="form-field">
            <label htmlFor={`${serviceField}-kind`}>{t('页面类型')}</label>
            <Select
              id={`${serviceField}-kind`}
              aria-label={t('页面类型')}
              value={draft.kind}
              disabled={busy}
              options={[
                { value: 'LOCAL_HTML', label: t('本地 HTML 文件') },
                { value: 'SERVICE_PATH', label: t('服务页面路径') },
              ]}
              onValueChange={(value) =>
                setDraft({
                  ...draft,
                  kind: value as ProjectPageKind,
                  relative_path: '',
                  service_id: undefined,
                })
              }
            />
          </div>
          {!local && (
            <div className="form-field">
              <label htmlFor={serviceField}>{t('关联服务')}</label>
              <Select
                id={serviceField}
                aria-label={t('关联服务')}
                value={draft.service_id || ''}
                disabled={busy || !services?.length}
                options={(services ?? []).map((service) => ({
                  value: service.id,
                  label: service.name,
                }))}
                onValueChange={(value) => setDraft({ ...draft, service_id: value })}
              />
              {serviceError ? (
                <span role="alert" className="field-hint">
                  {t(serviceError)}
                </span>
              ) : services?.length === 0 ? (
                <span className="field-hint">{t('本项目暂无已登记服务。')}</span>
              ) : (
                services &&
                draft.service_id &&
                !services.some((service) => service.id === draft.service_id) && (
                  <span className="field-hint">{t('服务配置不存在或已归档')}</span>
                )
              )}
            </div>
          )}
          <div className="form-field">
            <label htmlFor={`${serviceField}-path`}>
              {local ? t('项目内 HTML 路径') : t('服务页面路径')}
            </label>
            <div className="project-page-file-input">
              <input
                id={`${serviceField}-path`}
                required
                maxLength={512}
                disabled={busy}
                value={draft.relative_path}
                placeholder={local ? 'reports/dashboard.html' : '/docs'}
                onChange={(event) => setDraft({ ...draft, relative_path: event.target.value })}
              />
              {local && (
                <button
                  type="button"
                  className="button secondary small"
                  disabled={busy}
                  onClick={() =>
                    void perform(async () => {
                      const file = await open({
                        multiple: false,
                        defaultPath: project.canonical_path,
                        filters: [{ name: 'HTML', extensions: ['html', 'htm'] }],
                        title: t('选择项目内 HTML 文件'),
                      });
                      if (typeof file !== 'string') return;
                      const relative = relativeHtmlSelection(project.canonical_path, file);
                      if (!relative) throw new Error('请选择项目目录内的 HTML 文件');
                      setDraft({ ...draft, relative_path: relative });
                    })
                  }
                >
                  {t('选择文件')}
                </button>
              )}
            </div>
          </div>
          <label>
            {t('说明（可选）')}
            <input
              maxLength={160}
              value={draft.description}
              disabled={busy}
              onChange={(event) => setDraft({ ...draft, description: event.target.value })}
            />
          </label>
          <div className="project-page-actions">
            <button
              type="button"
              className="button secondary small"
              disabled={busy}
              onClick={() => {
                setDraft(null);
                setError('');
              }}
            >
              {t('取消')}
            </button>
            <button
              type="submit"
              className="button primary small"
              disabled={
                busy || (!local && !services?.some((service) => service.id === draft.service_id))
              }
            >
              {t('保存页面')}
            </button>
          </div>
        </form>
      )}
      {error && (
        <p className="error-banner" role="alert">
          {t(error)}
        </p>
      )}
    </section>
  );
}
