import React from 'react'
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
      getSnapshot: () => { items: { workspaceId: string; title: string; path: string }[] }
    }
  }
  sessions: {
    create: (opts: { workspaceId: string }) => Promise<string>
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
    replies: (id, latestOnly) => readReplies(ctx, id, latestOnly),
    subscribe: (notify) => ctx.workspaces.list.subscribe(notify),
    workspaces: () =>
      ctx.workspaces.list.getSnapshot().items.map((w) => ({
        id: w.workspaceId,
        title: w.title || w.path.split(/[\\/]/).pop() || 'Default',
      })),
    async compose(prompt, bind, workspaceId, active) {
      if (!workspaceId) throw Error('Choose workspace')
      const id = await ctx.sessions.create({ workspaceId })
      await ctx.sessions.using(id, { source: 'controllerOperation' }, async (ref) => {
        const binding = await ref.ready
        if (!active()) return
        const state = ctx.conversation.input.requestDraftInitialization(binding, {
          prompt,
          whenDraftExists: 'keep',
        })
        if (state === 'blocked' || state === 'preserved') throw Error('Draft unavailable')
        flushSync(() => bind(id))
        ctx.uiWorkspace.openSession(id)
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
