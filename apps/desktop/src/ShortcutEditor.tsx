import { useLayoutEffect, useState, useRef } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  FolderPlus,
  Palette,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { Modal } from './components';
import Select from './Select';
import { t } from './i18n';
import { english } from './locales/en';
import {
  covers,
  symbols,
  currentGroup,
  movePin,
  updateGroupPins,
  type Pin as PinItem,
  type PinGroups,
  type Shortcut,
} from './WorkbenchModel';
import { shortcutArt, symbolIcons } from './ShortcutArt';

const coverNames = ['自动配色', '蓝色', '紫色', '青色', '琥珀色', '玫红', '橙色'];
const symbolNames = ['默认图标', '代码图标', '网页图标', '数据库图标', '终端图标', '方案图标'];

function EntryLabel({
  item,
  pin,
  label,
}: {
  item?: Shortcut;
  pin?: PinItem;
  label: (item: Shortcut) => string;
}) {
  if (!item) return <span className="pin-name">{t('入口暂不可用')}</span>;
  const { Icon, color } = shortcutArt(item, pin);
  const title = label(item);
  const context =
    item.kind === 'service'
      ? title.replace(' / ' + item.name, '')
      : item.kind === 'plan'
        ? t('启动方案')
        : t('项目');
  return (
    <>
      <span className="quick-icon" data-color={color} aria-hidden="true">
        <Icon size={16} />
      </span>
      <span className="pin-name" title={title}>
        <strong>{item.name}</strong>
        <small>{context}</small>
      </span>
    </>
  );
}

interface Props {
  value: PinGroups;
  suggestions: PinItem[];
  entries: Shortcut[];
  label: (item: Shortcut) => string;
  close: () => void;
  save: (next: PinGroups) => void;
}

export default function ShortcutEditor({ value, suggestions, entries, label, close, save }: Props) {
  const [draft, setDraft] = useState(value);
  const [query, setQuery] = useState('');
  const [custom, setCustom] = useState('');
  const [action, setAction] = useState<'new' | 'rename' | 'remove' | null>(null);
  const [name, setName] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const reveal = useRef<number | null>(null);
  const [initialSuggestions] = useState(suggestions);
  const group = currentGroup(draft);
  const pins = group.pins ?? initialSuggestions;
  useLayoutEffect(() => {
    if (reveal.current === null) return;
    list.current?.children[reveal.current]?.scrollIntoView({ block: 'nearest' });
    reveal.current = null;
  }, [pins, custom]);
  const index = new Map(entries.map((s) => [s.key, s]));
  const pinned = new Set(pins.map((pin) => pin.key));
  const available = entries.filter(
    (item) =>
      !pinned.has(item.key) && label(item).toLowerCase().includes(query.trim().toLowerCase()),
  );
  const reserved = ['快捷入口', '最近启动', english.快捷入口, english.最近启动];
  const nextName = name.trim();
  const duplicate = [
    ...reserved,
    ...draft.groups.filter((g) => action !== 'rename' || g !== group).map((g) => g.name),
  ].some((other) => other.toLowerCase() === nextName.toLowerCase());
  const cancelAction = () => setAction(null);
  function switchGroup(active: string, groups = draft.groups) {
    setDraft({ active, groups });
    setAction(null);
    setQuery('');
    setCustom('');
  }
  function applyName() {
    if (!nextName || duplicate) return;
    const groups =
      action === 'new'
        ? [...draft.groups, { name: nextName, pins: [] }]
        : draft.groups.map((g) => (g === group ? { ...g, name: nextName } : g));
    switchGroup(nextName, groups);
    requestAnimationFrame(() => search.current?.focus());
  }
  function update(next: PinItem[], showIndex?: number) {
    reveal.current = showIndex ?? null;
    setDraft(updateGroupPins(draft, next));
  }
  return (
    <Modal
      title={t('管理快捷入口')}
      subtitle={t('按任务分组，切换分组不会启停服务。')}
      close={action ? cancelAction : close}
      className="pin-editor shortcut-editor"
      wide
    >
      <div className="pin-toolbar">
        {action === 'remove' ? (
          <>
            <span role="alert" title={group.name}>
              {t('移除分组「{{0}}」？项目和服务会保留。', [group.name])}
            </span>
            <button className="button secondary small" onClick={cancelAction}>
              {t('取消')}
            </button>
            <button
              className="button danger small"
              onClick={() =>
                switchGroup(
                  '',
                  draft.groups.filter((g) => g !== group),
                )
              }
            >
              {t('确认移除')}
            </button>
          </>
        ) : action ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              applyName();
            }}
          >
            <label htmlFor="pin-group-name">
              {action === 'new' ? t('新建分组') : t('重命名分组')}
            </label>
            <input
              autoFocus
              id="pin-group-name"
              autoComplete="off"
              maxLength={32}
              placeholder={t('分组名称')}
              value={name}
              aria-invalid={duplicate}
              onChange={(e) => setName(e.target.value)}
            />
            {duplicate && <span role="alert">{t('分组名称已被使用')}</span>}
            <button
              type="button"
              className="icon-button"
              aria-label={t('取消')}
              onClick={cancelAction}
            >
              <X size={16} />
            </button>
            <button
              className="button primary small"
              type="submit"
              disabled={!nextName || duplicate}
            >
              <Check size={14} />
              {action === 'new' ? t('创建分组') : t('确认名称')}
            </button>
          </form>
        ) : (
          <>
            <Select
              aria-label={t('入口分组')}
              value={group.name}
              options={draft.groups.map((g) => ({ value: g.name, label: g.name || t('快捷入口') }))}
              onValueChange={switchGroup}
            />
            {group.name && (
              <>
                <button
                  className="icon-button"
                  aria-label={t('重命名分组')}
                  title={t('重命名分组')}
                  onClick={() => {
                    setName(group.name);
                    setAction('rename');
                  }}
                >
                  <Pencil size={15} />
                </button>
                <button
                  className="icon-button"
                  aria-label={t('移除分组')}
                  title={t('移除分组')}
                  onClick={() => setAction('remove')}
                >
                  <Trash2 size={15} />
                </button>
              </>
            )}
            <button
              className="button secondary small pin-create"
              onClick={() => {
                setName('');
                setAction('new');
              }}
            >
              <FolderPlus size={15} />
              {t('新建分组')}
            </button>
          </>
        )}
      </div>
      <div className="pin-columns" inert={!!action} key={group.name}>
        <section>
          <h3>
            <Pin size={14} />
            {t('已固定')} <span>{pins.length}</span>
          </h3>
          <div className="pin-list" ref={list}>
            {!pins.length && <p>{t('从右侧选择入口，添加到当前分组。')}</p>}
            {pins.map((pin, i) => {
              const item = index.get(pin.key);
              const change = (patch: Partial<PinItem>) =>
                update(pins.map((p) => (p === pin ? { ...p, ...patch } : p)));
              return (
                <div key={pin.key}>
                  <div className="pin-row">
                    <EntryLabel item={item} pin={pin} label={label} />
                    <button
                      className="icon-button"
                      aria-label={t('入口外观')}
                      title={t('入口外观')}
                      aria-expanded={custom === pin.key}
                      onClick={() => {
                        reveal.current = i;
                        setCustom(custom === pin.key ? '' : pin.key);
                      }}
                    >
                      <Palette size={15} />
                    </button>
                    <button
                      className="icon-button"
                      disabled={i === 0}
                      aria-label={t('上移')}
                      title={t('上移')}
                      onClick={() => update(movePin(pins, i, i - 1), i - 1)}
                    >
                      <ArrowUp size={15} />
                    </button>
                    <button
                      className="icon-button"
                      disabled={i === pins.length - 1}
                      aria-label={t('下移')}
                      title={t('下移')}
                      onClick={() => update(movePin(pins, i, i + 1), i + 1)}
                    >
                      <ArrowDown size={15} />
                    </button>
                    <button
                      className="icon-button"
                      aria-label={t('取消固定')}
                      title={t('取消固定')}
                      onClick={() => {
                        update(pins.filter((p) => p !== pin));
                        if (custom === pin.key) setCustom('');
                      }}
                    >
                      <PinOff size={15} />
                    </button>
                  </div>
                  {custom === pin.key && (
                    <div className="pin-art">
                      <div>
                        {covers.map((cover, j) => (
                          <button
                            key={cover}
                            data-color={cover === 'auto' ? 'neutral' : cover}
                            title={t(coverNames[j])}
                            aria-label={t(coverNames[j])}
                            aria-pressed={cover === (pin.cover ?? 'auto')}
                            onClick={() => change({ cover })}
                          >
                            <i />
                          </button>
                        ))}
                      </div>
                      <div>
                        {symbols.map((symbol, j) => {
                          const Icon =
                            symbol === 'auto' && item
                              ? shortcutArt(item).Icon
                              : symbolIcons[symbol];
                          return (
                            <button
                              key={symbol}
                              title={t(symbolNames[j])}
                              aria-label={t(symbolNames[j])}
                              aria-pressed={symbol === (pin.symbol ?? 'auto')}
                              onClick={() => change({ symbol })}
                            >
                              <Icon size={15} />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
        <section>
          <label className="pin-search">
            <Search size={14} />
            <input
              ref={search}
              type="search"
              placeholder={t('搜索项目、服务或启动方案')}
              aria-label={t('搜索项目、服务或启动方案')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <div className="pin-list">
            {!entries.length && <p>{t('先扫描并导入一个项目')}</p>}
            {!!entries.length && !available.length && <p>{t('暂无可添加的匹配项')}</p>}
            {available.map((item) => (
              <button
                className="pin-add"
                key={item.key}
                onClick={() => update([...pins, { key: item.key }], pins.length)}
              >
                <EntryLabel item={item} label={label} />
                <Plus size={16} />
              </button>
            ))}
          </div>
        </section>
      </div>
      <footer className="modal-actions" inert={!!action}>
        <button className="button secondary" onClick={close}>
          {t('取消')}
        </button>
        <button
          className="button primary"
          onClick={() =>
            save(group.pins === null && !value.active ? updateGroupPins(draft, pins) : draft)
          }
        >
          {t('保存更改')}
        </button>
      </footer>
    </Modal>
  );
}
