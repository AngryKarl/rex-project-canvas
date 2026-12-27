import React, { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { ArrowUpRight, Waypoints } from 'lucide-react'
import App, { type Bridge } from './App.tsx'
import { assertPreset, requestSession } from './preset.ts'
import { readReplies, type ReplySource } from './replies.ts'
import {
  readLinkedSessionFromStorage,
  type LinkedSessionInfo,
  type RawSessionStatus,
} from './sessionLink.ts'

type SessionStatusSelector = <T>(selector: (snapshot: ReadonlyMap<string, RawSessionStatus>) => T) => T

type MainSlotProps = {
  useSessionStatus?: SessionStatusSelector
}

type SessionPanelProps = {
  sessionId?: string
  dismissOverlay?: () => void
}

type Client = ReplySource & {
  slots: {
    inject: (name: string, register: () => unknown) => void
    register: (props: Record<string, unknown>, view: React.ComponentType<any>) => unknown
  }
  layout?: {
    selectPanel?: (panelId: string | null) => void
  }
  workspaces: {
    list: {
      subscribe: (notify: () => void) => () => void
      getSnapshot: () => {
        archivedSessionIds?: readonly string[]
        items: { workspaceId: string; title?: string; path?: string }[]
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

const EMPTY_STATUSES: ReadonlyMap<string, RawSessionStatus> = new Map()
const noopStatusSelector: SessionStatusSelector = (selector) => selector(EMPTY_STATUSES)

export const inject = [
  'slots',
  'layout',
  'workspaces',
  'sessions',
  'uiWorkspace',
  'conversation',
  'uiConversation',
]

export function apply(ctx: Client) {
  const key = 'rex-project-canvas'
  const bridge: Bridge = {
    replies: (id, latestOnly, mode) => readReplies(ctx, id, latestOnly, mode),
    subscribe: (notify) => ctx.workspaces.list.subscribe(notify),
    workspaces: () =>
      ctx.workspaces.list.getSnapshot().items.map((w) => ({
        id: w.workspaceId,
        title: w.title || w.path?.split(/[\\/]/).pop() || 'Default',
      })),
    async compose(prompt, bind, workspaceId, active, mode = 'text', title) {
      const id = await ctx.sessions.create(requestSession(workspaceId, mode))
      await ctx.sessions.using(id, { source: 'controllerOperation' }, async (ref) => {
        const binding = await ref.ready
        if (!active()) return
        assertPreset(binding.session, mode)
        if (title) {
          // Naming is cosmetic. An unavailable title service must never trigger another session.
          await binding.session.rename?.(title).catch(() => {})
          if (!active()) return
        }
        const state = ctx.conversation.input.requestDraftInitialization(binding, {
          prompt,
          whenDraftExists: 'keep',
        })
        if (state !== 'applied') throw Error('Draft unavailable')
        flushSync(() => bind(id))
        ctx.uiWorkspace.openSession(id)
      })
    },
    async resume(id, active, draft) {
      if (ctx.workspaces.list.getSnapshot().archivedSessionIds?.includes(id)) throw Error('Archived')
      return ctx.sessions.using(id, { source: 'controllerOperation' }, async (ref) => {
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
        if (!active() || ctx.workspaces.list.getSnapshot().archivedSessionIds?.includes(id))
          throw Error('Unavailable')
        if (draft !== undefined) {
          const result = ctx.conversation.input.requestDraftInitialization(binding, {
            prompt: draft,
            whenDraftExists: 'keep',
          })
          if (result === 'preserved') return 'preserved' as const
          if (result !== 'applied') throw Error('Draft unavailable')
        }
        ctx.uiWorkspace.openSession(id)
        return 'opened' as const
      })
    },
    async open(id) {
      ctx.uiWorkspace.openSession(id)
    },
  }

  function HostCanvas({ useSessionStatus }: MainSlotProps) {
    const readStatuses = useSessionStatus ?? noopStatusSelector
    const sessionStatuses = readStatuses((snapshot) => snapshot)
    return <App bridge={bridge} sessionStatuses={sessionStatuses} />
  }

  function returnToCanvas(info: LinkedSessionInfo, sessionId: string, dismissOverlay?: () => void) {
    if (info.role === 'card' && info.cardId) {
      bridge.returnTo = {
        project: info.projectKey,
        card: info.cardId,
        session: sessionId,
        workspace: bridge.workspace ?? '',
      }
    } else if (info.role === 'revision' && info.cardId) {
      bridge.returnTo = {
        project: info.projectKey,
        card: info.cardId,
        session: sessionId,
        workspace: bridge.workspace ?? '',
        revision: true,
      }
    } else if (info.role === 'lead-chat' || info.role === 'lead-review') {
      bridge.returnTo = { project: info.projectKey, openLead: true }
    } else if (info.role === 'planning') {
      bridge.returnTo = { openPlan: true }
    }
    dismissOverlay?.()
    ctx.layout?.selectPanel?.(key)
  }

  function SessionCanvasSection({ sessionId, dismissOverlay }: SessionPanelProps) {
    const [info, setInfo] = useState<LinkedSessionInfo | undefined>(() =>
      sessionId ? readLinkedSessionFromStorage(sessionId) : undefined,
    )
    useEffect(() => {
      if (!sessionId) {
        setInfo(undefined)
        return
      }
      const sync = () => setInfo(readLinkedSessionFromStorage(sessionId))
      sync()
      window.addEventListener('storage', sync)
      return () => window.removeEventListener('storage', sync)
    }, [sessionId])

    if (!sessionId || !info) return null
    const zh = info.zh
    const roleLabel = {
      card: zh ? '任务节点' : 'Task card',
      revision: zh ? '修订会话' : 'Revision chat',
      'lead-chat': zh ? '总 Agent 对话' : 'Project lead chat',
      'lead-review': zh ? '项目评审' : 'Project review',
      planning: zh ? '项目编排' : 'Project planning',
    }[info.role]

    return (
      <div
        data-ui="rex-session-panel"
        style={{
          display: 'grid',
          gap: '6px',
          padding: '8px 10px',
          borderRadius: '10px',
          border: '1px solid var(--dsh-border, rgba(127, 127, 127, 0.22))',
          fontSize: '12px',
          lineHeight: 1.45,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
          <strong style={{ fontSize: '13px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {info.cardTitle ? `${info.cardTitle}` : info.projectTitle}
          </strong>
          <span style={{ opacity: 0.72, flexShrink: 0 }}>{roleLabel}</span>
        </div>
        {info.cardTitle && (
          <div style={{ opacity: 0.72, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {info.projectTitle}
          </div>
        )}
        {info.check && (
          <div
            style={{
              opacity: 0.85,
              display: '-webkit-box',
              WebkitLineClamp: 3,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
            }}
          >
            {info.deliverable ? `${info.deliverable} · ` : ''}
            {info.check}
          </div>
        )}
        {ctx.layout?.selectPanel && (
          <button
            type="button"
            data-ui="rex-session-return"
            onClick={() => returnToCanvas(info, sessionId, dismissOverlay)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '5px',
              marginTop: '2px',
              padding: '5px 10px',
              borderRadius: '8px',
              border: '1px solid currentColor',
              background: 'transparent',
              color: '#08765b',
              fontWeight: 600,
              fontSize: '12px',
              cursor: 'pointer',
            }}
          >
            <Waypoints size={13} />
            <span>{zh ? '返回 REX 画布' : 'Return to REX Canvas'}</span>
            <ArrowUpRight size={13} />
          </button>
        )}
      </div>
    )
  }

  ctx.slots.inject('main', () =>
    ctx.slots.register({ name: 'main', key, inject: () => ({}) }, HostCanvas),
  )
  ctx.slots.inject('sidebar.panellist', () =>
    ctx.slots.register(
      { name: 'sidebar.panellist', id: key, order: 8, label: () => 'REX Canvas' },
      ({ size }: { size?: number }) => <Waypoints size={size} />,
    ),
  )
  ctx.slots.inject('conversation.session.panel.section', () =>
    ctx.slots.register(
      {
        name: 'conversation.session.panel.section',
        id: key,
        order: 25,
        label: () => 'REX Project Canvas',
      },
      SessionCanvasSection,
    ),
  )
}
