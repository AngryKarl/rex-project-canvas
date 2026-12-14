import React, { useLayoutEffect, useRef, useState } from 'react'
import {
  Background,
  Handle,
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
import type { Card, Plan } from './planner.ts'
import { impactRole, linkRole, type Impact } from './impact.ts'

type Positions = Record<string, XYPosition>
type Status = 'ready' | 'blocked' | 'draft' | 'approved' | 'stale'
type Props = {
  plan: Plan
  zh: boolean
  selected?: string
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
    effect: ReturnType<typeof impactRole>
    onOpen: Props['onOpen']
  },
  'card'
>

function ProjectCard({ id, data, sourcePosition, targetPosition }: NodeProps<CardNode>) {
  const { card, status, zh, number, effect, onOpen } = data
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
    <div className="rex-card" data-card-id={id} data-role={role} data-status={status} data-impact={effect}>
      {card.kind !== 'brief' && <Handle type="target" position={targetPosition ?? Position.Left} />}
      <div className="rex-card-role">
        <span>
          <Icon size={16} />
        </span>
        {label}
        {effect && effect !== 'unrelated' && (
          <small className="rex-impact-label">{impactText[effect][zh ? 1 : 0]}</small>
        )}
      </div>
      <div className="rex-card-title" title={card.title}>
        {card.title}
      </div>
      <div className="rex-card-description">
        <div className="rex-card-task" title={card.task}>
          {card.task}
        </div>
      </div>
      <div className="rex-card-footer">
        <span className="rex-card-state">
          {StateIcon ? <StateIcon size={14} /> : <span className="rex-card-dot" />}
          {statusText[status][zh ? 1 : 0]}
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
    </div>
  )
}

const nodeTypes = { card: ProjectCard }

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
  zh,
  selected,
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
  useLayoutEffect(() => {
    if (!flow || !size.width || !size.height) return
    const changed = lastBoard.current !== board
    lastBoard.current = board
    if (changed) restore.current = null
    const overview = frame(placed, size, compact)
    const available = size.width - 435
    if (overviewOpen && available >= 320) {
      restore.current ??= changed ? overview : flow.getViewport()
      void flow.setViewport(frame(placed, { ...size, width: available }, compact), {
        duration: changed ? 0 : duration(),
      })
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
    } else if (changed || restore.current) {
      void flow.setViewport(restore.current ?? overview, { duration: changed ? 0 : duration() })
      restore.current = null
    }
    // Dragging and text/status edits intentionally leave the camera alone.
  }, [flow, board, focus, overviewOpen])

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

  let agent = 0
  const nodes: CardNode[] = cards.map((card) => {
    const { id } = card
    const status = statuses[id] ?? 'blocked'
    const effect = impactRole(impact, id)
    const rightward = !compact || (horizontal[id].x / desktop.dx) % 2 === 0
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
      data: { card, status, effect, zh, number: agent, onOpen },
      ariaLabel: [card.title, statusText[status][zh ? 1 : 0], effect && impactText[effect][zh ? 1 : 0]]
        .filter(Boolean)
        .join(', '),
    }
  })
  const edges: Edge[] = cards.flatMap(({ id, depends }) =>
    depends.map((source) => {
      const role = linkRole(impact, source, id)
      const focused = selected === source || selected === id
      return {
        id: source + ':' + id,
        source,
        target: id,
        selectable: false,
        focusable: false,
        type: compact ? 'smoothstep' : 'default',
        pathOptions: {
          borderRadius: 12,
          offset: 12 + (8 * (vertical[id].y - vertical[source].y)) / phone.dy,
        },
        className: role ? 'rex-edge-' + role : focused ? 'rex-edge-focus' : undefined,
      }
    }),
  )

  function fit(reset: boolean) {
    if (reset) onPositions({})
    const bounds = reset ? auto : placed
    const overview = frame(bounds, size, compact)
    if (restore.current) restore.current = overview
    const area = restore.current ? { ...size, width: size.width - 435 } : size
    void flow?.setViewport(frame(bounds, area, compact), { duration: duration() })
  }

  function keyDown(event: React.KeyboardEvent) {
    if (event.key === 'Escape') {
      onSelect()
      return
    }
    const target = event.target as HTMLElement
    if (!target.matches('.react-flow__node') || !target.dataset.id) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      event.stopPropagation()
      if (event.key === 'Enter') onOpen(target.dataset.id)
      else onSelect(target.dataset.id)
    }
  }

  return (
    <div className="rex-canvas" data-compact={compact} ref={host} onKeyDownCapture={keyDown}>
      <style>{styles}</style>
      {size.width > 0 && size.height > 0 && (
        <ReactFlow<CardNode, Edge>
          aria-label={zh ? '项目画布' : 'Project canvas'}
          ariaLabelConfig={{
            'node.a11yDescription.default': zh
              ? '按空格选择，方向键移动，回车打开，Esc 取消选择。'
              : 'Press Space to select, arrows to move, Enter to open, Escape to deselect.',
          }}
          nodes={nodes}
          nodeTypes={nodeTypes}
          edges={edges}
          onNodesChange={onNodesChange}
          onNodeClick={(_, node) => onSelect(node.id)}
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
          onMoveEnd={(_, view) => setZoom(view.zoom)}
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
    </div>
  )
}
