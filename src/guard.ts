import { calculatorTool } from './calculate.ts'
import { CALCULATOR_PRESET } from './preset.ts'

type Agent = {
  ctx: {
    get(name: 'agentPresets'): { composedPreset(ctx: Agent['ctx']): string | undefined } | undefined
    tools: {
      register(
        tool: typeof calculatorTool,
        options: { when: (context: { agent: Agent }) => boolean },
      ): () => void
      get(name: string, agent: Agent, toolSet?: unknown): unknown
    }
  }
}
type Context = {
  on(event: 'agent/created', receive: (event: { agent: Agent }) => void): () => void
  tools: {
    restrict(filter: { allow: string[] }): () => void
    guard(
      check: (call: {
        name: string
        agent?: Agent
        parent?: symbol
        toolSet?: unknown
      }) => string | undefined,
    ): () => void
  }
}
function enabled(agent: Agent) {
  return agent.ctx.get('agentPresets')?.composedPreset(agent.ctx) === CALCULATOR_PRESET
}

// The host owns these effects through the preset and Agent lifetimes.
export const inject = ['tools']
export function apply(ctx: Context, config?: { calculator?: boolean }) {
  // Restrictions hide every inherited tool, including any preset-level registrations.
  ctx.tools.restrict({ allow: [] })
  if (config?.calculator !== true) {
    ctx.tools.guard(() => 'Tools are disabled for this REX Canvas session. Return text only.')
    return
  }
  // Only allow our own implementation on the calling Agent. Block same-name
  // shadows, nested calls and registrations that survive a blank preset switch.
  ctx.tools.guard(({ agent, name, parent, toolSet }) => {
    if (
      agent &&
      name === calculatorTool.name &&
      parent === undefined &&
      enabled(agent) &&
      agent.ctx.tools.get(name, agent, toolSet) === calculatorTool
    )
      return undefined
    return 'Only rex_calculate is available for this REX Canvas session.'
  })
  ctx.on('agent/created', ({ agent }) => {
    if (!enabled(agent)) return
    agent.ctx.tools.register(calculatorTool, {
      when: ({ agent: caller }) => caller === agent && enabled(agent),
    })
  })
}
