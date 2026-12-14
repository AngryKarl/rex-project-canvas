import { CALCULATOR_PRESET } from './preset.ts'

// Preset children live outside the host's hot-reload tree. Resolve our exact
// guard by URL so an upgrade cannot reuse an older text-only module.
declare const GUARD_FILE: string
export const inject = ['agentPresets']
type Context = {
  agentPresets: {
    register(definition: {
      id: string
      name: string
      description: string
      order: number
      plugins: { id: string; name: string; config: { calculator: true } }[]
    }): Promise<() => Promise<void>>
  }
}
export async function* apply(ctx: Context) {
  yield await ctx.agentPresets.register({
    id: CALCULATOR_PRESET,
    name: 'REX Canvas Calculator',
    description: 'Project card with decimal arithmetic only',
    order: 91,
    plugins: [
      { id: 'rex-calculator', name: new URL(GUARD_FILE, import.meta.url).href, config: { calculator: true } },
    ],
  })
}
