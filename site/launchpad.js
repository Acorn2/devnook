// Browser-only storyboard. All examples and display strings are local constants.
(() => {
  const demo = document.querySelector('.launchpad');
  const find = (selector) => demo.querySelector(selector);
  const en = document.documentElement.dataset.locale === 'en';
  const t = (zh, english) => (en ? english : zh);
  const projects = [
    {
      name: 'Meridian Shop',
      services: [
        ['PostgreSQL', 'docker compose up db', 5432],
        ['Meridian API', 'pnpm dev:api', 3001],
        ['Storefront', 'pnpm dev:web', 5173],
      ],
    },
    {
      name: 'Orbit Notes',
      services: [
        ['Notes API', 'uv run fastapi dev', 8000],
        ['Notes Web', 'npm run dev', 3000],
      ],
    },
    { name: 'Atlas Docs', services: [['Docs', 'pnpm docs:dev', 5173]] },
  ];
  const icons = {
    play: 'M6 4l13 8-13 8Z',
    pause: 'M8 5v14M16 5v14',
    reset: 'M3 5v6h6M3 11a9 9 0 1 1 2 7',
    folder: 'M2 7V5h8l2 3h10v12H2Z',
    database: 'M4 6c0-5 16-5 16 0s-16 5-16 0v12c0 5 16 5 16 0V6M4 12c0 5 16 5 16 0',
    api: 'M8 6l-6 6 6 6m8-12 6 6-6 6M14 3l-4 18',
    web: 'M2 4h20v16H2ZM2 9h20M6 6.5h.2M9 6.5h.2',
    logs: 'M4 5l7 7-7 7m9-1h7',
  };
  const icon = (id) =>
    `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[id]}"/></svg>`;
  const input = find('#project-query');
  const plan = find('#plan');
  const cancel = find('#cancel');
  const motion = find('#motion');
  const replay = find('#replay');
  const library = find('.lp-projects');
  const picker = find('#plan-picker');
  const shortcut = find('#shortcut');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const actions = {
    idle: t('预览方案', 'Review plan'),
    review: t('确认启动', 'Confirm start'),
    running: t('启动中', 'Starting'),
    done: t('重置示例', 'Reset demo'),
  };
  const states = {
    idle: t('未启动', 'Idle'),
    review: t('待确认', 'Review'),
    pending: t('等待依赖', 'Waiting'),
    running: t('启动中', 'Starting'),
    done: t('已就绪', 'Ready'),
  };
  const buttons = projects.map(({ name, services }, i) => {
    const button = document.createElement('button');
    const names = services.map(([label]) => label).join(' · ');
    button.innerHTML = `${icon('folder')}<span>${name}<small>${names}</small></span><b>↵</b>`;
    button.title = names;
    button.setAttribute('aria-label', `${name}, ${names}`);
    button.onclick = () => {
      select(i);
      advance();
      plan.focus();
    };
    library.append(button);
    return button;
  });
  const empty = document.createElement('p');
  empty.textContent = t('未找到示例项目', 'No sample projects found');
  library.append(empty);

  let selected = 0;
  let stage = 'idle';
  let ready = 0;
  let auto = false;
  let visible = false;
  let paused = reduce.matches;
  let timer, due, next, remaining;

  // Keep just one pending step. Resuming never skips a confirmation or a service.
  function suspend() {
    if (timer !== undefined) {
      clearTimeout(timer);
      remaining = Math.max(0, due - performance.now());
      timer = undefined;
    }
  }
  function resume() {
    if (next && visible && !document.hidden && !paused && timer === undefined) {
      due = performance.now() + remaining;
      timer = setTimeout(() => {
        const step = next;
        next = timer = undefined;
        step();
      }, remaining);
    }
  }
  function after(ms, step) {
    suspend();
    remaining = ms;
    next = step;
    resume();
  }
  function togglePicker(open) {
    picker.hidden = !open;
    shortcut.setAttribute('aria-expanded', String(open));
    find('.lp-detail').inert = open;
    demo.classList.toggle('is-searching', open);
    demo.classList.remove('pressing');
    if (!open) input.value = '';
    filter();
  }
  function filter() {
    const q = input.value.trim().toLowerCase();
    buttons.forEach((button, i) => (button.hidden = !projects[i].name.toLowerCase().includes(q)));
    const first = buttons.find((button) => !button.hidden);
    empty.hidden = Boolean(first);
    buttons.forEach((button) => button.classList.toggle('highlight', button === first));
  }
  function render() {
    const { name, services } = projects[selected];
    const total = services.length;
    const done = stage === 'done';
    const running = stage === 'running';

    find('h2').textContent = name;
    find('.lp-heading p').textContent = t(
      `${total} 个服务 · ${ready} 个已就绪`,
      `${total} service${total > 1 ? 's' : ''} · ${ready} ready`,
    );
    plan.innerHTML = icon(done ? 'reset' : 'play') + actions[stage];
    plan.setAttribute('aria-disabled', String(running));
    demo.dataset.stage = stage;
    motion.hidden = reduce.matches && !auto && !running;
    const logs = [];
    find('.lp-services').innerHTML = services
      .map(([label, command, port], i) => {
        const state = i < ready ? 'done' : running && i > ready ? 'pending' : stage;
        const type = port === 5432 ? 'database' : label.includes('API') ? 'api' : 'web';
        if (state === 'done')
          logs.push(
            `<span class="lp-ready">✓ ${label}</span>  ${t('正在监听', 'listening on')} :${port}`,
          );
        if (state === 'running') logs.push(`<span>› ${label}</span>  ${command}`);
        return `<div class="lp-row" data-state="${state}">
        <span class="lp-glyph">${icon(type)}</span><strong>${label}</strong>
        <code>${command}</code><span class="lp-state">${states[state]}</span>
        <b>${state === 'done' ? ':' + port : '—'}</b></div>`;
      })
      .join('');
    if (stage === 'idle')
      logs.push(
        t('点上方 ⌃⌘K 搜索方案，或预览当前方案。', 'Click ⌃⌘K to search, or preview this plan.'),
      );
    if (stage === 'review') {
      logs.push(services.map(([label]) => label).join(' → '));
      logs.push(
        t(
          '请核对上方命令，确认后模拟启动。',
          'Check the commands above, then confirm to simulate startup.',
        ),
      );
    }
    if (done) logs.push(`<span class="lp-ready">${t('全部就绪', 'All ready')}</span>  ${name}`);
    cancel.hidden = stage !== 'review';
    find('.lp-caption span').innerHTML =
      icon('logs') +
      (stage === 'review' ? t('启动顺序', 'Startup order') : t('运行日志', 'Run log'));
    find('.lp-output').innerHTML = logs
      .slice(-2)
      .map((line) => `<div>${line}</div>`)
      .join('');
    find('[role=status]').textContent = `${name} · ${ready}/${total} · ${states[stage]}`;
  }
  function select(index, autoplay = false) {
    auto = autoplay;
    after(0, null);
    selected = index;
    ready = 0;
    stage = 'idle';
    togglePicker(false);
    render();
  }
  function advance() {
    if (stage === 'idle') stage = 'review';
    else if (stage === 'review') stage = 'running';
    else if (stage === 'running' && ++ready === projects[selected].services.length) {
      stage = 'done';
      auto = false;
    }
    render();
    if (stage === 'running') after(reduce.matches ? 380 : 1500, advance);
    else if (auto) after(2450, advance);
  }
  function play() {
    select(0, true);
    const query = 'shop';
    function typeNext() {
      input.value += query[input.value.length];
      filter();
      if (input.value.length < query.length) after(175, typeNext);
      else
        after(1000, () => {
          select(0, true);
          advance();
        });
    }
    after(900, () => {
      demo.classList.add('pressing');
      after(500, () => {
        togglePicker(true);
        after(750, typeNext);
      });
    });
  }
  function takeOver() {
    if (!auto) return;
    auto = false;
    demo.classList.remove('pressing');
    if (stage !== 'running') {
      motion.hidden = reduce.matches;
      after(0, null);
    }
  }
  function openPicker() {
    if (auto) input.value = '';
    takeOver();
    togglePicker(true);
  }
  function search() {
    if (document.activeElement === input) openPicker();
    else input.focus({ preventScroll: true });
    input.select();
  }
  function closePicker() {
    togglePicker(false);
    shortcut.focus({ preventScroll: true });
  }
  shortcut.onclick = search;
  find('#back').onclick = closePicker;
  picker.addEventListener('focusin', takeOver);
  input.onfocus = openPicker;
  input.oninput = filter;
  input.onkeydown = (event) => {
    if (event.key === 'Escape') event.preventDefault();
  };
  demo.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.metaKey && event.ctrlKey && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      search();
      return;
    }
    if (event.key === 'Escape') {
      if (!picker.hidden) closePicker();
      else if (stage === 'review') cancel.click();
      return;
    }
    if (picker.hidden) return;
    const matches = buttons.filter((button) => !button.hidden);
    if (event.key === 'Enter' && event.target === input) {
      event.preventDefault();
      if (!event.repeat) matches[0]?.click();
    } else if (['ArrowUp', 'ArrowDown'].includes(event.key) && matches.length) {
      event.preventDefault();
      const i = matches.indexOf(event.target);
      const nextIndex = event.key === 'ArrowDown' ? i + 1 : i < 0 ? -1 : i - 1;
      matches[(nextIndex + matches.length) % matches.length].focus();
    }
  });
  cancel.onfocus = takeOver;
  cancel.onclick = () => {
    select(selected);
    plan.focus();
  };
  plan.onfocus = takeOver;
  plan.onkeydown = (event) => {
    if (event.repeat && event.key === 'Enter') event.preventDefault();
  };
  plan.onclick = () => {
    takeOver();
    if (stage === 'done') return select(selected);
    if (stage === 'running') return;
    if (paused && stage === 'review') setPaused(false);
    advance();
  };
  document.querySelectorAll('a[href="#try"]').forEach((link) => {
    link.addEventListener('click', (event) => {
      if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) search();
    });
  });
  replay.innerHTML = icon('reset') + t('重播', 'Replay');
  replay.onclick = () => {
    setPaused(false);
    play();
  };

  // One low-frequency canvas for both themes, capped independently of display density.
  const canvas = document.querySelector('.weather');
  const ctx = canvas.getContext('2d');
  const particles = Array.from({ length: 100 }, () => [
    Math.random(),
    Math.random(),
    Math.random(),
  ]);
  let frame;
  let elapsed = 0;
  function draw() {
    const snow = document.documentElement.dataset.theme === 'light';
    const { width: w, height: h } = canvas;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#a1ceff';
    for (const [x, y, z] of particles) {
      const speed = (0.55 + z) * elapsed;
      const px = x * w + (snow ? Math.sin(speed * 1.6) * 12 : 0);
      const py = (y * h + speed * (snow ? 22 : 180)) % h;
      ctx.globalAlpha = (0.3 + z) * (snow ? 0.7 : 0.17);
      ctx.beginPath();
      if (snow) {
        ctx.arc(px, py, 1 + z * 1.7, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.moveTo(px, py);
        ctx.lineTo(px - 2, py + 6 + 10 * z);
        ctx.stroke();
      }
    }
    elapsed += 0.05;
    frame = setTimeout(draw, 50);
  }
  function sync() {
    suspend();
    clearTimeout(frame);
    canvas.hidden = reduce.matches || !ctx;
    if (!visible || paused || document.hidden) return;
    resume();
    if (!canvas.hidden) draw();
  }
  function setPaused(value) {
    paused = value;
    motion.innerHTML = paused
      ? icon('play') + t('播放', 'Play')
      : icon('pause') + t('暂停', 'Pause');
    sync();
  }
  motion.onclick = () => {
    setPaused(!paused);
  };
  reduce.addEventListener('change', () => {
    setPaused(reduce.matches);
    render();
  });
  document.addEventListener('visibilitychange', sync);
  new ResizeObserver(([entry]) => {
    canvas.width = Math.min(1920, entry.contentRect.width);
    canvas.height = Math.min(1280, entry.contentRect.height);
  }).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(demo);
  setPaused(paused);
  if (paused) select(0);
  else play();
  demo.hidden = false;
})();
