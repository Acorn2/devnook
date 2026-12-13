// Keep destinations and availability shared by the two language routes.
export const capabilities = [
  {
    id: 'library',
    target: '#projects',
    path: 'M3 7V5a1 1 0 0 1 1-1h5l3 3h8a1 1 0 0 1 1 1v11H3V7Zm0 3h18',
    zh: {
      title: '项目管理',
      lead: '记得项目名，忘了放在哪个目录？',
      items: [
        '扫描代码目录，预览多模块项目，勾选导入后按技术栈、分类和收藏查找。',
        '为每个项目指定编辑器，打开终端或常用 HTML 页面。',
      ],
      extra: '悬停「服务」预览已配置的服务和待配置建议，即使没有端口监听。',
      action: '看扫描与导入',
    },
    en: {
      title: 'Project library',
      lead: 'Remember the project, but not the folder?',
      items: [
        'Scan and review multi-module projects. Find imported projects by stack, category or favorites.',
        'Choose an editor per project, open a terminal or jump to a saved HTML page.',
      ],
      extra: 'Preview saved services and suggestions even when no port is listening.',
      action: 'Watch an import',
    },
  },
  {
    id: 'registration',
    target: '#sync-preview',
    path: 'M10 3c1 6 3 8 9 9-6 1-8 3-9 9-1-6-3-8-9-9 6-1 8-3 9-9ZM19 2v6m-3-3h6m-2 12v4m-2-2h4',
    zh: {
      title: 'AI 项目接入',
      lead: '让 AI 写完代码，也把启动方式留下来。',
      items: [
        '用 devnook-register 让 Codex 或 Claude Code 核对命令、目录和端口。',
        '确认后登记服务与页面。只保存配置，不会启动项目。',
      ],
      extra: '按目录批量接入，或仅同步勾选的项目，逐项审阅新增和修正。',
      action: '试试审阅 AI 变更',
    },
    en: {
      title: 'AI-assisted setup',
      lead: 'Ask your coding assistant how to run the project.',
      items: [
        'Use devnook-register with Codex or Claude Code to check commands, directories and ports.',
        'Review services and pages before saving. Registration runs no commands.',
      ],
      extra: 'Import a folder or sync selected projects. Review changes individually.',
      action: 'Review AI changes',
    },
  },
  {
    id: 'quick-launch',
    target: '#try',
    isNew: true,
    path: 'M9 9H6a3 3 0 1 1 3-3v12a3 3 0 1 1-3-3h12a3 3 0 1 1-3 3V6a3 3 0 1 1 3 3H9Z',
    zh: {
      title: '全局快捷启动',
      lead: '不用切换应用，随时搜到启动方案。',
      items: [
        'DevNook 在菜单栏运行时按 ⌃⌘K，按名称搜索项目、服务、启动方案或快捷页面。',
        '用方向键选择，回车预览方案，核对后确认启动。',
        '快捷键冲突时，可以在设置中换一组或停用。',
      ],
      action: '试试快捷启动',
    },
    en: {
      title: 'Quick Launch',
      lead: 'Call up a project from any app.',
      items: [
        'With DevNook in the menu bar, press ⌃⌘K to search projects, services, plans and pages.',
        'Use the arrow keys and Return to review a plan before starting.',
        'Change or disable the shortcut in Settings.',
      ],
      action: 'Try Quick Launch',
    },
  },
  {
    id: 'monitor',
    target: '#services',
    path: 'M2 12h5l3-8 4 16 3-8h5',
    zh: {
      title: '服务与日志',
      lead: '前端启动了，API 为什么没响应？',
      items: [
        '启动、停止或重启服务。对照实际端口，搜索当前和历史运行的日志。',
        '查看可用的进程内存和 CPU 时间，重启前核对命令和目录。',
        '区分 DevNook 启动的服务与 IDE、终端启动的外部服务。',
      ],
      action: '看启动与查日志',
    },
    en: {
      title: 'Services and logs',
      lead: 'The frontend is up. Why is the API silent?',
      items: [
        'Start, stop or restart services. Check actual ports and search live and past logs.',
        'Inspect memory and CPU time when available. Review commands before a restart.',
        'Tell managed services apart from those started in your IDE or terminal.',
      ],
      action: 'Watch a service start',
    },
  },
  {
    id: 'orchestration',
    target: '#restore-preview',
    path: 'M9 2h6v6H9zM2 16h6v6H2zm14 0h6v6h-6zM12 8v4m-7 4v-4h14v4',
    zh: {
      title: '启动方案与现场恢复',
      lead: '数据库先就绪，API 和前端再跟上。',
      items: [
        '跨项目组合服务，按依赖启动，复用已经就绪的实例。',
        '启动失败时只回滚本次新建的实例，保留原有运行。',
      ],
      extra: '用依赖图追溯上游，从最近的开发现场勾选要恢复的托管服务。',
      action: '试试恢复现场',
    },
    en: {
      title: 'Plans and restore',
      lead: 'Bring the database up before the API.',
      items: [
        'Group services across projects and start them in dependency order. Reuse ready instances.',
        'If startup fails, rollback targets only new instances from this run.',
      ],
      extra: 'Trace dependencies visually and restore selected services from recent sessions.',
      action: 'Try session restore',
    },
  },
  {
    id: 'menu-bar',
    target: '#tray',
    path: 'M2 4h20v16H2zM2 9h20M6 6.5h.1m3 0h.1m9 0h.1M10 13l2 2 2-2',
    zh: {
      title: '菜单栏快捷面板',
      lead: '关掉主窗口，也能随时查看运行状态。',
      items: [
        '点菜单栏 N 图标，搜索服务和端口，查看异常和已收藏项目。',
        '打开已核验的网页入口，或正常停止托管服务。启动和重启仍需确认。',
      ],
      extra: '按状态筛选，按 ⌘C 复制选中服务的实际监听地址。',
      action: '查看快捷面板',
    },
    en: {
      title: 'Menu bar panel',
      lead: 'Close the window and keep an eye on your services.',
      items: [
        'Click the N icon to search services and ports or check failures and favorites.',
        'Open a verified web page or stop a managed service. Starts and restarts still require confirmation.',
      ],
      extra: 'Filter by status or press ⌘C to copy the selected listener address.',
      action: 'See the panel',
    },
  },
  {
    id: 'listeners',
    target: '#ports',
    path: 'M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-2 6 6 6M6 10h8m-4-4v8',
    zh: {
      title: '端口与进程',
      lead: '端口 3001 被占了，谁在用？',
      items: [
        '按端口、PID 或路径找到进程、工作目录和关联项目。',
        '从托管服务跳到对应日志，返回时保留搜索结果。',
        '未知归属只读。停止符合条件的外部进程前，需核验身份并输入 PID。',
      ],
      action: '跟着排查 3001',
    },
    en: {
      title: 'Ports and processes',
      lead: 'Who is using port 3001?',
      items: [
        'Search by port, PID or path to find the process, working directory and linked project.',
        'Jump to managed logs and return to the same results.',
        'Unknown owners stay read-only. Stopping an eligible external process requires identity checks and PID confirmation.',
      ],
      action: 'Trace port 3001',
    },
  },
  {
    id: 'scheduled',
    target: '#tasks-preview',
    isNew: true,
    path: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l4 2M5 2 2 5m17-3 3 3',
    zh: {
      title: '后台任务发现',
      lead: '以前让 AI 建的定时脚本，藏在哪儿？',
      items: [
        '按项目、脚本或周期查找用户和第三方 launchd 配置，以及当前用户的 Cron。',
        '查看触发规则、文件位置、缺失路径和可用的异常退出记录。',
        '只读检查，不执行脚本，也不修改调度配置。',
      ],
      action: '试试查找定时任务',
      anchor: '后台任务发现',
    },
    en: {
      title: 'Background tasks',
      lead: 'What happened to that scheduled script?',
      items: [
        'Search user and third-party launchd entries and your own cron jobs by project, script or schedule.',
        'Review triggers, file locations, missing paths and available exit records.',
        'Inspection never runs scripts or changes the schedule.',
      ],
      action: 'Find a scheduled task',
      anchor: 'background-tasks',
    },
  },
  {
    id: 'mac',
    path: 'M2 4h20v13H2zM8 21h8m-4-4v4M12 7v7a3.5 3.5 0 0 0 0-7Z',
    zh: {
      title: 'Mac 体验与本地存储',
      lead: '按自己的习惯工作，配置留在这台 Mac。',
      items: [
        '切换简体中文和英文、浅色和深色主题。支持 Apple Silicon 和 Intel。',
        '项目资料存入本机 SQLite，敏感环境变量保存在 macOS 钥匙串。',
      ],
      extra: '可选浅色初雪、深色雨夜，分别调整速度和强度。',
      action: '查看外观与隐私',
      anchor: 'mac-体验与本地存储',
    },
    en: {
      title: 'Mac and local storage',
      lead: 'Make it yours. Keep settings on your Mac.',
      items: [
        'Choose English or Simplified Chinese and light or dark mode on Apple Silicon or Intel.',
        'Projects live in local SQLite. Sensitive environment values go to macOS Keychain.',
      ],
      extra:
        'Optional snow in light mode and rain in dark mode, with adjustable speed and intensity.',
      action: 'Explore Mac preferences',
      anchor: 'mac-and-local-storage',
    },
  },
];
