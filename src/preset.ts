// Each request selects a preset for one session. Never change the host's default.
export const TEXT_PRESET = 'rex-canvas'
export const CALCULATOR_PRESET = 'rex-canvas-calc'
export type AgentMode = 'text' | 'calculator' | 'native'
export function normalizeMode(mode?: AgentMode | boolean): AgentMode {
  if (mode === 'native') return 'native'
  if (mode === true || mode === 'calculator') return 'calculator'
  return 'text'
}
const selected = (mode?: AgentMode | boolean) =>
  normalizeMode(mode) === 'calculator' ? CALCULATOR_PRESET : TEXT_PRESET

export function requestSession(workspaceId: string, mode?: AgentMode | boolean) {
  if (!workspaceId) throw Error('Choose workspace')
  if (normalizeMode(mode) === 'native') return { workspaceId }
  return { workspaceId, agentPreset: selected(mode) }
}
export type SessionProjection = { projections?: { faceOf(key: string): { getSnapshot(): unknown } } }
export function assertPreset(session: SessionProjection, mode?: AgentMode | boolean) {
  const actual = session.projections?.faceOf('agentPreset')?.getSnapshot()
  if (normalizeMode(mode) === 'native') {
    if (actual === TEXT_PRESET || actual === CALCULATOR_PRESET)
      throw Error('Expected native DSH agent session')
    return
  }
  if (actual !== selected(mode)) throw Error('REX Canvas preset unavailable')
}
