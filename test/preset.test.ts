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
type Agent = {
  id?: string
  session?: { id?: string }
  sessionId?: string
  ctx: {
    get(name: 'agentPresets'): { composedPreset(ctx: Agent['ctx']): string | undefined } | undefined
    effect?: (callback: () => () => void) => () => void
    tools: {
      register(tool: unknown): () => void
      get(name: string, agent: Agent): unknown
    }
  }
}
type Guard = Parameters<Context['tools']['guard']>[0]
const dispose = () => {}

function fixture(calculator?: boolean) {
  let created: ((event: { agent: Agent }) => void) | undefined
  let selected: ((sessionId: string, preset: string | undefined) => void) | undefined
  let check!: Guard
  let root: any
  const filters: unknown[] = []
  const ctx = {
    on(event: string, listener: (...args: any[]) => void) {
      if (event === 'agent/created') created = listener
      else if (event === 'agent-preset/selected') selected = listener
      else assert.fail('Unexpected event: ' + event)
      return dispose
    },
    tools: {
      restrict(filter: { allow: string[] }) {
        filters.push(filter)
        return dispose
      },
      setRoot(registry: any) {
        root = registry
        return dispose
      },
      guard(rule: Guard) {
        check = rule
        return dispose
      },
    },
  } as unknown as Context
  apply(ctx, { calculator })
  assert.deepEqual(filters, [{ allow: [] }])
  return { created, selected, check, root }
}

function scope(sessionId: string) {
  let current = 'rex-canvas-calc'
  let tool: any
  let unregistered = 0
  const agent: Agent = {
    id: sessionId,
    ctx: {
      get: () => ({ composedPreset: () => current }),
      tools: {
        register(definition) {
          tool = definition
          return () => {
            unregistered++
            tool = undefined
          }
        },
        get: () => tool,
      },
    },
  }
  return {
    agent,
    tool: () => tool,
    unregistered: () => unregistered,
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
    const { created, check, root } = fixture(flag)
    assert.equal(created, undefined)
    assert.match(check({ name: 'rex_calculate' })!, /disabled/)
    assert.match(check({ name: 'other' })!, /disabled/)
    // Root registry hides even agent-own tools such as cua_run_code in DSH 0.4+
    const cuaTool = { name: 'cua_run_code' }
    root.include({ get: () => cuaTool, getAll: () => [cuaTool] })
    assert.equal(root.get('cua_run_code', {}), undefined)
    assert.deepEqual(root.getAll({}), [])
  }
  const stop = () => {
    throw Error('Unscoped')
  }
  assert.throws(() => apply({ tools: { restrict: stop, guard: stop }, on: stop } as unknown as Context), /Unscoped/)
  assert.throws(
    () => apply({ tools: { restrict: () => dispose, guard: stop }, on: stop } as unknown as Context),
    /Unscoped/,
  )
})

test('allow only the registered definition on the exact agent and dispose on preset switch', () => {
  const { created, selected, check, root } = fixture(true)
  const first = scope('s-1'),
    second = scope('s-2'),
    external = scope('s-ext')
  external.switchPreset()
  for (const { agent } of [first, second, external]) created!({ agent })
  assert.equal(external.tool(), undefined)
  const calcDef = first.tool()
  // Calculator root exposes only exact calculatorTool and suppresses cua_run_code / shadows
  const cuaTool = { name: 'cua_run_code' }
  root.include({
    get: (name: string) => (name === 'rex_calculate' ? calcDef : name === 'cua_run_code' ? cuaTool : undefined),
    getAll: () => [calcDef, cuaTool],
  })
  assert.equal(root.get('cua_run_code', first.agent), undefined)
  assert.equal(root.get('rex_calculate', first.agent), calcDef)
  assert.deepEqual(root.getAll(first.agent), [calcDef])
  const call = { name: 'rex_calculate', agent: first.agent, definition: calcDef }
  assert.equal(check(call), undefined)
  assert.equal(check({ ...call, agent: second.agent }), undefined)
  assert.ok(check({ name: 'rex_calculate' }))
  assert.ok(check({ ...call, name: 'other' }))
  assert.ok(check({ ...call, parent: { token: 'nested' } }))
  assert.ok(check({ ...call, definition: { ...calcDef } }))
  assert.ok(check({ ...call, agent: external.agent }))
  first.shadow()
  assert.ok(check(call))

  // Switching blank calculator session to standard preset unregisters rex_calculate immediately.
  second.switchPreset()
  selected!('s-2', 'standard')
  assert.equal(second.unregistered(), 1)
  assert.equal(second.tool(), undefined)
  assert.ok(check({ ...call, agent: second.agent }))
})

test('native calculator is host-independent, enforces one argument, returns JSON and renders bounded text', async () => {
  const { created } = fixture(true)
  const s = scope('s-calc')
  created!({ agent: s.agent })
  const tool = s.tool()!
  assert.equal(tool.name, 'rex_calculate')
  assert.equal(tool.host, 'independent')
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
