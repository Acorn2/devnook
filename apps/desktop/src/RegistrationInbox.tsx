import { useEffect, useState, useRef } from 'react';
import {
  ArrowRight,
  ChevronRight,
  ClipboardList,
  Clock3,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { call } from './api';
import { t } from './i18n';
import {
  kinds,
  operations,
  reviewRows,
  type Outcome,
  type Pending,
  type Review,
  type Warning,
} from './AiRegistration';

type Props = {
  visible: boolean;
  reload: number;
  saved: () => void;
  notify: (message: string) => void;
};
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const expired = '预览已失效或已使用，请重新预览';
function diagnostic(text?: string) {
  const prefix = '登记条件已改变，请重新预览：';
  return text?.startsWith(prefix) ? t(prefix + '{{0}}', [t(text.slice(prefix.length))]) : t(text);
}
function Warnings({ items }: { items: Warning[] }) {
  return items.length ? (
    <div className="ai-warnings">
      {items.map((w, i) => (
        <p className="warn" key={i}>
          {t('请在 DevNook 中为 {{0}} 补填密钥 {{1}}。', [w.service, w.secret_keys.join(', ')])}
        </p>
      ))}
    </div>
  ) : null;
}

export function ReviewContent({
  review,
  serviceOnly = false,
}: {
  serviceOnly?: boolean;
  review: Pick<Review, 'actions' | 'plan_summary' | 'warnings'>;
}) {
  const rows = reviewRows(review).filter((r) => !serviceOnly || r.kind === 'services');
  return (
    <>
      {!serviceOnly && (
        <div className="ai-counts">
          {Object.entries(operations).map(([value, label]) => (
            <span key={value} className={value}>
              {t(label)} {rows.filter((r) => r.action === value).length}
            </span>
          ))}
        </div>
      )}
      <div className="ai-changes">
        {rows.map((row, i) => (
          <div key={i} className="ai-change">
            <div className="ai-change-head">
              <span className={row.action}>{t(operations[row.action])}</span>
              <span>{t(kinds[row.kind])}</span>
              <strong>{row.name}</strong>
            </div>
            {row.launch && (
              <div className="ai-launch">
                <span>{t('更新后')}</span>
                <code>{row.launch.dir}</code>
                <code>{row.launch.command}</code>
              </div>
            )}
            {row.fields.length > 0 && (
              <dl>
                {row.fields.map(({ label, before, after }, index) => (
                  <div className="ai-diff" key={index}>
                    <dt>{label}</dt>
                    <dd>
                      {before !== null && (
                        <>
                          <code className="ai-before" aria-label={t('原值')}>
                            {before}
                          </code>
                          <ArrowRight aria-hidden size={13} />
                        </>
                      )}
                      <code aria-label={t('新值')}>{after}</code>
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        ))}
      </div>
      <Warnings items={review.warnings} />
    </>
  );
}

function Receipt({ outcome }: { outcome: Outcome }) {
  const ok = outcome.status === 'complete';
  return (
    <div className="ai-receipt" role="status">
      <strong className={ok ? 'ok' : 'warn'}>
        {ok
          ? t('已保存并核验，未启动服务。')
          : outcome.status === 'partial'
            ? t('仅部分保存，已完成的变更仍然有效。')
            : t('登记未完成')}
      </strong>
      {!ok && (
        <p>
          {diagnostic(outcome.error)}{' '}
          {outcome.failed_step &&
            t('失败步骤：{{0}} {{1}}', [
              t(kinds[outcome.failed_step.kind]),
              outcome.failed_step.name,
            ])}
        </p>
      )}
      {(
        [
          ['完成', outcome.completed],
          ['待处理', outcome.remaining],
        ] as const
      ).map(
        ([label, items]) =>
          items.length > 0 && (
            <p key={label}>
              {t(label)} ·{' '}
              {items
                .map(
                  (item) =>
                    t(kinds[item.kind]) + ' ' + item.name + ' (' + t(operations[item.action]) + ')',
                )
                .join(' · ')}
            </p>
          ),
      )}
      {!ok && <p>{t('请让助手重新核对已保存的条目，再预览未完成的部分。')}</p>}
      <Warnings items={outcome.warnings} />
    </div>
  );
}

export default function RegistrationInbox({ visible, reload, saved, notify }: Props) {
  const [items, setItems] = useState<Pending[] | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [error, setError] = useState('');
  const [refresh, request] = useState(0);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [deadline, setDeadline] = useState(0);
  const [now, setNow] = useState(Date.now);
  const locked = useRef(false);
  useEffect(() => {
    if (!visible) return;
    let stopped = false;
    let timer: number;
    async function load() {
      try {
        const result = await call<Pending[]>('registration_inbox');
        if (stopped) return;
        setItems(result);
        setProblem('');
      } catch (e) {
        if (!stopped) setProblem(errorText(e));
      }
      if (!stopped) timer = window.setTimeout(load, 4000);
    }
    void load();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [visible, reload, refresh]);
  useEffect(() => {
    if (!visible || !review) return;
    setNow(Date.now());
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(clock);
  }, [review, visible]);
  async function act(kind: 'review' | 'dismiss' | 'confirm', reviewId: string) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError('');
    setOutcome(null);
    try {
      if (kind === 'review') {
        const start = Date.now();
        const value = await call<Review>('registration_review', { reviewId });
        setDeadline(start + value.remaining * 1000);
        setNow(Date.now());
        setReview(value);
      } else {
        if (kind === 'confirm') {
          if (!review || review.review_id !== reviewId || Date.now() >= deadline)
            throw new Error(expired);
          const result = await call<Outcome>('registration_confirm', {
            reviewId,
            ticket: review.ticket,
          });
          setOutcome(result);
          notify(t(result.status === 'complete' ? '登记已保存' : '登记未完成'));
        } else await call('registration_dismiss', { reviewId });
        setItems((list) => list?.filter((p) => p.review_id !== reviewId) ?? null);
        setReview(null);
      }
    } catch (e) {
      setError(errorText(e));
      if (kind === 'confirm') setReview(null);
    } finally {
      if (kind === 'confirm') saved();
      setBusy(false);
      locked.current = false;
      request((n) => n + 1);
    }
  }
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  const stale = !!review && (!seconds || !items?.some((i) => i.review_id === review.review_id));
  const changed =
    review &&
    [
      review.actions.project,
      ...review.actions.services,
      ...review.actions.workspaces,
      ...review.actions.pages,
    ].some((item) => item.action !== 'keep');
  const empty = items?.length === 0 && !problem && !review && !outcome && !error;
  return (
    <section className={'ai-pane ai-inbox' + (empty ? ' empty' : '')} aria-label={t('登记预览')}>
      <div className="ai-head">
        <ClipboardList size={17} />
        <h2>{t('登记预览')}</h2>
        {empty && <span className="ai-empty">{t('暂无待确认的单项目预览。')}</span>}
        {!items && !problem && <span role="status">{t('正在初始化本地引擎…')}</span>}
        {!!items?.length && !review && (
          <span className="ai-count">{t('{{0}} 份待确认', [items.length])}</span>
        )}
        {review ? (
          <button
            className="button secondary small ai-end"
            disabled={busy}
            onClick={() => {
              setReview(null);
              setError('');
            }}
          >
            {t('返回列表')}
          </button>
        ) : (
          <button
            className="icon-button ai-end"
            aria-label={t('刷新预览')}
            title={t('刷新预览')}
            disabled={busy}
            onClick={() => request((n) => n + 1)}
          >
            <RefreshCw size={14} />
          </button>
        )}
      </div>
      {problem && (
        <p className="ai-error" role="alert">
          {t(problem)}
        </p>
      )}
      {error && (
        <p className="ai-error" role="alert">
          {diagnostic(error)}
        </p>
      )}
      {outcome && <Receipt outcome={outcome} />}
      {review ? (
        <div className="ai-review">
          <div className="ai-project">
            <strong>{review.plan_summary.project.name}</strong>
            <code>{review.plan_summary.project.path}</code>
          </div>
          <ReviewContent review={review} />
          <div className="ai-approval">
            {stale ? (
              <span role="alert" className="warn">
                {t(expired)}
              </span>
            ) : (
              <span>
                <Clock3 size={14} />
                {t('剩余 {{0}} 秒', [seconds])}
              </span>
            )}
            {!stale && <span>{changed ? t('只保存配置，不会启动服务。') : t('无需更改')}</span>}
            <button
              disabled={busy}
              className="button secondary small ai-end"
              onClick={() => void act('dismiss', review.review_id)}
            >
              {t('丢弃预览')}
            </button>
            {changed && (
              <button
                disabled={busy || !!problem || stale || !visible}
                className="button primary small"
                onClick={() => void act('confirm', review.review_id)}
              >
                <ShieldCheck size={15} />
                {t('确认保存')}
              </button>
            )}
          </div>
        </div>
      ) : (
        items?.map((p) => (
          <div className="ai-plan" key={p.review_id}>
            <div className="ai-project">
              <strong>{p.name}</strong>
              <code>{p.path}</code>
            </div>
            <span>
              {t('{{0}} 个服务', [p.services])} · {t('剩余 {{0}} 秒', [p.remaining])}
            </span>
            <button
              className="button secondary small"
              disabled={busy || !!problem}
              onClick={() => void act('review', p.review_id)}
            >
              {t('查看变更')}
              <ChevronRight size={14} />
            </button>
            <button
              className="icon-button"
              disabled={busy}
              title={t('丢弃预览')}
              aria-label={t('丢弃预览') + ' ' + p.name}
              onClick={() => void act('dismiss', p.review_id)}
            >
              <X size={14} />
            </button>
          </div>
        ))
      )}
    </section>
  );
}
