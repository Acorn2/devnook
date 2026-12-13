(() => {
  const root = document.querySelector('#scenarios');
  const t = (zh, en) => (document.documentElement.dataset.locale === 'zh' ? zh : en);
  const nav = root.querySelector('nav');
  const links = [...nav.querySelectorAll('a')];
  const stage = root.querySelector('.scene-stage');
  const panels = links.map((link) => document.getElementById(link.getAttribute('aria-controls')));
  const [sync, restore, tasks] = panels;
  const reset = stage.querySelector('[data-reset]');
  function select(link) {
    links.forEach((item, i) => {
      panels[i].hidden = item !== link;
      if (item === link) item.setAttribute('aria-current', 'true');
      else item.removeAttribute('aria-current');
    });
  }
  function followScene() {
    const current = links.find((link) => location.hash === link.hash);
    if (current) select(current);
  }
  for (const link of links) {
    link.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      select(link);
      history.replaceState(null, '', link.hash);
    });
  }
  window.addEventListener('hashchange', followScene);

  const changes = [...sync.querySelectorAll('input')];
  const save = sync.querySelector('button');
  function previewChanges(saved = false) {
    const count = changes.filter((row) => row.checked).length;
    for (const input of changes) input.disabled = saved;
    save.disabled = !count;
    save.textContent = saved ? t('重新选择', 'Choose again') : t('模拟保存', 'Simulate save');
    sync.querySelector('[role="status"]').textContent = saved
      ? t(
          `已模拟保存 ${count} 项，未启动服务。`,
          `Saved ${count} in the demo. No services started.`,
        )
      : t(`已选 ${count} / 2 项`, `${count} of 2 selected`);
  }
  sync.addEventListener('change', () => previewChanges());
  save.onclick = () => previewChanges(!changes[0].disabled);

  const targets = [...restore.querySelectorAll('input')];
  const flow = restore.querySelector('ol');
  const advance = restore.querySelector('button');
  function showRestore(step) {
    const count = targets[1].checked ? 2 : 1;
    restore.querySelector('.scene-list').hidden = step !== 0;
    flow.hidden = step === 0;
    [...flow.children].forEach((item, i) => {
      item.hidden = i > count;
      item.querySelector('small').textContent =
        i === 0
          ? t('复用', 'Reuse')
          : step === 2
            ? t('已就绪', 'Ready')
            : i < count
              ? t('补启依赖', 'Dependency')
              : t('待启动', 'Start');
    });
    restore.querySelector('[role="status"]').textContent = [
      t('仅恢复托管服务', 'Managed services only'),
      t(`启动 ${count} 个，复用 1 个`, `Start ${count}, reuse 1`),
      t('模拟恢复完成', 'Demo session restored'),
    ][step];
    advance.textContent = [
      t('预览恢复', 'Preview'),
      t('确认恢复', 'Confirm restore'),
      t('重新选择', 'Choose again'),
    ][step];
    advance.onclick = () => showRestore((step + 1) % 3);
  }

  const search = tasks.querySelector('input');
  const entries = [...tasks.querySelectorAll('details')];
  function filterTasks() {
    const query = search.value.trim().toLowerCase();
    for (const entry of entries) {
      entry.hidden = !entry.textContent.toLowerCase().includes(query);
      if (entry.hidden) entry.open = false;
    }
    const count = entries.filter((entry) => !entry.hidden).length;
    tasks.querySelector('[role="status"]').textContent = count
      ? t(`找到 ${count} 项`, `Matches: ${count}`)
      : t('未找到任务，试试 report。', 'No tasks found. Try report.');
  }
  search.oninput = filterTasks;
  reset.onclick = () => {
    if (!sync.hidden) {
      changes.forEach((row) => (row.checked = false));
      previewChanges();
    } else if (!restore.hidden) {
      targets[1].checked = true;
      showRestore(0);
    } else {
      search.value = '';
      entries.forEach((entry) => (entry.open = false));
      filterTasks();
    }
  };
  previewChanges();
  showRestore(0);
  filterTasks();
  select(links[0]);
  followScene();
  nav.hidden = false;
  stage.hidden = false;
})();
