import { t } from './i18n';
import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { CopyButton } from './components';

type IntegrationProps = {
  report: (e: unknown) => void;
  notify: (text: string) => void;
};

const SKILL_TARGETS = [
  { id: 'agents', label: '通用 / Antigravity', dir: '$HOME/.agents/skills' },
  { id: 'codex', label: 'Codex', dir: '$HOME/.codex/skills' },
  { id: 'claude', label: 'Claude Code', dir: '$HOME/.claude/skills' },
] as const;

type SkillTargetId = (typeof SKILL_TARGETS)[number]['id'];

function installSkillCommand(dir: string) {
  return [
    'git clone --depth 1 https://github.com/Acorn2/devnook.git &&',
    `mkdir -p "${dir}" &&`,
    `cp -R devnook/skills/devnook-register "${dir}/"`,
  ].join('\n');
}

export function AgentSkillSetup({
  notify,
  report,
}: {
  notify: (text: string) => void;
  report: (e: unknown) => void;
}) {
  const [targetId, setTargetId] = useState<SkillTargetId>('agents');
  const target = SKILL_TARGETS.find((item) => item.id === targetId) ?? SKILL_TARGETS[0];
  const installCommand = installSkillCommand(target.dir);
  const skillPrompt = t(
    '用 devnook-register 只盘点当前项目的前端服务、后端服务和 HTML 页面。其他项目提供的 API 只在预览里说明。先给我看登记预览，确认后再保存到 DevNook。',
  );

  return (
    <div className="agent-skill-setup">
      <p className="agent-skill-intro">
        {t(
          '让 Codex、Antigravity 等支持 Agent Skills 的助手只读盘点前端、后端服务和独立 HTML 页面，预览并确认后再登记到 DevNook。盘点不执行项目代码、不读取 .env，也不自动启停服务。',
        )}
      </p>
      <div className="skill-steps">
        <div className="skill-step">
          <div className="skill-step-head">
            <span className="skill-step-badge">1</span>
            <div>
              <h4>{t('安装 Skill（只需一次）')}</h4>
              <p>
                {t('选择客户端对应的 Skill 目录，在尚无 devnook 子目录的位置手动运行以下命令。')}
              </p>
            </div>
          </div>
          <div className="skill-target-switch" role="group" aria-label={t('选择 Skill 安装目录')}>
            {SKILL_TARGETS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={targetId === item.id}
                onClick={() => setTargetId(item.id)}
              >
                <span>{t(item.label)}</span>
                <code>{item.dir.replace('$HOME', '~')}</code>
              </button>
            ))}
          </div>
          <div className="integration-copy">
            <pre>
              <code>{installCommand}</code>
            </pre>
            <CopyButton
              text={installCommand}
              label={t('复制安装命令')}
              done={() => notify(t('安装命令已复制'))}
              failed={report}
            />
          </div>
        </div>
        <div className="skill-step">
          <div className="skill-step-head">
            <span className="skill-step-badge">2</span>
            <div>
              <h4>{t('对助手这样说（每次新项目复用）')}</h4>
              <p>{t('在目标项目目录中向 AI 助手发送以下话术，预览确认后即可自动登记。')}</p>
            </div>
          </div>
          <div className="integration-copy">
            <pre>{skillPrompt}</pre>
            <CopyButton
              text={skillPrompt}
              label={t('复制对话话术')}
              done={() => notify(t('对话话术已复制'))}
              failed={report}
            />
          </div>
        </div>
      </div>
      <p className="field-hint">
        {t('复制只写入剪贴板，不会执行命令、修改客户端配置或启动服务。')}
      </p>
    </div>
  );
}

export default function AdvancedIntegrations({ notify, report }: IntegrationProps) {
  return (
    <div className="settings-page advanced-integrations">
      <section className="settings-section agent-skill-card" aria-labelledby="agent-skill-heading">
        <div className="settings-section-title">
          <Sparkles size={20} />
          <div>
            <h2 id="agent-skill-heading">{t('AI 助手一键登记（Agent Skill）')}</h2>
            <p>{t('无需手动填写服务与页面配置，让 AI 助手只读盘点并预览登记。')}</p>
          </div>
        </div>
        <AgentSkillSetup notify={notify} report={report} />
      </section>
    </div>
  );
}
