import React from 'react'
import { assertPreset, requestSession } from './preset.ts'
import { flushSync } from 'react-dom'
import { Waypoints } from 'lucide-react'
import App, { type Bridge } from './App.tsx'
import { readReplies, type ReplySource } from './replies.ts'

type Client = ReplySource & {
  slots: {
    inject: (name: string, register: () => unknown) => void
    register: (props: Record<string, unknown>, view: React.ComponentType<{ size?: number }>) => unknown
  }
  workspaces: {
    list: {
      subscribe: (notify: () => void) => () => void
      getSnapshot: () => {
        archivedSessionIds?: readonly string[]
        items: { workspaceId: string; title: string; path: string }[]
      }
    }
  }
  sessions: {
    create: (opts: ReturnType<typeof requestSession>) => Promise<string>
  }
  conversation: {
    input: {
      requestDraftInitialization: (
        binding: unknown,
        options: { prompt: string; whenDraftExists: 'keep' },
      ) => string
    }
  }
  uiWorkspace: { openSession: (id: string) => void }
}
export const inject = ['slots', 'workspaces', 'sessions', 'uiWorkspace', 'conversation', 'uiConversation']
export function apply(ctx: Client) {
  const key = 'rex-project-canvas'
  const bridge: Bridge = {
    replies: (id, latestOnly, calculator) => readReplies(ctx, id, latestOnly, calculator),
    subscribe: (notify) => ctx.workspaces.list.subscribe(notify),
    workspaces: () =>
      ctx.workspaces.list.getSnapshot().items.map((w) => ({
        id: w.workspaceId,
        title: w.title || w.path.split(/[\\/]/).pop() || 'Default',
      })),
    async compose(prompt, bind, workspaceId, active, calculator = false, title) {
      const id = await ctx.sessions.create(requestSession(workspaceId, calculator))
      await ctx.sessions.using(id, { source: 'controllerOperation' }, async (ref) => {
        const binding = await ref.ready
        if (!active()) return
        assertPreset(binding.session, calculator)
        if (title) {
          // Naming is cosmetic. An unavailable title service must never trigger another session.
          await binding.session.rename?.(title).catch(() => {})
          if (!active()) return
        }
        const state = ctx.conversation.input.requestDraftInitialization(binding, {
          prompt,
          whenDraftExists: 'keep',
        })
        if (state === 'blocked' || state === 'preserved') throw Error('Draft unavailable')
        flushSync(() => bind(id))
        ctx.uiWorkspace.openSession(id)
      })
    },
    async resume(id, active) {
      if (ctx.workspaces.list.getSnapshot().archivedSessionIds?.includes(id)) throw Error('Archived')
      await ctx.sessions.using(id, { source: 'controllerOperation' }, async (ref) => {
        const binding = await ref.ready
        const state = binding.session.getSnapshot()
        if (
          binding.sessionId !== id ||
          binding.session.sessionId !== id ||
          state.sessionId !== id ||
          state.openState !== 'open' ||
          state.removed
        )
          throw Error('Unavailable')
        assertPreset(binding.session)
        if (active()) ctx.uiWorkspace.openSession(id)
      })
    },
    async open(id) {
      ctx.uiWorkspace.openSession(id)
    },
  }
  ctx.slots.inject('main', () =>
    ctx.slots.register({ name: 'main', key, inject: () => ({}) }, () => <App bridge={bridge} />),
  )
  ctx.slots.inject('sidebar.panellist', () =>
    ctx.slots.register(
      { name: 'sidebar.panellist', id: key, order: 8, label: () => 'REX Canvas' },
      ({ size }) => <Waypoints size={size} />,
    ),
  )
}
