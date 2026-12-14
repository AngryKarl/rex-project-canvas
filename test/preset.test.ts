import assert from 'node:assert/strict'
import test from 'node:test'
import { assertPreset, requestSession, TEXT_PRESET } from '../src/preset.ts'
import { apply } from '../src/guard.ts'

const projection = (preset: unknown) => ({
  projections: {
    faceOf: (key: string) => ({ getSnapshot: () => (key === 'agentPreset' ? preset : undefined) }),
  },
})
test('only explicit opt-in selects the calculation preset and the binding must match', () => {
  assert.deepEqual(requestSession('default'), { workspaceId: 'default', agentPreset: 'rex-canvas' })
  assert.deepEqual(requestSession('default', true), {
    workspaceId: 'default',
    agentPreset: 'rex-canvas-calc',
  })
  assert.equal(requestSession('default', false).agentPreset, TEXT_PRESET)
  assert.equal(requestSession('default', 'true' as unknown as boolean).agentPreset, TEXT_PRESET)
  for (const enabled of [undefined, false, true]) {
    assert.throws(() => requestSession('', enabled))
    const expected = enabled ? 'rex-canvas-calc' : 'rex-canvas'
    assert.doesNotThrow(() => assertPreset(projection(expected), enabled))
    for (const result of [
      null,
      undefined,
      'standard',
      'minimal',
      'rex-canvas-2',
      {},
      enabled ? TEXT_PRESET : 'rex-canvas-calc',
    ])
      assert.throws(() => assertPreset(projection(result), enabled))
    assert.throws(() => assertPreset({}, enabled))
  }
})

type Context = Parameters<typeof apply>[0]
type Created = Parameters<Context['on']>[1]
type Agent = Parameters<Created>[0]['agent']
type Guard = Parameters<Context['tools']['guard']>[0]
type Register = Parameters<Agent['ctx']['tools']['register']>
const dispose = () => {}
function fixture(calculator?: boolean) {
  let created: Created | undefined
  let check!: Guard
  const filters: unknown[] = []
  const ctx: Context = {
    on(event, listener) {
      assert.equal(event, 'agent/created')
      created = listener
      return dispose
    },
    tools: {
      restrict(filter) {
        filters.push(filter)
        return dispose
      },
      guard(rule) {
        check = rule
        return dispose
      },
    },
  }
  apply(ctx, { calculator })
  assert.deepEqual(filters, [{ allow: [] }])
  return { created, check }
}
function scope() {
  let current = 'rex-canvas-calc'
  let tool: Register[0] | undefined
  let options: Register[1] | undefined
  const agent: Agent = {
    ctx: {
      get: () => ({ composedPreset: () => current }),
      tools: {
        register(definition, config) {
          tool = definition
          options = config
          return dispose
        },
        get: () => tool,
      },
    },
  }
  return {
    agent,
    tool: () => tool,
    options: () => options,
    switchPreset: () => {
      current = 'standard'
    },
    shadow: () => {
      tool = { ...tool! }
    },
  }
}
test('text preset denies everything and never registers a calculator', () => {
  for (const flag of [undefined, false, 'true' as unknown as boolean]) {
    const { created, check } = fixture(flag)
    assert.equal(created, undefined)
    assert.match(check({ name: 'rex_calculate' })!, /disabled/)
    assert.match(check({ name: 'other' })!, /disabled/)
  }
  const stop = () => {
    throw Error('Unscoped')
  }
  assert.throws(() => apply({ tools: { restrict: stop, guard: stop }, on: stop }), /Unscoped/)
  assert.throws(() => apply({ tools: { restrict: () => dispose, guard: stop }, on: stop }), /Unscoped/)
})
test('allow only the registered definition on the exact agent, never a shadow, nested or other tool', () => {
  const { created, check } = fixture(true)
  const first = scope(),
    second = scope(),
    external = scope()
  external.switchPreset()
  for (const { agent } of [first, second, external]) created!({ agent })
  assert.equal(external.tool(), undefined)
  const call = { name: 'rex_calculate', agent: first.agent }
  assert.equal(check(call), undefined)
  assert.equal(check({ ...call, agent: second.agent }), undefined)
  assert.ok(check({ name: 'rex_calculate' }))
  assert.ok(check({ ...call, name: 'other' }))
  assert.ok(check({ ...call, parent: Symbol() }))
  assert.ok(check({ ...call, agent: external.agent }))
  assert.equal(first.options()!.when({ agent: first.agent }), true)
  assert.equal(first.options()!.when({ agent: second.agent }), false)
  first.shadow()
  assert.ok(check(call))
  second.switchPreset()
  assert.equal(second.options()!.when({ agent: second.agent }), false)
  assert.ok(check({ ...call, agent: second.agent }))
})
test('native calculator enforces one argument, returns JSON and renders only bounded text', async () => {
  const { created } = fixture(true)
  const s = scope()
  created!({ agent: s.agent })
  const tool = s.tool()!
  assert.equal(tool.name, 'rex_calculate')
  assert.equal(tool.parameters.additionalProperties, false)
  assert.deepEqual(tool.parameters.required, ['expression'])
  const args = { expression: '(18 + 12) * 2.5 - 5' }
  const result = await tool.execute(args)
  assert.deepEqual(result, { value: '70', rounded: false })
  assert.deepEqual(tool.output.render(args, result), [{ type: 'text', text: '70' }])
  assert.deepEqual(tool.output.render(args, await tool.execute({ expression: '1/3' })), [
    { type: 'text', text: '≈ 0.33333333' },
  ])
  for (const bad of [
    null,
    [],
    {},
    '2+2',
    { expression: 2 },
    { expression: '1 / 0' },
    { expression: '2', file: 'private' },
    Object.create(args),
  ])
    await assert.rejects(tool.execute(bad))
})
