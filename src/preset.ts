// Each request selects a preset for one session. Never change the host's default.
export const TEXT_PRESET = 'rex-canvas'
export const CALCULATOR_PRESET = 'rex-canvas-calc'
const selected = (calculator?: boolean) => (calculator === true ? CALCULATOR_PRESET : TEXT_PRESET)

export function requestSession(workspaceId: string, calculator?: boolean) {
  if (!workspaceId) throw Error('Choose workspace')
  return { workspaceId, agentPreset: selected(calculator) }
}
export type SessionProjection = { projections?: { faceOf(key: string): { getSnapshot(): unknown } } }
export function assertPreset(session: SessionProjection, calculator?: boolean) {
  if (session.projections?.faceOf('agentPreset')?.getSnapshot() !== selected(calculator))
    throw Error('REX Canvas preset unavailable')
}
