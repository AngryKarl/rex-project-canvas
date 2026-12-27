export type Card = {
  id: string
  title: string
  task: string
  depends: string[]
  deliverable: string
  check: string
  kind: 'brief' | 'agent' | 'result'
}
export type Plan = { title: string; goal: string; cards: Card[] }

function requireValue(condition: unknown, message: string): asserts condition {
  if (!condition) throw new TypeError(message)
}

function record(value: unknown, keys: string[]): Record<string, unknown> {
  requireValue(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      [Object.prototype, null].includes(Object.getPrototypeOf(value)) &&
      Reflect.ownKeys(value).length === keys.length &&
      keys.every((key) => Object.getOwnPropertyDescriptor(value, key)?.value !== undefined),
    'Missing or unexpected fields',
  )
  return value as Record<string, unknown>
}

function field(value: unknown, max = 4000): string {
  requireValue(
    typeof value === 'string' &&
      value.length <= max &&
      value.trim() &&
      !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value),
    'Invalid or empty text field',
  )
  return value.trim()
}

function identifier(value: unknown): string {
  requireValue(
    typeof value === 'string' &&
      /^[a-z][a-z0-9_-]{0,39}$/.test(value) &&
      value !== 'prototype' &&
      !Object.hasOwn(Object.prototype, value),
    'Invalid card ID',
  )
  return value
}

function list(value: unknown, min: number, max: number): unknown[] {
  requireValue(
    Array.isArray(value) &&
      value.length >= min &&
      value.length <= max &&
      Reflect.ownKeys(value).length === value.length + 1 &&
      Array.from({ length: value.length }, (_, i) => Object.getOwnPropertyDescriptor(value, i)?.value).every(
        (item) => item !== undefined,
      ),
    'Invalid list or item count',
  )
  return value
}

export function validatePlan(input: unknown): Plan {
  const plan = record(input, ['title', 'goal', 'cards'])
  const cards: Card[] = list(plan.cards, 3, 12).map((entry) => {
    const item = record(entry, ['id', 'title', 'task', 'depends', 'deliverable', 'check', 'kind'])
    const kind = item.kind
    requireValue(kind === 'brief' || kind === 'agent' || kind === 'result', 'Invalid card kind')
    const depends = list(item.depends, 0, 11).map(identifier)
    requireValue(
      depends.length === new Set(depends).size && (kind === 'brief') === !depends.length,
      'Only the brief may have no dependencies. Each dependency must be unique.',
    )
    return {
      id: identifier(item.id),
      title: field(item.title, 240),
      task: field(item.task),
      kind,
      depends,
      deliverable: field(item.deliverable),
      check: field(item.check),
    }
  })
  const index = new Map(cards.map((card) => [card.id, card]))
  requireValue(index.size === cards.length, 'Duplicate card ID')
  const results = cards.filter((card) => card.kind === 'result')
  requireValue(
    cards.filter((card) => card.kind === 'brief').length === 1 && results.length === 1,
    'Expected one brief and one result',
  )

  // Walk backwards so a detached branch cannot silently disappear from the result.
  const visiting = new Set<string>()
  const done = new Set<string>()
  function visit(id: string) {
    if (done.has(id)) return
    const card = index.get(id)
    requireValue(card, 'Unknown dependency')
    requireValue(!visiting.has(id), 'Circular dependency')
    visiting.add(id)
    card.depends.forEach(visit)
    visiting.delete(id)
    done.add(id)
  }
  visit(results[0].id)
  requireValue(done.size === cards.length, 'Every card must contribute to the result')
  return { title: field(plan.title, 240), goal: field(plan.goal, 2000), cards }
}

const action =
  /^(?:请|帮我|请帮我|please\s+)?(?:对比|比较|调研|研究|分析|评估|考察|关注|梳理|策划|筹备|设计|制定|规划|准备|包括|重点考虑|从|compare\b|assess\b|investigate\b|evaluate\b|explore\b|research\b|analy[sz]e\b|consider\b|cover\b|plan\b|design\b|organize\b|focus on\b)[:：\s]*/i
const separator = /、|,|以及|和|与|及|\s+and\s+|&/i
const stage =
  /^(?:首先|先|然后|接着|再|最后|第一步|第二步|第三步|first\b|then\b|next\b|finally\b)[,、：:\s]*/i

function short(text: string, limit = 80) {
  const chars = Array.from(text)
  return chars.length > limit ? chars.slice(0, limit - 1).join('') + '…' : text
}

function parse(goal: string, zh: boolean) {
  let body = goal.replace(/[。.!！?？;；\s]+$/u, '').replace(/[ \t]+/g, ' ')
  function take(pattern: RegExp) {
    const match = pattern.exec(body)
    if (!match || !match[1].trim()) return ''
    body = (body.slice(0, match.index).replace(/[。.,，、;；\s]+$/u, '') || body).trim()
    return match[1].trim()
  }
  const reason =
    /((?:目的是|以便|用于|旨在|为了|\bso that\s+|\bin order to\s+|\bto help\s+)[^。；;，,\n.!?]+)$/i
  const after = take(reason)
  const requested =
    take(
      /(?:^|[，,；;。\s]|并|最后|最终)(?:输出|交付物为?|交付|生成|形成|整理成|给出|撰写|产出)[:：\s]*(?:一份)?(.+)$/u,
    ) ||
    take(
      /\b(?:(?:and |then |finally )?(?:deliver(?:able)?|output|produce|write|provide))\b[:\s]*(?:(?:an?|the)\s+)?(.+)$/i,
    )
  const output = requested.split(/。|[!?！？]|\.\s+/u, 1)[0].trim()
  const purpose = after || take(reason)
  const parts = body
    .split(
      /(?:[。！？;；\n]|[.!?]\s+|，|,\s*(?=先|再|最后|比较|对比|研究|分析|评估|first\b|then\b|next\b|finally\b|compare\b|assess\b|consider\b|focus on\b))\s*/i,
    )
    .map((s) => s.trim())
    .filter(Boolean)
  const first = parts[0] || goal
  let title = first
  let subject = first
    .replace(action, '')
    .replace(/^(?:为|给|面向)(.+?)(?:策划|设计|筹备|规划)(.+)$/u, '$1的$2')
  let topics: string[] = []
  const stages = parts
    .filter((s) => stage.test(s))
    .map((s) => s.replace(stage, ''))
    .filter(Boolean)
  const staged = stages.length >= 2
  if (staged) {
    topics = stages
    if (stage.test(first)) title = subject = output || (zh ? '分阶段计划' : 'Phased plan')
  } else {
    // Prefer a separate list over a conjunction in the project name.
    const detail = parts.slice(1).join(',')
    for (const part of [detail, first]) {
      const text = part.replace(action, '')
      const split = text.search(separator)
      if (split < 0) continue
      // A qualifier before the list names the subject, e.g. "供应商的价格和时效".
      const prefix = text
        .slice(0, split)
        .match(/^(.+)(?:的|在|：|:\s*|\s+(?:on|by|across|in terms of|based on)\s+)/i)
      const suffix = text.slice(split).match(/\s+(?:for|among|of)\s+(.+)$/i)
      const scope = prefix?.[1] || suffix?.[1]
      const list = text
        .slice(prefix?.[0].length || 0, suffix ? -suffix[0].length : undefined)
        .replace(/(?:等|三个|两个)?方面(?:分析|比较|评估)?$/, '')
      const labels = list
        .split(separator)
        .map((s) => s.trim().replace(/^and\s+/i, ''))
        .filter(Boolean)
      if (labels.length < 2) continue
      topics = labels
      if (part === first && scope) {
        subject = scope
        title = part.slice(0, part.length - text.length) + scope
      }
      break
    }
  }
  const unique = [...new Set(topics)]
  if (unique.length > 3) unique.splice(2, unique.length - 2, unique.slice(2).join(zh ? '、' : ', '))
  const comparing = /比较|对比|比选|\bcompare\b/i.test(body)
  return {
    title: short(title),
    subject: short(subject || title),
    purpose: short(purpose, 120),
    topics: unique.length >= 2 ? unique.map((t) => short(t)) : [],
    output: short(
      output ||
        (comparing ? (zh ? '比较与建议' : 'Comparison and recommendation') : zh ? '行动方案' : 'Action plan'),
    ),
    staged,
    comparing,
  }
}

function work(topic: string, index: number, staged: boolean, zh: boolean) {
  const pair = (task: string, check: string, enTask: string, enCheck: string) =>
    zh ? [task, check] : [enTask, enCheck]
  if (staged)
    return [
      pair(
        '明确开始前必须具备的条件和第一项行动。',
        '列出负责人和启动条件。',
        'Identify prerequisites and the first action.',
        'Name the owner and entry criteria.',
      ),
      pair(
        '列出所需的上一步成果和本阶段主要工作。',
        '给出可观察的完成标志。',
        'List required inputs from the preceding step and the work needed.',
        'Define an observable completion test.',
      ),
      pair(
        '说明如何核验并移交成果。',
        '列出验收人和返工条件。',
        'Describe how to verify and hand off the work.',
        'Name the reviewer and the conditions for rework.',
      ),
    ][index]
  if (/风险|隐患|障碍|risk|obstacle/i.test(topic))
    return pair(
      '按发生可能性和影响排列问题，为首要风险设计预案。',
      '每项预案都有触发信号和应对动作。',
      'Rank failures by likelihood and impact. Plan for the leading risk.',
      'Each response has a trigger and a concrete action.',
    )
  if (/意愿|付费|愿付|willingness|intent/i.test(topic))
    return pair(
      '设计一项小规模测试，区分口头兴趣和实际承诺。',
      '说明测试对象、衡量指标和通过门槛。',
      'Design a small test that distinguishes interest from commitment.',
      'Specify the participants, metric and decision threshold.',
    )
  if (/预算|成本|费用|价格|报价|收费|cost|price|pricing|budget/i.test(topic))
    return pair(
      '拆分固定与可变费用，按同一用量估算总额和变动范围。',
      '标出币种、单价、数量及每项假设。',
      'Separate fixed and variable costs. Estimate totals at a common volume.',
      'Show currency, unit prices, quantities and assumptions.',
    )
  if (/时效|工期|周期|进度|时长|time|speed|schedule/i.test(topic))
    return pair(
      '统一起止时间的定义，比较常规和高峰条件下的耗时。',
      '时间单位一致，注明延误条件和数据缺口。',
      'Define start and end events. Compare elapsed time at normal and peak load.',
      'Use one time unit and identify delay conditions and gaps.',
    )
  if (/受众|读者|用户|需求|痛点|audience|customer|pain point|need/i.test(topic))
    return pair(
      '按使用情境区分人群，找出最迫切的问题和现有替代办法。',
      '关键判断有行为依据或明确的验证问题。',
      'Segment people by situation. Identify pressing needs and current workarounds.',
      'Support claims with observed behavior or a testable question.',
    )
  return [
    pair(
      '列出两种可行选择，按相同约束比较优缺点。',
      '指出每种选择适用和不适用的条件。',
      'Compare two plausible options under the same constraints.',
      'State when each option would succeed or fail.',
    ),
    pair(
      '拆解实施步骤，核对所需人员、资源和前置条件。',
      '指出主要瓶颈和可行的替代办法。',
      'Map the steps, resources and prerequisites for execution.',
      'Name the key bottleneck and a viable alternative.',
    ),
    pair(
      '模拟一次正常流程和一次例外情况，定位薄弱环节。',
      '说明例外情况的影响和补救方式。',
      'Trace a routine case and an exception to locate weak points.',
      'Explain the impact of the exception and the remedy.',
    ),
  ][index]
}

export function planGoal(input: string): Plan {
  const goal = field(input, 2000)
  const zh = /\p{Script=Han}/u.test(goal)
  const { title, subject, output, purpose, topics, comparing, staged } = parse(goal, zh)
  const dimensions = topics.length
    ? topics
    : zh
      ? ['目标与选择', '实施条件', '风险']
      : ['Options', 'Execution', 'Risks']
  const brief: Card = {
    id: 'brief',
    kind: 'brief',
    depends: [],
    title: zh ? '明确目标' : 'Define scope',
    task: zh
      ? `明确「${subject}」的受众、约束与成功标准${purpose ? '，' + purpose : ''}。`
      : `Define the audience, constraints and success criteria for ${subject}${purpose ? ' ' + purpose : ''}.`,
    deliverable: zh ? '目标与边界' : 'Scope and constraints',
    check: zh
      ? `确认「${output}」要回答的问题，标出待确认信息。`
      : `List questions for the ${output} and flag unknowns.`,
  }
  const branches: Card[] = dimensions.map((topic, i) => {
    const [task, check] = work(topic, i, staged, zh)
    return {
      id: 'work-' + (i + 1),
      kind: 'agent',
      depends: ['brief'],
      title: topic,
      task: zh
        ? `${staged ? '规划' : '考察'}「${topic}」。${task}`
        : (staged ? `Plan how to ${topic}. ` : `Examine ${topic}. `) + task,
      deliverable: zh
        ? topic + (staged ? '执行步骤' : comparing ? '对比表' : '分析记录')
        : topic + (staged ? ' steps' : comparing ? ' comparison' : ' findings'),
      check,
    }
  })
  const review: Card = {
    id: 'review',
    kind: 'agent',
    depends: branches.map((card) => card.id),
    title: staged ? (zh ? '串联阶段' : 'Sequence stages') : zh ? '综合判断' : 'Weigh findings',
    task: staged
      ? zh
        ? '依次核对阶段之间的输入和产出，补齐交接条件。'
        : 'Order the steps and resolve gaps between handoffs.'
      : zh
        ? '对照成功标准权衡各项发现，解释冲突并给出首选方案和备选方案。'
        : 'Weigh findings against the success criteria. Resolve conflicts and recommend a primary and fallback option.',
    deliverable: zh ? output + '草案' : `Draft ${output}`,
    check: zh
      ? '各项结论可追溯到工作记录，假设与事实分开。'
      : 'Trace conclusions to work notes and distinguish assumptions from facts.',
  }
  const result: Card = {
    id: 'result',
    kind: 'result',
    depends: ['review'],
    title: output,
    deliverable: output,
    task: zh
      ? `完成「${output}」，说明结论、依据和下一步行动。`
      : `Complete the ${output} with a decision, supporting evidence and next steps.`,
    check: zh
      ? `逐项核对${dimensions.join('、')}，列出未决问题。`
      : `Cover ${dimensions.join(', ')} and list unresolved questions.`,
  }
  return validatePlan({ title, goal, cards: [brief, ...branches, review, result] })
}

// An exact substring can still turn "18 people" into "8 people". Never split a number.
export function quoted(goal: string, text: string) {
  if (!text) return false
  const numbers = [...goal.matchAll(/\p{Nd}+(?:[.,]\p{Nd}+)*/gu)]
  const cutsNumber = (at: number) => numbers.some((m) => m.index < at && at < m.index + m[0].length)
  for (let i = goal.indexOf(text); i >= 0; i = goal.indexOf(text, i + 1)) {
    if (!cutsNumber(i) && !cutsNumber(i + text.length)) return true
  }
  return false
}
