// All paths, commands and schedules belong to the fictional launchpad project.
export function renderScenarios(locale, marks, movie) {
  const t = (zh, en) => (locale === 'zh' ? zh : en);
  const scenes = [
    [
      'sync',
      t('AI 同步', 'AI sync'),
      t('体验可选的桌面审阅', 'Try optional desktop review'),
    ],
    [
      'restore',
      t('恢复现场', 'Restore'),
      t('只选前端，看看要补启什么', 'Pick the frontend and check its dependencies'),
    ],
    [
      'tasks',
      t('后台任务', 'Tasks'),
      t('找出每天早上跑的报表脚本', 'Find the script behind a morning report'),
    ],
  ];
  const reset = t('重置', 'Reset');
  const row = (name, change, before, after) => `<label class="scene-row">
    <input type="checkbox" value="${name}">
    <span><strong>${name}</strong><code>${before ? `<del>${before}</del> → ` : ''}<ins>${after}</ins></code></span>
    <small>${change}</small>
  </label>`;
  const tasks = [
    [
      'report.py',
      t('每天 08:30', 'Daily 08:30'),
      'launchd',
      '~/Library/LaunchAgents/dev.meridian.report.plist',
      t('脚本路径不存在', 'Script path missing'),
    ],
    [
      'backup.sh',
      t('每周五 22:00', 'Fridays 22:00'),
      'Cron',
      'crontab · 0 22 * * 5',
      t('当前用户的定时任务', 'Current user’s cron job'),
    ],
    [
      'index.sh',
      t('登录时', 'At login'),
      'launchd',
      '~/Library/LaunchAgents/dev.meridian.index.plist',
      t('上次退出码 0', 'Last exit code 0'),
    ],
  ];
  return `<section class="scenarios" id="scenarios" aria-labelledby="scenario-title">
    ${scenes.map(([id]) => `<span class="scene-anchor" id="${id}-preview"></span>`).join('')}
    <div class="container scene-layout">
      <div class="scene-guide">
        <p class="eyebrow">${t('互动体验 · 模拟数据', 'INTERACTIVE DEMO · SAMPLE DATA')}</p>
        <h2 id="scenario-title">${t('回到上次的项目，<br>从哪儿开始？', 'Back to a project<br>after a break?')}</h2>
        <p>${t('用 Meridian Shop 试试这三个场景。网页只用模拟数据，不读取本机文件，也不执行命令。', 'Try these tasks in Meridian Shop, a fictional project. This simulation never reads your Mac or runs commands.')}</p>
        <nav aria-label="${t('选择体验场景', 'Choose a scenario')}" hidden>
          ${scenes.map(([id, title, desc], i) => `<a href="#${id}-preview" aria-controls="scene-${id}"><span>0${i + 1}</span><strong>${title}</strong><small>${desc}</small></a>`).join('')}
        </nav>
        ${movie}
      </div>
      <div class="scene-stage" hidden>
        <div class="scene-window">
          <div class="scene-bar">${marks}<strong>Meridian Shop</strong><button type="button" data-reset>↺ ${reset}</button></div>
          <section id="scene-sync" aria-labelledby="sync-heading">
            <h3 id="sync-heading">${t('AI 提交了两项建议', 'Two changes from your assistant')}</h3>
            <p>${t('指定桌面审阅时，可以逐项选择。试着勾选要更新的前端命令或要登记的 API。', 'When you request desktop review, you can pick what to save. Try selecting the new frontend command or the missing API.')}</p>
            <div class="scene-list">
              ${row('Storefront', t('更新', 'Update'), 'pnpm start', 'pnpm dev:web')}
              ${row('Meridian API', t('新增', 'Add'), '', 'pnpm dev:api · 3001')}
            </div>
            <footer><p role="status"></p><button type="button" class="scene-primary" disabled>${t('模拟保存', 'Simulate save')}</button></footer>
            <a href="#agents">${t('查看给 AI 助手的示例指令', 'See the sample prompt')} ↓</a>
          </section>
          <section id="scene-restore" aria-labelledby="restore-heading" hidden>
            <h3 id="restore-heading">${t('恢复昨天的开发现场', 'Restore yesterday’s session')}</h3>
            <p>${t('数据库仍在运行。恢复前，先核对启动顺序。', 'The database is still running. Check the startup order before restoring.')}</p>
            <div class="scene-list">
              ${['Meridian API', 'Storefront'].map((name, i) => `<label class="scene-row"><input type="radio" name="restore-target" value="${i}" ${i ? 'checked' : ''}><strong>${name}</strong><small>${i ? ':5173' : ':3001'}</small></label>`).join('')}
            </div>
            <ol class="scene-flow" hidden>
              ${['PostgreSQL', 'Meridian API', 'Storefront'].map((name) => `<li><strong>${name}</strong><small></small></li>`).join('')}
            </ol>
            <footer><p role="status"></p><button type="button" class="scene-primary"></button></footer>
          </section>
          <section id="scene-tasks" aria-labelledby="tasks-heading" hidden>
            <h3 id="tasks-heading">${t('哪条任务每天生成报表？', 'Which task creates the daily report?')}</h3>
            <p>${t('搜索 report，展开任务查看触发时间和配置位置。只读检查。', 'Search for report and expand the task to inspect its schedule and location. Read only.')}</p>
            <input type="search" placeholder="${t('搜索脚本或周期', 'Search by script or schedule')}" aria-label="${t('搜索脚本或周期', 'Search by script or schedule')}" autocomplete="off">
            <div class="scene-list">${tasks.map(([name, time, source, path, info]) => `<details><summary><strong>${name}</strong><small>${time}</small></summary><div><b>${source}</b> · ${info}<code>${path}</code></div></details>`).join('')}</div>
            <p role="status"></p>
          </section>
        </div>
      </div>
    </div>
  </section>`;
}
