import React from 'react'
import type { Card } from './planner.ts'
import {
  defaults,
  capability,
  methodIds,
  methods,
  rules,
  instructions,
  type Translate,
  type Capability,
} from './capabilities.ts'

const labels = {
  sections: ['必备标题', 'Headings', 'section'],
  required: ['必填词', 'Required phrases', 'required'],
  forbidden: ['禁用词', 'Excluded phrases', 'forbidden'],
} as const
export function readCapability(data: FormData, card: Card, brief: string) {
  const lines = (k: string) =>
    String(data.get(k) ?? '')
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
  const native = data.has('native-agent')
  return capability(
    {
      calculator: !native && data.has('calc'),
      ...(native ? { native: true } : {}),
      goal: card.kind === 'brief' || data.has('include-goal'),
      skills: data.getAll('method'),
      inputs: data.getAll('input'),
      notes: data.get('notes'),
      sections: lines('sections'),
      required: lines('required'),
      forbidden: lines('forbidden'),
      ...(data.get('limit') ? { maxChars: Number(data.get('limit')) } : {}),
    },
    card,
    brief,
  )
}
function summary(c: Capability, t: Translate) {
  return [
    c.native ? t('DSH 原生 Agent', 'DSH Native Agent') : c.calculator ? t('计算器', 'Calculator') : t('纯文本', 'Text only'),
    c.skills.length ? c.skills.length + ' Skill' : '',
    rules(c, t).length ? t('自动验收', 'Checks') : '',
  ]
    .filter(Boolean)
    .join(' · ')
}
type Props = { card: Card; cards: Card[]; value?: Capability; t: Translate }
export function CapabilityFields({ card, cards, value, t }: Props) {
  const brief = cards.find((n) => n.kind === 'brief')!.id
  const c = value ?? defaults(card, brief)
  const [calcOn, setCalcOn] = React.useState(c.calculator)
  const [nativeOn, setNativeOn] = React.useState(c.native === true)
  return (
    <details className="rc-abilities" data-ui="capabilities">
      <summary>
        {t('Agent 能力', 'Agent capabilities')}
        <span>{t('工具、Skill 与验收', 'Tools, skills & checks')}</span>
      </summary>
      <div>
        <fieldset>
          <legend>{t('工具与执行模式', 'Tools & execution mode')}</legend>
          <label>
            <input
              type="checkbox"
              name="calc"
              data-ui="calc"
              checked={calcOn}
              onChange={(e) => {
                setCalcOn(e.target.checked)
                if (e.target.checked) setNativeOn(false)
              }}
            />
            {t('允许四则计算', 'Allow arithmetic')}
          </label>
          <label>
            <input
              type="checkbox"
              name="native-agent"
              data-ui="native-agent"
              checked={nativeOn}
              onChange={(e) => {
                setNativeOn(e.target.checked)
                if (e.target.checked) setCalcOn(false)
              }}
            />
            <span>
              {t('开放 DSH 原生工作区 Agent', 'Use DSH native workspace Agent')}
              <small>
                {t(
                  '使用工作区默认 Agent 与已授权工具（读文件/检索等），不走纯文本沙箱。',
                  'Uses the workspace default Agent and its authorized tools instead of text-only mode.',
                )}
              </small>
            </span>
          </label>
          <small>
            {t(
              '默认纯文本。仅对新建 DSH 对话生效，旧对话保留原权限，且不随模板导出。',
              'Text by default. Applies to new DSH chats only; excluded from exported templates.',
            )}
          </small>
        </fieldset>
        <fieldset>
          <legend>{t('Skill · 可多选', 'Skills · Combine methods')}</legend>
          {methodIds.map((k) => {
            const [name, detail] = methods[k](t).split(/｜| · /)
            return (
              <label key={k}>
                <input
                  type="checkbox"
                  name="method"
                  value={k}
                  data-ui={'skill-' + k}
                  defaultChecked={c.skills.includes(k)}
                />
                <span>
                  {name}
                  <small>{detail}</small>
                </span>
              </label>
            )
          })}
          <small>
            {t(
              '方法写入任务预览，不加载本机技能。',
              'Methods are added to the prompt. Local skills are never imported.',
            )}
          </small>
        </fieldset>
        <fieldset>
          <legend>{t('传给 Agent 的资料', 'Context to include')}</legend>
          <label>
            <input
              type="checkbox"
              data-ui="scope-goal"
              name="include-goal"
              defaultChecked={c.goal}
              disabled={card.kind === 'brief'}
            />
            {t('项目目标', 'Project goal')}
          </label>
          {cards
            .filter((n) => n.kind !== 'brief' && card.depends.includes(n.id))
            .map((n) => (
              <label key={n.id}>
                <input
                  type="checkbox"
                  data-ui={'scope-input-' + n.id}
                  name="input"
                  value={n.id}
                  defaultChecked={c.inputs.includes(n.id)}
                />
                {n.title}
              </label>
            ))}
          {!!c.hiddenSources?.length && (
            <small>
              {t(
                '已断开来源的记录仍隐藏，重新连线并勾选后恢复。',
                'Notes from hidden sources stay excluded until you reconnect and select them.',
              )}
            </small>
          )}
          <select
            aria-label={t('项目记录范围', 'Note scope')}
            data-ui="scope-notes"
            name="notes"
            defaultValue={c.notes}
          >
            <option value="all">{t('已分配的记忆和决策', 'Assigned notes and decisions')}</option>
            <option value="decisions">{t('仅已分配的决策', 'Assigned decisions only')}</option>
            <option value="none">{t('不带项目记录', 'No project notes')}</option>
          </select>
          <small>
            {t(
              '取消勾选只隐藏原文，依赖仍需确认。请核对任务预览。',
              'Unselected inputs remain dependencies. Check the brief for repeated details.',
            )}
          </small>
        </fieldset>
        <div className="rc-rules">
          <strong>{t('自动验收', 'Acceptance checks')}</strong>
          <small>
            {t(
              '选填，每行一项，每栏最多 10 项，每项 80 字符。标题单独成行，词语忽略空白和大小写。',
              'Optional. One per line, up to 10 × 80 characters per field. Standalone headings. Phrases ignore case and whitespace.',
            )}
          </small>
          <label>
            {t('字符上限', 'Character limit')}
            <input
              type="number"
              name="limit"
              min={1}
              max={12000}
              step={1}
              placeholder="1 – 12000"
              data-ui="rule-limit"
              defaultValue={c.maxChars}
            />
          </label>
          {(Object.keys(labels) as (keyof typeof labels)[]).map((k) => (
            <label key={k}>
              {t(labels[k][0], labels[k][1])}
              <textarea rows={2} name={k} data-ui={'rule-' + labels[k][2]} defaultValue={c[k].join('\n')} />
            </label>
          ))}
        </div>
      </div>
    </details>
  )
}
export function CapabilityLine({
  c,
  t,
  cards,
  history = false,
}: {
  c: Capability
  t: Translate
  cards: Card[]
  history?: boolean
}) {
  return (
    <details className="rc-cap-line" data-ui={history ? 'version-capabilities' : 'active-capabilities'}>
      <summary>{summary(c, t)}</summary>
      <small>
        {[
          c.goal ? t('项目目标', 'Project goal') : '',
          ...c.inputs.map((id) => cards.find((n) => n.id === id)?.title ?? id),
          c.notes === 'all'
            ? t('已分配记录', 'Assigned notes')
            : c.notes === 'decisions'
              ? t('已分配决策', 'Assigned decisions')
              : t('无项目记录', 'No notes'),
        ]
          .filter(Boolean)
          .join(' · ')}
      </small>
      <pre>{instructions(c, t)}</pre>
    </details>
  )
}
