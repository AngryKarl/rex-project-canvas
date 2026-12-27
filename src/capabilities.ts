import type { Card } from './planner.ts'
import type { AgentMode } from './preset.ts'

export type Translate = (cn: string, en: string) => string
export const methods = {
  evidence: (t: Translate) =>
    t(
      '证据核对｜每项事实标注对应输入和版本，分开列出假设与待核实项。',
      'Evidence check · Cite the input and version for each fact. Separate assumptions and unknowns.',
    ),
  compare: (t: Translate) =>
    t(
      '同口径比选｜先统一单位和时间范围，再逐项对比。缺数据时留空并说明影响。',
      'Comparison · Align units and periods, then compare each criterion. Flag missing data and its impact.',
    ),
  cost: (t: Translate) =>
    t(
      '成本复核｜列出数量、单价、算式和单位。区分一次性与持续费用，未定价工时单列。',
      'Cost review · Show quantities, rates, formulas and units. Separate upfront and recurring costs and unpriced hours.',
    ),
  decision: (t: Translate) =>
    t(
      '决策简报｜先给建议，再写支持和反对证据、改变结论的条件与下一步。',
      'Decision brief · Start with the recommendation, then evidence for and against it, conditions that could reverse it, and next steps.',
    ),
}
export type Method = keyof typeof methods
export const methodIds = Object.keys(methods) as Method[]
export type Capability = {
  calculator: boolean
  native?: boolean
  skills: Method[]
  goal: boolean
  notes: 'all' | 'decisions' | 'none'
  inputs: string[]
  hiddenSources?: string[]
  maxChars?: number
  sections: string[]
  required: string[]
  forbidden: string[]
}
export function executionMode(c?: Capability): AgentMode {
  return c?.native === true ? 'native' : c?.calculator === true ? 'calculator' : 'text'
}
export const defaults = (card: Card, brief: string): Capability => ({
  calculator: false,
  skills: [],
  goal: true,
  notes: 'all',
  inputs: card.depends.filter((id) => id !== brief),
  sections: [],
  required: [],
  forbidden: [],
})
const fold = (v: string) =>
  v
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\p{Cf}]/gu, '')
const titles = (v: string) =>
  v
    .trim()
    .replace(/^#{1,6}\s+/u, '')
    .trim()
const invalid = (): never => {
  throw Error('Invalid capability')
}
function strings(value: unknown) {
  if (!Array.isArray(value) || value.length > 10) return invalid()
  const items = Array.from(value, (v): string => {
    if (typeof v !== 'string' || v.length > 80 || /[\r\n\p{Cc}]/u.test(v) || !fold(v)) return invalid()
    return v.trim()
  })
  if (new Set(items.map(fold)).size !== items.length) return invalid()
  return items
}
// Parse local settings and immutable historical snapshots through the same allowlist.
export function capability(value: unknown, card: Card, brief: string): Capability {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid()
  const raw = value as Capability
  const base = defaults(card, brief)
  if (
    Object.keys(raw).some(
      (k) => k !== 'maxChars' && k !== 'hiddenSources' && k !== 'native' && !Object.hasOwn(base, k),
    )
  )
    return invalid()
  const { calculator, native, goal, notes, maxChars } = raw
  const ids = strings(raw.skills),
    inputs = strings(raw.inputs)
  const hidden = raw.hiddenSources === undefined ? [] : strings(raw.hiddenSources)
  const required = strings(raw.required),
    forbidden = strings(raw.forbidden),
    sections = strings(strings(raw.sections).map(titles))
  if (
    typeof calculator !== 'boolean' ||
    (native !== undefined && typeof native !== 'boolean') ||
    (calculator && native === true) ||
    typeof goal !== 'boolean' ||
    (!goal && card.id === brief) ||
    !['all', 'decisions', 'none'].includes(notes) ||
    ids.some((k) => !Object.hasOwn(methods, k)) ||
    inputs.some((k) => !base.inputs.includes(k)) ||
    hidden.some(
      (k) => k === brief || k === card.id || card.depends.includes(k) || !/^[a-z][a-z0-9_-]{0,39}$/.test(k),
    ) ||
    (maxChars !== undefined && (!Number.isSafeInteger(maxChars) || maxChars < 1 || maxChars > 12000)) ||
    [...required, ...sections].some((v) => forbidden.some((f) => fold(v).includes(fold(f))))
  )
    return invalid()
  return {
    calculator,
    ...(native === true ? { native: true } : {}),
    skills: methodIds.filter((k) => ids.includes(k)),
    goal,
    notes,
    inputs: base.inputs.filter((k) => inputs.includes(k)),
    ...(hidden.length ? { hiddenSources: hidden.sort() } : {}),
    sections,
    required,
    forbidden,
    ...(maxChars !== undefined ? { maxChars } : {}),
  }
}
export const sameCapability = (a?: Capability, b?: Capability) => JSON.stringify(a) === JSON.stringify(b)
export function acceptsNote(c: Capability | undefined, kind: 'memory' | 'decision') {
  return !c || c.notes === 'all' || (c.notes === 'decisions' && kind === 'decision')
}
const english: Translate = (_, en) => en
export function rules(c: Capability, t: Translate) {
  const lines: string[] = []
  if (c.maxChars)
    lines.push(
      t(
        '最多 ' + c.maxChars + ' 字符，含内部空格与换行',
        'At most ' + c.maxChars + ' characters including internal whitespace',
      ),
    )
  if (c.sections.length)
    lines.push(
      t(
        '每个标题独占一行且仅出现一次，可用 # 标题',
        'Each heading exactly once on its own line, optional Markdown #',
      ) +
        ' · ' +
        c.sections.map((h) => t('「' + h + '」', JSON.stringify(h))).join(' / '),
    )
  for (const w of c.required)
    lines.push(t('正文中自然使用「' + w + '」', 'Use ' + JSON.stringify(w) + ' in context'))
  for (const w of c.forbidden) lines.push(t('删去「' + w + '」', 'Omit ' + JSON.stringify(w)))
  return lines
}
export function problems(c: Capability | undefined, text: string, t: Translate = english) {
  const out: string[] = []
  if (!c) return out
  if (c.maxChars) {
    const size = Array.from(text.trim()).length
    if (size > c.maxChars) out.push(t('超过上限', 'Too long') + ' · ' + size + ' / ' + c.maxChars)
  }
  if (c.sections.length) {
    const headings = text.split(/\r\n?|\n/u).map((s) => fold(titles(s)))
    for (const h of c.sections) {
      const n = headings.filter((v) => v === fold(h)).length
      if (n !== 1)
        out.push((n ? t('标题重复', 'Repeated heading') : t('缺少标题', 'Missing heading')) + ' · ' + h)
    }
  }
  const body = fold(text)
  for (const w of c.required) if (!body.includes(fold(w))) out.push(t('缺少', 'Missing') + ' · ' + w)
  for (const w of c.forbidden) if (body.includes(fold(w))) out.push(t('请删去', 'Remove') + ' · ' + w)
  return out
}
export function instructions(c: Capability | undefined, t: Translate) {
  if (!c) return ''
  const checks = rules(c, t)
  return [
    ...c.skills.map((k) => methods[k](t)),
    ...(checks.length
      ? [
          t(
            '交付前逐项检查。不要照抄规则、引号或标签，标题行只写标题原文。',
            'Verify before delivery. Do not repeat these rules or labels. Use exact headings without quotes.',
          ),
          ...checks,
        ]
      : []),
  ].join('\n')
}
