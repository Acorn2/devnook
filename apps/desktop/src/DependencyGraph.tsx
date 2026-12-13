import { useState } from 'react';
import { ArrowRight, GitFork, SquareTerminal } from 'lucide-react';
import { Modal } from './components';
import { ServiceBadge } from './ServicesPage';
import { serviceChoiceLabels, serviceStateLabel } from './ServicePresentation';
import { dependencyLayout } from './DependencyLayout';
import Select from './Select';
import { t } from './i18n';
import type { Project, ServiceView, WorkspaceGroup } from './types';

// Positions and SVG coordinates share the same logical pixel grid.
const w = 190,
  h = 84,
  dx = w + 62,
  dy = h + 20;
type Point = { x: number; y: number };
function wire(a: Point, b: Point) {
  const x = a.x + w,
    y = a.y + h / 2,
    end = b.y + h / 2;
  if (b.x - a.x === dx) return `M${x} ${y} C${x + 34} ${y} ${b.x - 34} ${end} ${b.x} ${end}`;
  // Route long connections above intermediate columns.
  return `M${x} ${y} h14 Q${x + 24} ${y} ${x + 24} ${y - 10}
    V10 Q${x + 24} 2 ${x + 32} 2 H${b.x - 32}
    Q${b.x - 24} 2 ${b.x - 24} 10 V${end - 10}
    Q${b.x - 24} ${end} ${b.x - 14} ${end} H${b.x}`;
}
export default function DependencyGraph({
  projects,
  services,
  plan,
  close,
  inspect,
}: {
  projects: Project[];
  services: ServiceView[] | null;
  plan?: WorkspaceGroup;
  close: () => void;
  inspect: (view: ServiceView) => void;
}) {
  const [root, setRoot] = useState('');
  const [highlight, setHighlight] = useState('');
  const labels = serviceChoiceLabels(services ?? [], projects);
  const { index, layers, children, missing, isolated, unresolved, ids } = dependencyLayout(
    services ?? [],
    plan?.service_ids ?? (root ? [root] : undefined),
  );
  const positions = new Map<string, Point>();
  const rows = Math.max(0, ...layers.map((layer) => layer.length));
  layers.forEach((layer, col) =>
    layer.forEach((id, row) =>
      positions.set(id, { x: dx * col, y: 10 + ((rows - layer.length) / 2 + row) * dy }),
    ),
  );
  const focused = ids.has(highlight) ? highlight : '';
  const adjacent = new Set([
    focused,
    ...(children.get(focused) ?? []),
    ...(index.get(focused)?.definition.dependencies ?? []),
  ]);
  const projectsById = new Map(projects.map((p) => [p.id, p.name]));
  const name = (id: string) => labels.get(id) ?? id;
  function node(id: string) {
    const view = index.get(id);
    const point = positions.get(id);
    const deps = view?.definition.dependencies ?? [];
    const title =
      name(id) + (deps.length ? ' · ' + t('依赖于 {{0}}', [deps.map(name).join(', ')]) : '');
    return (
      <button
        key={id}
        className="dep-node"
        title={title}
        aria-label={
          title + ' · ' + (view ? serviceStateLabel(view.current_run?.state) : t('配置不可用'))
        }
        style={{
          width: w,
          height: h,
          ...(point ? { position: 'absolute', left: point.x, top: point.y } : {}),
        }}
        data-current={focused === id}
        data-faded={!!focused && !adjacent.has(id)}
        disabled={!view || !projectsById.has(view.definition.project_id)}
        onClick={() => view && inspect(view)}
        onFocus={() => setHighlight(id)}
        onBlur={() => setHighlight('')}
        onMouseEnter={() => setHighlight(id)}
        onMouseLeave={() => setHighlight('')}
      >
        {view ? (
          <>
            <small>
              <SquareTerminal size={13} />
              {projectsById.get(view.definition.project_id) ?? view.definition.project_id}
            </small>
            <strong>{view.definition.name}</strong>
            <ServiceBadge state={view.current_run?.state} />
          </>
        ) : (
          <strong>
            {t('配置不可用')} · {id}
          </strong>
        )}
      </button>
    );
  }
  return (
    <Modal wide title={t('服务依赖图')} className="dep-dialog" close={close}>
      <div className="dep-tools">
        {plan ? (
          <strong title={plan.name}>
            {plan.name} · {t('当前配置')}
          </strong>
        ) : (
          <Select
            aria-label={t('追溯服务依赖')}
            value={root}
            onValueChange={(id) => {
              setRoot(id);
              setHighlight('');
            }}
            options={[
              { value: '', label: t('全部服务') },
              ...Array.from(labels, ([value, label]) => ({ value, label })),
            ]}
          />
        )}
        <span>
          <GitFork size={14} />
          {t('依赖服务')}
          <ArrowRight size={15} />
          {t('下游服务')}
        </span>
      </div>
      <div className="dep-canvas" key={root}>
        {!services ? (
          <p role="status">{t('服务状态暂不可用。')}</p>
        ) : !ids.size ? (
          <p>{t('暂无服务')}</p>
        ) : (
          <>
            {!!missing.length && (
              <p role="alert">{t('部分服务配置不可用，依赖关系可能不完整。')}</p>
            )}
            {!!unresolved.length && (
              <p role="alert">
                {t('检测到循环依赖，以下服务无法分层。')} {unresolved.map(name).join('、')}
              </p>
            )}
            {!!layers.length && (
              <div
                className="dep-grid"
                style={{ width: dx * (layers.length - 1) + w, height: rows * dy }}
              >
                <svg aria-hidden="true" width="100%" height="100%">
                  {Array.from(children, ([source, targets]) =>
                    targets.map((target) => {
                      const a = positions.get(source),
                        b = positions.get(target);
                      if (!a || !b) return null;
                      const active = focused === source || focused === target;
                      return (
                        <g
                          key={JSON.stringify([source, target])}
                          opacity={focused && !active ? 0.2 : 1}
                          style={{ color: active ? 'var(--accent)' : 'var(--accent-line)' }}
                        >
                          <path
                            d={wire(a, b)}
                            fill="none"
                            stroke="currentColor"
                            strokeWidth={active ? 2.5 : 1.7}
                          />
                          <circle cx={a.x + w} cy={a.y + h / 2} r="3" fill="currentColor" />
                          <path
                            d={'M' + (b.x - 8) + ' ' + (b.y + h / 2 - 5) + 'l8 5 -8 5z'}
                            fill="currentColor"
                          />
                        </g>
                      );
                    }),
                  )}
                </svg>
                {Array.from(positions.keys(), node)}
              </div>
            )}
            {!!isolated.length && (
              <section>
                <h3>{t('无依赖关系')}</h3>
                <div>{isolated.map(node)}</div>
              </section>
            )}
          </>
        )}
      </div>
      <footer>{t('根据当前配置绘制。选择服务查看详情，实际启动顺序以确认页为准。')}</footer>
    </Modal>
  );
}
