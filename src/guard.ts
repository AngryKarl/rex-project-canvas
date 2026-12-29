import { calculatorTool } from './calculate.ts'
import { CALCULATOR_PRESET } from './preset.ts'

type Agent = {
  id?: string
  session?: { id?: string }
  sessionId?: string
  ctx: {
    get(name: 'agentPresets'): { composedPreset(ctx: Agent['ctx']): string | undefined } | undefined
    effect?: (callback: () => () => void) => () => void
    tools: {
      register(tool: typeof calculatorTool): () => void
      get(name: string, agent: Agent): unknown
    }
  }
}
type Context = {
  on(event: 'agent/created', receive: (event: { agent: Agent }) => void): () => void
  on(
    event: 'agent-preset/selected',
    receive: (sessionId: string, agentPreset: string | undefined) => void,
  ): () => void
  tools: {
    restrict(filter: { allow: string[] }): () => void
    guard(
      check: (call: {
        name: string
        agent?: Agent
        parent?: unknown
        definition?: unknown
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
  ctx.tools.guard(({ agent, name, parent, definition }) => {
    if (
      agent &&
      name === calculatorTool.name &&
      parent === undefined &&
      enabled(agent) &&
      (definition === undefined || definition === calculatorTool) &&
      agent.ctx.tools.get(name, agent) === calculatorTool
    )
      return undefined
    return 'Only rex_calculate is available for this REX Canvas session.'
  })
  const registrations = new Map<string, () => void>()
  ctx.on('agent/created', ({ agent }) => {
    if (!enabled(agent)) return
    const unregister = agent.ctx.tools.register(calculatorTool)
    const sessionId = agent.id ?? agent.session?.id ?? agent.sessionId
    if (!sessionId) return
    registrations.get(sessionId)?.()
    registrations.set(sessionId, unregister)
    agent.ctx.effect?.(() => () => {
      if (registrations.get(sessionId) === unregister) registrations.delete(sessionId)
    })
  })
  ctx.on('agent-preset/selected', (sessionId, agentPreset) => {
    if (agentPreset === CALCULATOR_PRESET) return
    const unregister = registrations.get(sessionId)
    if (!unregister) return
    registrations.delete(sessionId)
    unregister()
  })
}
