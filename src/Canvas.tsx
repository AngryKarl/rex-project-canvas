import React, { useLayoutEffect, useRef, useState } from 'react'
import {
  Background,
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  getSmoothStepPath,
  type EdgeProps,
  Handle,
  NodeToolbar,
  Position,
  ReactFlow,
  useUpdateNodeInternals,
  type Edge,
  type Node,
  type NodeProps,
  type OnNodesChange,
  type ReactFlowInstance,
  type Viewport,
  type XYPosition,
} from '@xyflow/react'
import {
  ArrowUpRight,
  ArrowRight,
  ArrowDown,
  Check,
  Link2,
  MessageSquare,
  Bot,
  CheckCircle2,
  CircleDashed,
  ClipboardCheck,
  FileText,
  Files,
  Maximize,
  Minus,
  PenLine,
  Plus,
  RefreshCw,
  Workflow,
} from 'lucide-react'
import flowCSS from '@xyflow/react/dist/style.css'
import canvasCSS from './canvas.css'
import type { Handoff } from './handoffs.ts'
import type { NodeAction } from './canvasAction.ts'
import type { LiveSessionState } from './sessionLink.ts'
import type { Card, Plan } from './planner.ts'
import { impactRole, linkRole, type Impact } from './impact.ts'

type Positions = Record<string, XYPosition>
type Status = 'ready' | 'blocked' | 'draft' | 'approved' | 'stale'
type Props = {
  plan: Plan
  links: Handoff[]
  activeLink?: Handoff
  choosing: boolean
  versions: Record<string, number>
  previews?: Record<string, string>
  chats: string[]
  liveStates?: Record<string, LiveSessionState>
  onInspect: (key: string) => void
  zh: boolean
  selected?: string
  selectedAction?: NodeAction
  onAction?: (action: NodeAction) => void
  impact?: Impact
  panelOpen: boolean
  overviewOpen: boolean
  positions: Positions
  statuses: Record<string, Status>
  onPositions: (positions: Positions) => void
  onSelect: (id?: string) => void
  onOpen: (id: string) => void
  onLinks: (id: string, depends: string[]) => void
}

const statusText = {
  ready: ['Ready', '可开始'],
  blocked: ['Waiting', '等待上游'],
  draft: ['For review', '待确认'],
  approved: ['Approved', '已确认'],
  stale: ['Recheck', '需复核'],
}
const impactText = {
  root: ['Origin', '起点'],
  direct: ['Direct', '直接影响'],
  indirect: ['Indirect', '间接影响'],
  unrelated: ['Outside this path', '不在影响路径上'],
}
const liveText: Record<LiveSessionState, [string, string]> = {
  running: ['Running', '运行中'],
  'waiting-user': ['Needs input', '待你确认'],
  unread: ['New reply', '有新回复'],
  failed: ['Failed', '执行异常'],
}
const desktop = { width: 252, height: 168, dx: 328, dy: 198 }
const phone = { width: 298, height: 130, dy: 150 }
const minZoom = 0.15
const maxZoom = 2
const styles = '@scope (.rex-canvas) {\n' + flowCSS + '\n}\n' + canvasCSS

type CardNode = Node<
  {
    card: Card
    status: Status
    zh: boolean
    number: number
    subtitle: string
    approvedPreview?: boolean
    stateLabel: string
    chat: boolean
    liveState?: LiveSessionState
    compact: boolean
    action?: NodeAction
    showAction: boolean
    toolbarPosition: Position
    onAction?: Props['onAction']
    emphasis?: 'endpoint' | 'muted'
    effect: ReturnType<typeof impactRole>
    onOpen: Props['onOpen']
  },
  'card'
>

function ProjectCard({ id, data, sourcePosition, targetPosition }: NodeProps<CardNode>) {
  const { card, status, zh, number, effect, onOpen, action, showAction, toolbarPosition, onAction, compact } = data
  const review = card.kind === 'agent' && id === 'review'
  const role = review ? 'review' : card.kind
  const Icon = { brief: FileText, agent: Bot, review: ClipboardCheck, result: Files }[role]
  const label = {
    brief: zh ? '项目简报' : 'Brief',
    agent: (zh ? '智能体 ' : 'Agent ') + String(number).padStart(2, '0'),
    review: zh ? '复核' : 'Review',
    result: zh ? '交付' : 'Result',
  }[role]
  const StateIcon = {
    ready: null,
    blocked: CircleDashed,
    draft: PenLine,
    approved: CheckCircle2,
    stale: RefreshCw,
  }[status]
  const update = useUpdateNodeInternals()
  useLayoutEffect(() => {
    update(id)
  }, [id, update, sourcePosition, targetPosition])

  return (
    <div
      className="rex-card"
      data-card-id={id}
      data-role={role}
      data-status={status}
      data-impact={effect}
      data-emphasis={data.emphasis}
    >
      {card.kind !== 'brief' && <Handle type="target" position={targetPosition ?? Position.Left} />}
      <div className="rex-card-role">
        <span>
          <Icon size={16} />
        </span>
        {label}
        {data.liveState ? (
          <small className="rex-live-badge" data-live={data.liveState}>
            <i />
            {liveText[data.liveState][zh ? 1 : 0]}
          </small>
        ) : (
          data.chat && (
            <span className="rex-chat-mark" title={zh ? '已关联 DSH 对话' : 'Linked DSH chat'}>
              <MessageSquare size={13} />
            </span>
          )
        )}
        {effect && effect !== 'unrelated' && (
          <small className="rex-impact-label">{impactText[effect][zh ? 1 : 0]}</small>
        )}
      </div>
      <div className="rex-card-title" title={card.title}>
        {card.title}
      </div>
      <div className="rex-card-description">
        <div
          className="rex-card-task"
          data-preview={data.approvedPreview ? 'approved' : undefined}
          title={data.subtitle}
        >
          {data.subtitle}
        </div>
      </div>
      <div className="rex-card-footer">
        <span className="rex-card-state">
          {StateIcon ? <StateIcon size={14} /> : <span className="rex-card-dot" />}
          <span className="rex-state-text" title={data.stateLabel}>
            {data.stateLabel}
          </span>
        </span>
        <button
          type="button"
          className="rex-card-open nodrag nopan"
          aria-label={(zh ? '打开 ' : 'Open ') + card.title}
          onDoubleClick={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation()
            onOpen(id)
          }}
        >
          {zh ? '打开' : 'Open'}
          <ArrowUpRight size={15} />
        </button>
      </div>
      {card.kind !== 'result' && <Handle type="source" position={sourcePosition ?? Position.Right} />}
      {action && (
        <NodeToolbar
          isVisible={showAction}
          position={toolbarPosition}
          offset={compact ? 6 : 10}
          className="rex-node-toolbar"
        >
          <button
            type="button"
            className="rex-node-action nodrag nopan"
            data-ui="node-action"
            data-kind={action.kind}
            data-tone={action.tone ?? 'neutral'}
            onDoubleClick={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation()
              onAction?.(action)
            }}
          >
            <span>{action.label}</span>
            <ArrowRight size={14} />
          </button>
        </NodeToolbar>
      )}
    </div>
  )
}

const nodeTypes = { card: ProjectCard }

type RouteData = {
  kind: Handoff['kind']
  included: boolean
  active: boolean
  muted: boolean
  label: string
  version: number
  compact: boolean
  offset: number
  detour?: number
  shift: number
  inspect: Props['onInspect']
}

function RouteEdge(props: EdgeProps<Edge<RouteData>>) {
  const { id, sourceX: sx, sourceY: sy, targetX: tx, targetY: ty, data } = props
  const { kind, included, active, muted, label, version, compact, offset, detour, shift, inspect } = data!
  // On stacked boards, switch sides in the gap before the receiver.
  const across = compact && props.sourcePosition !== props.targetPosition
  const centerY = across ? ty - (Math.sign(ty - sy) * phone.dy) / 2 : undefined
  let [path, x, y] = compact
    ? getSmoothStepPath({ ...props, offset, centerY, borderRadius: 10 })
    : getBezierPath(props)
  if (compact) {
    if (across) x = sx + (props.sourcePosition === Position.Right ? offset : -offset)
    y = (sy + (centerY ?? ty)) / 2 + shift
  } else if (shift && detour === undefined) {
    // Evaluate the same horizontal cubic at an off-centre point on crossing links.
    const t = 0.5 + shift
    x = sx + (tx - sx) * (1.5 * t - 1.5 * t ** 2 + t ** 3)
    y = sy + (ty - sy) * (3 * t ** 2 - 2 * t ** 3)
  }
  // A dependency can skip a whole column. Take the outside lane, clear of its cards.
  if (detour !== undefined && tx - sx > 100) {
    const r = 14,
      d = detour > sy ? 1 : -1
    x = (sx + tx) / 2 + shift
    y = detour
    path = `M${sx} ${sy} h16 q${r} 0 ${r} ${d * r} V${y - d * r} q0 ${d * r} ${r} ${d * r} H${tx - 44} q${r} 0 ${r} ${-d * r} V${ty + d * r} q0 ${-d * r} ${r} ${-d * r} H${tx}`
  }
  const Icon = !included ? Link2 : kind === 'used' ? Check : compact ? ArrowDown : ArrowRight
  return (
    <>
      <BaseEdge id={id} path={path} interactionWidth={20} />
      {included && (kind === 'ready' || kind === 'changed') && (
        <path key={version} d={path} className="rex-pulse" pathLength={1} fill="none" pointerEvents="none" />
      )}
      <EdgeLabelRenderer>
        <div className="rex-waypoint" style={{ transform: `translate(-50%,-50%) translate(${x}px,${y}px)` }}>
          <button
            type="button"
            className="nodrag nopan"
            data-handoff={id}
            data-kind={kind}
            data-muted={muted}
            aria-pressed={active}
            aria-label={label}
            title={label}
            onClick={(e) => {
              e.stopPropagation()
              inspect(id)
            }}
          >
            <span>
              {kind === 'changed' && included ? 'v' + version : <Icon size={15} strokeWidth={2.25} />}
            </span>
          </button>
        </div>
      </EdgeLabelRenderer>
    </>
  )
}
const edgeTypes = { handoff: RouteEdge }

// Validated dependencies form a DAG. Assign a column after the last prerequisite,
// keeping parallel branches in their original order and centered on their parent.
function layout(cards: Card[]) {
  const index = new Map(cards.map((card) => [card.id, card]))
  function depth(card: Card): number {
    return card.depends.length ? 1 + Math.max(...card.depends.map((id) => depth(index.get(id)!))) : 0
  }
  const columns: Card[][] = []
  for (const card of cards) (columns[depth(card)] ??= []).push(card)
  const horizontal: Positions = {}
  const vertical: Positions = {}
  let row = 0
  columns.forEach((column, x) =>
    column.forEach(({ id }, y) => {
      horizontal[id] = { x: x * desktop.dx, y: (y - (column.length - 1) / 2) * desktop.dy }
      vertical[id] = { x: 0, y: row++ * phone.dy }
    }),
  )
  return { horizontal, vertical }
}

type Size = { width: number; height: number }

function frame(positions: Positions, size: Size, compact: boolean): Viewport {
  const card = compact ? phone : desktop
  const points = Object.values(positions)
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  const width = Math.max(...xs) - x + card.width
  const height = Math.max(...ys) - y + card.height
  const zoom = Math.max(
    minZoom,
    Math.min(1.12, (size.width - (compact ? 92 : 68)) / width, (size.height - 130) / height),
  )
  return {
    zoom,
    x: (size.width - width * zoom) / 2 - x * zoom,
    y: (size.height - height * zoom) / 2 - y * zoom,
  }
}

function duration() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 210
}

export default function Canvas({
  plan,
  links,
  activeLink,
  choosing,
  versions,
  previews,
  chats,
  liveStates,
  onInspect,
  zh,
  selected,
  selectedAction,
  onAction,
  impact,
  panelOpen,
  overviewOpen,
  positions,
  statuses,
  onPositions,
  onSelect,
  onOpen,
  onLinks,
}: Props) {
  const host = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<Size>({ width: 0, height: 0 })
  const [flow, setFlow] = useState<ReactFlowInstance<CardNode, Edge>>()
  const [zoom, setZoom] = useState(1)
  const [drag, setDrag] = useState<Positions>({})
  const restore = useRef<Viewport | null>(null)
  const lastBoard = useRef('')
  const compact = size.width < 820 && size.height > size.width * 0.85
  const dimensions = compact ? phone : desktop
  const { cards } = plan
  const { horizontal, vertical } = layout(cards)
  const auto = compact ? vertical : horizontal
  const placed: Positions = {}
  // Persist one set of board coordinates. A phone uses the same manual offsets
  // against a stacked layout so changing screen width doesn't overwrite edits.
  for (const { id } of cards) {
    const saved = positions[id] ?? horizontal[id]
    placed[id] = drag[id] ?? {
      x: auto[id].x + saved.x - horizontal[id].x,
      y: auto[id].y + saved.y - horizontal[id].y,
    }
  }

  useLayoutEffect(() => {
    const observer = new ResizeObserver(([{ contentRect }]) => {
      setSize({ width: contentRect.width, height: contentRect.height })
    })
    observer.observe(host.current!)
    return () => observer.disconnect()
  }, [])

  const board = JSON.stringify([size, plan.goal, cards.map((card) => [card.id, card.depends])])
  const focus = panelOpen ? selected : undefined
  const tray = activeLink ? activeLink.source + ':' + activeLink.target : choosing ? 'branches' : undefined
  useLayoutEffect(() => {
    if (!flow || !size.width || !size.height) return
    const changed = lastBoard.current !== board
    lastBoard.current = board
    if (changed) restore.current = null
    const overview = frame(placed, size, compact)
    const available = size.width - 435
    const stage = host.current?.parentElement
    const overlay = tray && stage?.querySelector<HTMLElement>('.rc-handoff,.rc-branches')
    if (overlay && stage) {
      restore.current ??= changed ? overview : flow.getViewport()
      // offsetTop ignores the sheet's entrance animation.
      const top =
        overlay.offsetTop +
        (overlay.offsetParent === stage ? 0 : (overlay.offsetParent as HTMLElement).offsetTop)
      // Keep a gutter above the tray. If space is very tight, prioritise its two endpoints.
      const area = { ...size, height: Math.max(135, top + 44) }
      let view = frame(placed, area, compact)
      if (activeLink && view.zoom < 0.34) {
        const { source, target } = activeLink
        view = frame({ [source]: placed[source], [target]: placed[target] }, area, compact)
      }
      void flow.setViewport(view, { duration: changed ? 0 : duration() })
      setZoom(view.zoom)
    } else if (overviewOpen && available >= 320) {
      restore.current ??= changed ? overview : flow.getViewport()
      const view = frame(placed, { ...size, width: available }, compact)
      void flow.setViewport(view, {
        duration: changed ? 0 : duration(),
      })
      setZoom(view.zoom)
    } else if (focus && placed[focus] && available >= 180) {
      restore.current ??= changed ? overview : flow.getViewport()
      const zoom = Math.min(1.1, (available - 28) / dimensions.width, (size.height - 120) / dimensions.height)
      const { x, y } = placed[focus]
      void flow.setViewport(
        {
          zoom,
          x: available / 2 - (x + dimensions.width / 2) * zoom,
          y: size.height / 2 - (y + dimensions.height / 2) * zoom,
        },
        { duration: changed ? 0 : duration() },
      )
      setZoom(zoom)
    } else if (changed || restore.current) {
      const view = restore.current ?? overview
      void flow.setViewport(view, { duration: changed ? 0 : duration() })
      setZoom(view.zoom)
      restore.current = null
    }
    // Dragging and text/status edits intentionally leave the camera alone.
  }, [flow, board, focus, overviewOpen, tray])

  const onNodesChange: OnNodesChange<CardNode> = (changes) => {
    for (const change of changes) {
      if (change.type !== 'position' || !change.position) continue
      const { id, position, dragging } = change
      if (dragging) {
        setDrag({ [id]: position })
      } else {
        setDrag({})
        onPositions({
          ...positions,
          [id]: {
            x: horizontal[id].x + position.x - auto[id].x,
            y: horizontal[id].y + position.y - auto[id].y,
          },
        })
      }
    }
  }

  const title = (id: string) => cards.find((c) => c.id === id)!.title
  const endpoints = activeLink && [activeLink.source, activeLink.target]
  const related =
    selected &&
    new Set([
      selected,
      ...links
        .filter((l) => l.source === selected || l.target === selected)
        .flatMap((l) => [l.source, l.target]),
    ])
  let agent = 0
  const nodes: CardNode[] = cards.map((card) => {
    const { id } = card
    const status = statuses[id] ?? 'blocked'
    const inputs = links.filter((l) => l.target === id)
    const waiting = inputs.filter((l) => l.kind === 'waiting')
    const changes = inputs.filter((l) => l.kind === 'changed')
    const changed = changes[0]
    const progress = inputs.length > 1 ? inputs.length - waiting.length + '/' + inputs.length + ' · ' : ''
    let stateLabel = statusText[status][zh ? 1 : 0]
    if (waiting.length) {
      stateLabel =
        progress +
        (waiting.length === 1 ? (zh ? '等待 ' : 'Waiting on ') + title(waiting[0].source) : stateLabel)
    } else if (status === 'approved') stateLabel += ' · v' + versions[id]
    else if (status === 'blocked') stateLabel = zh ? '待复核依据' : 'Check evidence'
    else if (changed && status === 'stale') {
      const what =
        changed.previousIncluded !== changed.included
          ? zh
            ? '权限变更'
            : 'Scope changed'
          : 'v' + changed.previous + ' → v' + changed.version
      stateLabel +=
        ' · ' +
        (changes.length > 1
          ? changes.length + (zh ? ' 项变更' : ' changes')
          : title(changed.source) + ' ' + what)
    } else if (status === 'ready') stateLabel = progress + stateLabel
    const approvedText = status === 'approved' ? previews?.[id]?.trim() : ''
    const subtitle =
      approvedText ||
      (card.kind === 'brief' ? plan.goal : card.deliverable === card.title ? card.task : card.deliverable)
    const effect = impactRole(impact, id)
    const emphasis = endpoints
      ? endpoints.includes(id)
        ? 'endpoint'
        : 'muted'
      : related && !related.has(id) && !effect
        ? 'muted'
        : undefined
    const rightward = !compact || (horizontal[id].x / desktop.dx) % 2 === 0
    const hasBelow =
      !compact &&
      cards.some(
        (other) =>
          other.id !== id &&
          Math.abs(placed[other.id].x - placed[id].x) < dimensions.width * 0.8 &&
          placed[other.id].y > placed[id].y,
      )
    const hasAbove =
      !compact &&
      cards.some(
        (other) =>
          other.id !== id &&
          Math.abs(placed[other.id].x - placed[id].x) < dimensions.width * 0.8 &&
          placed[other.id].y < placed[id].y,
      )
    if (card.kind === 'agent' && id !== 'review') agent++
    return {
      id,
      type: 'card',
      position: placed[id],
      selected: selected === id,
      width: dimensions.width,
      height: dimensions.height,
      measured: { width: dimensions.width, height: dimensions.height },
      sourcePosition: rightward ? Position.Right : Position.Left,
      targetPosition: rightward ? Position.Left : Position.Right,
      data: {
        card,
        status,
        effect,
        zh,
        number: agent,
        onOpen,
        subtitle,
        approvedPreview: !!approvedText,
        stateLabel,
        chat: chats.includes(id),
        liveState: liveStates?.[id],
        compact,
        action: selected === id ? selectedAction : undefined,
        showAction:
          selected === id &&
          !!selectedAction &&
          !panelOpen &&
          !overviewOpen &&
          !activeLink &&
          !choosing &&
          !impact &&
          !drag[id],
        toolbarPosition: hasBelow && !hasAbove ? Position.Top : Position.Bottom,
        onAction,
        emphasis,
      },
      ariaLabel: [card.title, stateLabel, effect && impactText[effect][zh ? 1 : 0]]
        .filter(Boolean)
        .join(', '),
    }
  })
  // Short links have little room for a label. Reserve their slots first.
  const slots: XYPosition[] = []
  const reserve = (x: number, y: number, vertical: boolean) => {
    const delta =
      [0, -45, 45, -90, 90, -135, 135].find((d) =>
        slots.every(
          (p) => Math.abs(p.x - x - (vertical ? 0 : d)) >= 42 || Math.abs(p.y - y - (vertical ? d : 0)) >= 42,
        ),
      ) ?? 0
    slots.push({ x: x + (vertical ? 0 : delta), y: y + (vertical ? delta : 0) })
    return delta
  }
  const ys = Object.values(placed).map((p) => p.y)
  const span = (link: Handoff) => vertical[link.target].y - vertical[link.source].y
  const edges: Edge<RouteData>[] = [...links]
    .sort((a, b) => span(a) - span(b))
    .map(({ source, target, kind, version, included }) => {
      const role = linkRole(impact, source, target)
      const id = source + ':' + target
      const active = activeLink?.source === source && activeLink.target === target
      const focused = active || (selected !== undefined && (selected === source || selected === target))
      const muted = role === 'unrelated' || (!role && !!(selected || activeLink) && !focused)
      const name = !included
        ? ['Dependency only', '仅依赖']
        : {
            waiting: ['Awaiting approval', '等待确认'],
            ready: ['Available', '可交接'],
            used: ['Last used', '上次采用'],
            changed: ['Changed', '交接变更'],
          }[kind]
      const label =
        title(source) +
        ' → ' +
        title(target) +
        ' · ' +
        name[zh ? 1 : 0] +
        (kind !== 'waiting' && included ? ' v' + version : '')
      const depth = (horizontal[target].x - horizontal[source].x) / desktop.dx
      const skip = !compact && depth > 1
      const detour = skip
        ? placed[source].y + placed[target].y > 0
          ? Math.max(...ys) + desktop.height + 32
          : Math.min(...ys) - 32
        : undefined
      const offset = 20 + (9 * Math.abs(vertical[target].y - vertical[source].y)) / phone.dy
      const a = placed[source],
        b = placed[target]
      const cross =
        !compact &&
        !skip &&
        links.some(
          (l) =>
            l.source !== source &&
            horizontal[l.source].x === horizontal[source].x &&
            horizontal[l.target].x === horizontal[target].x &&
            horizontal[l.source].y + horizontal[l.target].y === horizontal[source].y + horizontal[target].y,
        )
      const side = (horizontal[source].x / desktop.dx) % 2 === 0
      const shift = compact
        ? reserve(
            a.x + (side ? phone.width + offset : -offset),
            (a.y + b.y) / 2 + phone.height / 2 - (depth % 2 === 0 ? phone.dy / 4 : 0),
            true,
          )
        : detour !== undefined
          ? reserve((a.x + b.x + desktop.width) / 2, detour, false)
          : cross
            ? -0.15
            : 0
      return {
        id,
        source,
        target,
        selectable: false,
        focusable: false,
        type: 'handoff',
        className: [
          'rex-link-' + kind,
          active ? 'rex-link-active' : '',
          role ? 'rex-edge-' + role : focused ? 'rex-edge-focus' : muted ? 'rex-edge-unrelated' : '',
        ].join(' '),
        data: {
          kind,
          included,
          active,
          muted,
          label,
          version,
          compact,
          detour,
          offset,
          shift,
          inspect: onInspect,
        },
      }
    })

  function fit(reset: boolean) {
    if (reset) onPositions({})
    const bounds = reset ? auto : placed
    const overview = frame(bounds, size, compact)
    if (restore.current) restore.current = overview
    const area = restore.current ? { ...size, width: size.width - 435 } : size
    const next = frame(bounds, area, compact)
    void flow?.setViewport(next, { duration: duration() })
    setZoom(next.zoom)
  }

  function keyDown(event: React.KeyboardEvent) {
    const target = event.target as HTMLElement
    const id = target.dataset.id
    if (!target.matches('.react-flow__node') || !id || event.nativeEvent.isComposing) return
    // Escape belongs to the shell. Leave Shift+Arrow to React Flow for nudging a card.
    const arrow = event.key.startsWith('Arrow')
    if (!arrow && event.key !== 'Enter' && event.key !== ' ') return
    if (tray || overviewOpen || panelOpen || event.metaKey || event.ctrlKey || event.altKey) {
      event.stopPropagation()
      return
    }
    if (event.shiftKey) return
    event.preventDefault()
    event.stopPropagation()
    if (event.key === 'Enter') return onOpen(id)
    if (event.key === ' ') return onSelect(id)

    // Follow real links, not just neighbouring columns. At a fork pick the closest branch.
    const dy = (key: string) => placed[key].y - placed[id].y
    const upstream = cards.find((card) => card.id === id)?.depends
    const next = cards
      .filter((card) => {
        if (event.key === 'ArrowRight') return card.depends.includes(id)
        if (event.key === 'ArrowLeft') return upstream?.includes(card.id)
        if (horizontal[card.id].x !== horizontal[id].x) return false
        return event.key === 'ArrowUp' ? dy(card.id) < 0 : dy(card.id) > 0
      })
      .sort((a, b) => Math.abs(dy(a.id)) - Math.abs(dy(b.id)))[0]
    if (!next) return
    onSelect(next.id)
    host.current
      ?.querySelector<HTMLElement>(`.react-flow__node[data-id="${next.id}"]`)
      ?.focus({ preventScroll: true })
  }

  return (
    <div className="rex-canvas" data-compact={compact} ref={host} onKeyDownCapture={keyDown}>
      <style>{styles}</style>
      {size.width > 0 && size.height > 0 && (
        <ReactFlow<CardNode, Edge>
          aria-label={zh ? '项目画布' : 'Project canvas'}
          ariaLabelConfig={{
            'node.a11yDescription.default': zh
              ? '空格选择，左右键沿连线切换，上下键切换分支，Shift 加方向键移动，回车打开，Esc 返回。'
              : 'Space selects, left/right follow links, up/down switch branches, Shift+arrows move, Enter opens, Escape returns.',
          }}
          nodes={nodes}
          nodeTypes={nodeTypes}
          edges={edges}
          edgeTypes={edgeTypes}
          onEdgeClick={(_, edge) => onInspect(edge.id)}
          onNodesChange={onNodesChange}
          onNodeClick={(event, node) => {
            if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus({ preventScroll: true })
            onSelect(node.id)
          }}
          onNodeDoubleClick={(_, node) => onOpen(node.id)}
          onPaneClick={() => onSelect()}
          onInit={setFlow}
          onConnect={({ source, target }) => {
            const card = cards.find((c) => c.id === target)
            if (card && source !== target && !card.depends.includes(source))
              onLinks(target, [...card.depends, source])
          }}
          defaultViewport={frame(placed, size, compact)}
          minZoom={minZoom}
          maxZoom={maxZoom}
          onMove={(_, view) => setZoom(view.zoom)}
          onMoveEnd={(_, view) => setZoom(view.zoom)}
          panOnScroll
          panOnScrollSpeed={1}
          zoomOnScroll={false}
          zoomOnPinch
          zoomOnDoubleClick={false}
          nodeDragThreshold={4}
          selectionKeyCode={null}
          multiSelectionKeyCode={null}
          deleteKeyCode={null}
          connectionRadius={24}
          attributionPosition="bottom-right"
        >
          <Background gap={22} size={1.12} color="var(--rex-dot)" />
        </ReactFlow>
      )}
      {!tray && (
        <div className="rex-canvas-tools" role="group" aria-label={zh ? '画布工具' : 'Canvas tools'}>
          <button
            type="button"
            title={zh ? '缩小' : 'Zoom out'}
            data-action="zoom-out"
            disabled={zoom <= minZoom}
            onClick={() => flow?.zoomOut({ duration: duration() })}
          >
            <Minus size={16} />
          </button>
          <output>{Math.round(zoom * 100)}%</output>
          <button
            type="button"
            title={zh ? '放大' : 'Zoom in'}
            data-action="zoom-in"
            disabled={zoom >= maxZoom}
            onClick={() => flow?.zoomIn({ duration: duration() })}
          >
            <Plus size={16} />
          </button>
          <span />
          <button
            type="button"
            title={zh ? '适应画布' : 'Fit to view'}
            data-action="fit"
            onClick={() => fit(false)}
          >
            <Maximize size={16} />
          </button>
          <button
            type="button"
            title={zh ? '自动排列' : 'Auto layout'}
            data-action="layout"
            onClick={() => fit(true)}
          >
            <Workflow size={17} />
          </button>
        </div>
      )}
    </div>
  )
}
