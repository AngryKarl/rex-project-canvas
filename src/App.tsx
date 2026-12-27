import React, { useEffect, useState, useRef } from 'react'
import {
  ArrowRight,
  GitFork,
  ListChecks,
  Orbit,
  BookOpen,
  Route,
  ChevronDown,
  Download,
  FileJson,
  Globe2,
  MessageSquare,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Undo2,
  Upload,
  Waypoints,
  X,
} from 'lucide-react'
import { executionMode, type Capability } from './capabilities.ts'
import { agenda } from './agenda.ts'
import Revision from './Revision.tsx'
import { pendingRevision, revisionKey } from './revision.ts'
import { classifySessionStatus, type LiveSessionState, type RawSessionStatus } from './sessionLink.ts'
import Lead from './Lead.tsx'
import ChangeBrief from './ChangeBrief.tsx'
import { changeBrief } from './changeBrief.ts'
import type { RecordView } from './ProjectHistory.tsx'
import { chatSummary, chatTitle, bindLeadChat } from './lead.ts'
import PlanningView from './PlanningView.tsx'
import { readPlanning, type Planning } from './planning.ts'
import { planningPrompt } from './orchestrate.ts'
import Canvas from './Canvas.tsx'
import { afterApproval, nodeAction, type NodeAction } from './canvasAction.ts'
import { handoffs } from './handoffs.ts'
import { HandoffView, Parallel } from './HandoffView.tsx'
import NodePanel from './NodePanel.tsx'
import { planGoal, validatePlan, type Card } from './planner.ts'
import type { AgentMode } from './preset.ts'
import {
  addCard,
  canRemoveLink,
  removeCard,
  removeLink,
  start,
  textFor,
  bindChat,
  chatOutdated,
  assigned,
  activeRecords,
  recordNeedsReview,
  changedInputs,
  current,
  count,
  statuses,
  revise,
  briefFor,
  publish,
  loadBoard,
  loadBoards,
  type Board,
} from './flow.ts'
import css from './theme.css'
import { Records } from './Records.tsx'
import type { Reply } from './replies.ts'
import { impact } from './impact.ts'

export type Bridge = {
  // In-memory, runtime only. Never persist workspace choices in storage or templates.
  workspace?: string
  returnTo?: {
    project?: string
    card?: string
    session?: string
    workspace?: string
    revision?: true
    openLead?: true
    openPlan?: true
  }
  replies: (id: string, latestOnly?: boolean, mode?: AgentMode | boolean) => Promise<Reply[]>
  subscribe: (notify: () => void) => () => void
  workspaces: () => { id: string; title: string }[]
  compose: (
    text: string,
    bind: (id: string) => void,
    workspaceId: string,
    active: () => boolean,
    mode?: AgentMode | boolean,
    title?: string,
  ) => Promise<void>
  resume: (id: string, active: () => boolean, draft?: string) => Promise<'opened' | 'preserved'>
  open: (id: string) => Promise<void>
}
type T = (cn: string, en: string) => string
type Journal = {
  from?: string
  notes?: string[]
  editDirect?: boolean
  capture?: string
  view?: RecordView
  scroll?: number
}
type Trail =
  | { node: string; version?: number }
  | { journal: Journal }
  | { link: string; view: RecordView; trace?: { from?: string } }

const examples = [
  [
    '为独立书店策划周末读书会，比较场地、预算和报名风险，输出活动方案',
    'Plan a community podcast launch. Compare audiences, costs and distribution. Deliver a launch brief.',
  ],
  [
    '比较三家物流商的时效、价格和服务，输出选型建议',
    'Compare three couriers on speed, price and service. Deliver a recommendation.',
  ],
  [
    '研究独立开发者的痛点和付费意愿，交付产品立项备忘录',
    'Research independent developers. Compare unmet needs and willingness to pay. Deliver a product memo.',
  ],
]
const storageKey = 'rex-project-canvas-v2'
const legacyKey = 'rex-project-canvas-v1'
type Shelf = { boards: Board[]; zh: boolean; planning?: Planning }
function read(): Shelf {
  const zh = navigator.language.startsWith('zh')
  try {
    const raw = localStorage.getItem(storageKey) ?? localStorage.getItem(legacyKey)
    if (raw) {
      const { boards, zh, planning } = JSON.parse(raw)
      if (Array.isArray(boards) && boards.length) {
        const loaded = loadBoards(boards)
        return { boards: loaded, zh: !!zh, planning: readPlanning(planning, loaded) }
      }
    }
  } catch {
    /* Never overwrite unreadable records. */
  }
  return { boards: [start(planGoal(examples[0][zh ? 0 : 1]))], zh }
}
function download(name: string, body: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([body], { type: 'application/octet-stream' }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}

export default function App({
  bridge,
  sessionStatuses,
}: {
  bridge?: Bridge
  sessionStatuses?: ReadonlyMap<string, RawSessionStatus>
}) {
  const [shelf, set] = useState(() => {
    const initialShelf = read()
    const targetProject = bridge?.returnTo?.project
    if (targetProject && initialShelf.boards[0]?.key !== targetProject) {
      const matched = initialShelf.boards.find((b) => b.key === targetProject)
      if (matched) {
        return {
          ...initialShelf,
          boards: [matched, ...initialShelf.boards.filter((b) => b.key !== targetProject)],
        }
      }
    }
    return initialShelf
  })
  const { boards, zh } = shelf
  const [p, ...rest] = boards
  const [resume] = useState(() => {
    const target = bridge?.returnTo
    if (!target) return undefined
    if (target.openPlan && shelf.planning) return target
    if (target.project && target.project !== p.key) return undefined
    if (target.openLead) return target
    if (!target.card) return undefined
    if (target.revision) {
      return p.revisions?.[target.card]?.session === target.session ? target : undefined
    }
    return p.sessions[target.card] === target.session ? target : undefined
  })
  useEffect(() => {
    if (bridge) delete bridge.returnTo
  }, [bridge])
  const t: T = (a, b) => (zh ? a : b)
  const [error, fail] = useState('')
  const [memory, warn] = useState(false)
  const [chosen, choose] = useState(resume?.workspace ?? bridge?.workspace ?? '')
  const selectWorkspace = (id: string) => {
    choose(id)
    if (bridge) bridge.workspace = id
  }
  const [, refresh] = useState(0)
  useEffect(() => bridge?.subscribe(() => refresh((k) => k + 1)), [bridge])
  const spaces = bridge?.workspaces() ?? []
  const space = !chosen && spaces.length === 1 ? spaces[0].id : (spaces.find((w) => w.id === chosen)?.id ?? '')
  const [reviewed, ack] = useState(false)
  const pending = useRef(0)
  useEffect(
    () => () => {
      pending.current++
    },
    [],
  )
  const [busy, working] = useState(false)
  const [transfer, setTransfer] = useState<string>()
  const [choosing, setChoosing] = useState(false)
  const [selected, select] = useState<string | undefined>(resume?.card)
  const [panel, show] = useState<string | undefined>(resume?.card)
  const [collectIntent, setCollectIntent] = useState<string>()
  const [journal, openJournal] = useState<Journal>()
  const [trail, setTrail] = useState<Trail[]>([])
  const [linkView, setLinkView] = useState<RecordView>()
  const [lead, openLead] = useState(!!resume?.openLead)
  const [previewCard, highlight] = useState<string>()
  const report = React.useMemo(() => agenda(p), [p])
  const conflicts = report.issues.filter((i) => i.kind === 'conflict').length
  const [trace, setTrace] = useState<{ from?: string }>()
  const [version, reveal] = useState<number>()
  const [revising, setRevising] = useState(!!resume?.revision)
  const [editing, edit] = useState(false)
  const [goal, setGoal] = useState('')
  const [deleting, askDelete] = useState(false)
  const [popover, pop] = useState<
    'menu' | 'new' | 'plan' | 'resume' | 'workspace' | 'replace' | 'changes' | undefined
  >(resume?.openPlan && shelf.planning ? 'resume' : undefined)
  const changeTrigger = useRef<HTMLElement | null>(null)
  const [edge, setEdge] = useState<{ source?: string; target?: string }>({})
  const pickChat = popover === 'workspace' || popover === 'replace'
  const [past, history] = useState<Board[]>([])
  const shell = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!popover || !shell.current) return
    const root = shell.current
    const content = root.querySelectorAll<HTMLElement>('.rc-top,.rc-stage')
    const trigger =
      popover === 'changes'
        ? changeTrigger.current
        : root.querySelector<HTMLElement>(
            pickChat
              ? '[data-ui="lead-chat"]'
              : popover === 'menu'
                ? '[data-ui="more"]'
                : popover === 'resume'
                  ? '[data-ui="plan-resume"]'
                  : '[data-ui="new"]',
          )
    content.forEach((node) => (node.inert = true))
    root
      .querySelector<HTMLElement>(
        popover === 'changes'
          ? '[data-ui="change-close"]'
          : popover === 'new'
            ? '[data-ui="goal"]'
            : popover === 'menu' || pickChat
              ? 'nav button'
              : '.rc-plan-body',
      )
      ?.focus()
    return () => {
      content.forEach((node) => (node.inert = false))
      trigger?.focus({ preventScroll: true })
    }
  }, [popover])
  const upload = useRef<HTMLInputElement>(null)
  const initial = useRef(shelf)
  const latestShelf = useRef(shelf)
  latestShelf.current = shelf
  const deferredWrite = useRef(false)
  const writeTimer = useRef<ReturnType<typeof setTimeout>>()
  const original = useRef<string | null | undefined>(undefined)
  if (original.current === undefined) {
    try {
      original.current = localStorage.getItem(storageKey)
      const existing = original.current ?? localStorage.getItem(legacyKey)
      if (
        existing !== null &&
        !JSON.parse(existing).boards?.some((b: { key?: string }) => b?.key === p.key)
      )
        original.current = undefined
    } catch {
      original.current = undefined
    }
  }
  function writeNow(target: Shelf) {
    if (writeTimer.current) {
      clearTimeout(writeTimer.current)
      writeTimer.current = undefined
    }
    try {
      if (original.current === undefined || localStorage.getItem(storageKey) !== original.current)
        throw Error()
      if (target === initial.current && original.current !== null) return true
      const serialized = JSON.stringify(target)
      localStorage.setItem(storageKey, serialized)
      original.current = serialized
      warn(false)
      return true
    } catch {
      warn(true)
      return false
    }
  }
  useEffect(() => {
    if (deferredWrite.current) {
      deferredWrite.current = false
      if (writeTimer.current) clearTimeout(writeTimer.current)
      writeTimer.current = setTimeout(() => writeNow(latestShelf.current), 250)
      return
    }
    writeNow(shelf)
  }, [shelf])
  useEffect(() => {
    const flush = () => {
      if (writeTimer.current) writeNow(latestShelf.current)
    }
    window.addEventListener('pagehide', flush)
    window.addEventListener('beforeunload', flush)
    return () => {
      flush()
      window.removeEventListener('pagehide', flush)
      window.removeEventListener('beforeunload', flush)
    }
  }, [])
  useEffect(() => {
    if (error) {
      const id = setTimeout(() => fail(''), 4800)
      return () => clearTimeout(id)
    }
  }, [error])
  function flushDraft() {
    if (writeTimer.current) writeNow(latestShelf.current)
  }
  function storageCurrent() {
    flushDraft()
    try {
      if (original.current !== undefined && localStorage.getItem(storageKey) === original.current) return true
    } catch {
      /* unavailable */
    }
    warn(true)
    return false
  }
  function reloadStorage() {
    if (writeTimer.current) {
      clearTimeout(writeTimer.current)
      writeTimer.current = undefined
    }
    const next = read()
    try {
      original.current = localStorage.getItem(storageKey)
    } catch {
      original.current = undefined
    }
    initial.current = next
    close()
    history([])
    set(next)
    warn(false)
  }
  const close = () => {
    flushDraft()
    pending.current++
    ack(false)
    askDelete(false)
    openJournal(undefined)
    openLead(false)
    highlight(undefined)
    setTrace(undefined)
    setTransfer(undefined)
    setLinkView(undefined)
    setTrail([])
    setChoosing(false)
    reveal(undefined)
    pop(undefined)
    setRevising(false)
    setCollectIntent(undefined)
    show(undefined)
    edit(false)
    select(undefined)
  }
  const dismissNode = () => {
    const cardId = panel
    close()
    if (cardId) {
      requestAnimationFrame(() => {
        shell.current
          ?.querySelector<HTMLElement>(`.react-flow__node[data-id="${cardId}"]`)
          ?.focus({ preventScroll: true })
      })
    }
  }
  function journalView(from?: string, notes?: string[], editDirect = false) {
    close()
    if (transfer) setTrail([...trail.slice(-19), { link: transfer, trace, view: 'notes' }])
    openJournal({ from, notes, editDirect })
  }
  function traceView(from?: string) {
    close()
    setTrace({ from })
  }
  function focus(id: string, v?: number) {
    close()
    reveal(v)
    select(id)
    show(id)
  }
  function follow(id: string, v?: number, view?: RecordView) {
    const root = shell.current
    const prev: Trail | undefined = transfer
      ? { link: transfer, view: linkView ?? 'info', trace }
      : journal
        ? { journal: { notes: journal.notes, view, scroll: root?.querySelector('.rc-records')?.scrollTop } }
        : panel
          ? { node: panel, version }
          : undefined
    focus(id, v)
    if (prev) setTrail([...trail.slice(-19), prev])
  }
  function goBack() {
    const prev = trail.at(-1)
    if (!prev) return
    close()
    if ('node' in prev) focus(prev.node, prev.version)
    else if ('journal' in prev) openJournal(prev.journal)
    else {
      setLinkView(prev.view)
      setTransfer(prev.link)
      setTrace(prev.trace)
    }
    setTrail(trail.slice(0, -1))
  }
  function persistShelf(next: Shelf) {
    if (!storageCurrent()) return false
    try {
      const serialized = JSON.stringify(next)
      localStorage.setItem(storageKey, serialized)
      original.current = serialized
      set(next)
      return true
    } catch {
      warn(true)
      return false
    }
  }
  function persistBoard(board: Board, reset = true) {
    const next = { ...shelf, boards: [board, ...rest] }
    if (shelf.planning && !readPlanning(shelf.planning, next.boards)) return false
    loadBoards(next.boards)
    if (!persistShelf(next)) return false
    pending.current++
    if (reset) history([])
    ack(false)
    return true
  }
  async function projectChat(workspace?: string) {
    if (!bridge || busy || !storageCurrent()) return
    const session = workspace ? undefined : p.leadChat?.session
    const target = workspace || space
    if (!session && !target) {
      if (!spaces.length) fail(t('请先选择 DSH 工作区', 'Choose a DSH workspace first'))
      else pop('workspace')
      return
    }
    if (bridge && target) bridge.workspace = target
    pop(undefined)
    const ticket = ++pending.current
    const active = () => ticket === pending.current && storageCurrent()
    working(true)
    try {
      if (session) {
        await bridge.resume(session, active)
      } else {
        const summary = chatSummary(p, zh)
        const first = t(
          '请做我的项目总 Agent。用一句话建议下一步，信息不足就先问我。',
          'Be my project lead. Suggest one next step in a sentence, or ask what you need to know.',
        )
        await bridge.compose(
          first + '\n' + summary,
          (id) => {
            if (!active() || !persistBoard(bindLeadChat(p, id), false)) throw Error('Project changed')
          },
          target,
          active,
          'text',
          t('总 Agent · ', 'Project lead · ') + Array.from(chatTitle(p, zh)).slice(0, 64).join(''),
        )
      }
    } catch {
      if (active()) {
        if (session && spaces.length) pop('replace')
        else fail(t('总 Agent 暂不可用', 'Project chat unavailable'))
      }
    } finally {
      working(false)
    }
  }
  function briefLead(source?: string, target?: string) {
    changeTrigger.current = document.activeElement as HTMLElement | null
    setEdge({ source, target })
    pop('changes')
  }
  function dismissChanges() {
    pending.current++
    pop(undefined)
  }
  async function prepareChange(
    text: string,
    workspace?: string,
  ): Promise<'draft' | 'preserved' | 'unavailable' | 'changed'> {
    if (!bridge || busy || !storageCurrent()) return 'changed'
    const ticket = ++pending.current
    const active = () => ticket === pending.current && storageCurrent()
    working(true)
    try {
      if (workspace) {
        if (!bridge.workspaces().some((w) => w.id === workspace)) return 'unavailable'
        bridge.workspace = workspace
        let bound = false
        await bridge.compose(
          text,
          (id) => {
            if (!active() || !persistBoard(bindLeadChat(p, id), false)) throw Error('Project changed')
            bound = true
            pop(undefined)
          },
          workspace,
          active,
          'text',
          t('总 Agent · ', 'Project lead · ') + Array.from(chatTitle(p, zh)).slice(0, 64).join(''),
        )
        return bound ? 'draft' : 'changed'
      }
      if (!p.leadChat || changeBrief(p, zh, edge.source, edge.target).fresh) return 'changed'
      const result = await bridge.resume(p.leadChat.session, active, text)
      if (!active()) return 'changed'
      if (result === 'preserved') return 'preserved'
      pop(undefined)
      return 'draft'
    } catch {
      return active() ? 'unavailable' : 'changed'
    } finally {
      working(false)
    }
  }
  function saveJob(job?: Planning) {
    if (job && (!readPlanning(job, boards) || shelf.planning)) return false
    if (!persistShelf({ ...shelf, planning: job })) return false
    if (job) pop('resume')
    return true
  }
  function acceptPlan(board: Board) {
    if (
      !persistShelf({
        ...shelf,
        planning: popover === 'resume' ? undefined : shelf.planning,
        boards: [board, ...boards],
      })
    )
      return false
    close()
    history([])
    setGoal('')
    return true
  }
  function switchBoard(next: Board) {
    close()
    history([])
    setGoal('')
    set({ ...shelf, boards: [next, ...boards.filter((b) => b.key !== next.key)] })
  }
  function update(board: Board, remember = false, defer = false) {
    pending.current++
    ack(false)
    if (remember) history([...past.slice(-19), p])
    deferredWrite.current = defer
    set({ ...shelf, boards: [board, ...rest] })
  }
  function change(card: Card, profile?: Capability) {
    try {
      update(revise(p, card, profile), true)
      edit(false)
    } catch {
      fail(
        t(
          '请检查字段和连线，保留从简报到交付的完整路径，避免循环。',
          'Check fields and links. Keep a connected, acyclic path to delivery.',
        ),
      )
    }
  }
  function handleAddCard() {
    try {
      const { board, id } = addCard(p, zh, selected)
      update(board, true)
      focus(id)
      edit(true)
    } catch {
      fail(t('最多支持 12 个协作节点。', 'Up to 12 cards per board.'))
    }
  }
  function handleRemoveCard(id: string) {
    try {
      const next = removeCard(p, id)
      close()
      update(next, true)
    } catch {
      fail(
        t(
          '该节点已有已确认历史或记录引用，不能移除。',
          'This card has approved history or referenced records and cannot be removed.',
        ),
      )
    }
  }
  function handleUnlink(source: string, target: string) {
    try {
      const next = removeLink(p, source, target)
      dismissLink()
      update(next, true)
    } catch {
      fail(t('无法断开这条必要依赖。', 'This required dependency cannot be removed.'))
    }
  }

  const states = statuses(p)
  const cards = p.plan.cards
  const links = handoffs(p, states)
  const activeLink = links.find(({ source, target }) => source + ':' + target === transfer)
  const branches = cards.filter((c) => states[c.id] === 'ready')
  const n = cards.find((c) => c.id === panel)
  function dismissLink() {
    const selector = activeLink ? '[data-handoff="' + transfer + '"]' : '[data-ui="parallel"]'
    setTransfer(undefined)
    setLinkView(undefined)
    setChoosing(false)
    shell.current?.querySelector<HTMLButtonElement>(selector)?.focus({ preventScroll: true })
  }
  function inspect(key: string) {
    if (transfer === key) return dismissLink()
    if (!trace) close()
    setLinkView(undefined)
    setTransfer(key)
  }
  const notes = activeRecords(p)
  const assignedNotes = n ? assigned(p, n.id) : []
  const evidenceBlocked = assignedNotes.some((item) => recordNeedsReview(p, item, states))
  const needsReview = notes.filter((item) => recordNeedsReview(p, item, states))
  const live = impact(
    p.plan,
    Object.fromEntries(cards.map((c) => [c.id, current(p, c.id) ? states[c.id] : 'ready'])),
    undefined,
    changedInputs(p),
  )
  const path = trace?.from ? impact(p.plan, states, trace.from) : trace ? live : undefined
  const done = cards.filter((c) => states[c.id] === 'approved').length
  const complete = done === cards.length
  const candidate = report.items.find(
    (i) =>
      i.state !== 'approved' &&
      !i.waiting.length &&
      (!path || path.roots.includes(i.id) || path.affected.includes(i.id)),
  )
  const next = cards.find((c) => c.id === candidate?.id)
  const alertTarget = next && needsReview.find((x) => assigned(p, next.id).includes(x))
  const ready = !evidenceBlocked && n?.depends.every((id) => states[id] === 'approved')
  const preview = n && ready ? briefFor(p, n.id) : ''
  const cap = n && p.capabilities?.[n.id]
  const back = n && p.sessions[n.id]
  const staleChat = n && back && chatOutdated(p, n.id)
  const hasCurrentChat = !!(back && bridge && !staleChat)
  const cardLiveStates: Record<string, LiveSessionState> = {}
  if (sessionStatuses?.size) {
    for (const c of cards) {
      if (states[c.id] === 'approved') continue
      const activeSid =
        pendingRevision(p, c.id)?.session ??
        (p.sessions[c.id] && !chatOutdated(p, c.id) ? p.sessions[c.id] : undefined)
      if (!activeSid) continue
      const liveState = classifySessionStatus(sessionStatuses.get(activeSid))
      if (liveState) cardLiveStates[c.id] = liveState
    }
  }
  const selectedAction = selected
    ? nodeAction(p, states, selected, !!bridge, zh, cardLiveStates[selected])
    : undefined
  const approvedPreviews = Object.fromEntries(
    cards.flatMap((c) => {
      const row = states[c.id] === 'approved' ? current(p, c.id) : undefined
      return row ? [[c.id, row.text]] : []
    }),
  )

  function runNodeAction(action: NodeAction) {
    if (action.kind === 'evidence' || action.kind === 'downstream-evidence') {
      journalView(undefined, action.notes, action.notes?.length === 1)
    } else if (action.kind === 'upstream' && action.target) {
      const upNotes = assigned(p, action.target).filter((item) => recordNeedsReview(p, item, states))
      if (upNotes.length)
        journalView(
          undefined,
          upNotes.map((item) => item.id),
          upNotes.length === 1,
        )
      else if (states[action.target] === 'blocked') select(action.target)
      else focus(action.target)
    } else if (action.kind === 'revision' && action.target) {
      focus(action.target)
      setRevising(true)
    } else if (action.kind === 'open-chat' && action.session && bridge) {
      const isRev = !!(action.target && pendingRevision(p, action.target)?.session === action.session)
      bridge.returnTo = {
        project: p.key,
        card: action.target,
        session: action.session,
        workspace: space,
        ...(isRev ? { revision: true as const } : {}),
      }
      bridge.open(action.session).catch(() => {
        delete bridge.returnTo
        fail(t('会话不可用', 'Session unavailable'))
      })
    } else if (action.kind === 'collect' && action.target) {
      focus(action.target)
      setCollectIntent(action.target)
    } else if (action.kind === 'parallel') {
      select(undefined)
      setChoosing(true)
    } else if (action.kind === 'export') {
      deliver()
    } else if (action.target) {
      focus(action.target)
    }
  }
  useEffect(() => {
    if (!resume?.card || panel !== resume.card || !hasCurrentChat) return
    const btn = shell.current?.querySelector<HTMLButtonElement>('[data-ui="collect"]')
    btn?.focus({ preventScroll: true })
    btn?.scrollIntoView({ block: 'nearest' })
  }, [])
  async function compose() {
    if (!n || !ready || busy || !storageCurrent()) return
    working(true)
    try {
      if (!bridge) {
        await navigator.clipboard.writeText(preview)
        fail(t('已复制任务和已确认的输入', 'Brief copied'))
        return
      }
      const ticket = ++pending.current
      if (space) bridge.workspace = space
      await bridge.compose(
        preview,
        (sid) => {
          bridge.returnTo = { project: p.key, card: n.id, session: sid, workspace: space }
          set((s) => ({
            ...s,
            boards: s.boards.map((b) => (b.key === p.key ? bindChat(b, n.id, sid) : b)),
          }))
        },
        space,
        () => pending.current === ticket && storageCurrent(),
        executionMode(cap),
      )
    } catch {
      fail(
        t('未能打开草稿，请展开任务预览并手动复制。', 'Could not prepare draft. Copy the preview manually.'),
      )
    } finally {
      working(false)
    }
  }
  const returning = useRef(false)
  React.useLayoutEffect(() => {
    if (!returning.current || revising) return
    returning.current = false
    const node = shell.current?.querySelector<HTMLElement>('.rc-node-scroll')
    node?.querySelector<HTMLButtonElement>('[data-ui="revise"]')?.focus({ preventScroll: true })
    const target = node?.querySelector('[data-ui="checks"]') ?? node?.querySelector('[data-ui="copy"]')
    target?.scrollIntoView({ block: 'nearest' })
  }, [revising])
  const workspace =
    bridge &&
    (!spaces.length ? (
      <small>{t('请先在 DSH 中创建或选择工作区。', 'Create or choose a DSH workspace first.')}</small>
    ) : (
      <label className="rc-space">
        {t('DSH 工作区', 'DSH workspace')}{' '}
        <select value={space} onChange={(e) => selectWorkspace(e.target.value)}>
          {!space && <option value="">{t('选择工作区', 'Choose workspace')}</option>}
          {spaces.map((w) => (
            <option key={w.id} value={w.id}>
              {w.title}
            </option>
          ))}
        </select>
      </label>
    ))
  const deliver = () => storageCurrent() && download('delivery.md', publish(p, 'full'))
  const deliverDeliverable = () => storageCurrent() && download('deliverable.md', publish(p, 'deliverable'))
  return (
    <section
      ref={shell}
      className="rc-shell"
      lang={zh ? 'zh-CN' : 'en'}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
        if (popover === 'changes') return dismissChanges()
        const dismiss =
          shell.current?.querySelector<HTMLButtonElement>('[data-ui="plan-stay"]') ??
          shell.current?.querySelector<HTMLButtonElement>('[data-ui="plan-close"]') ??
          (!popover && shell.current?.querySelector<HTMLButtonElement>('[data-ui="revision-back"]'))
        if (!popover && (activeLink || choosing)) return dismissLink()
        if (dismiss) dismiss.click()
        else if (!popover && panel) dismissNode()
        else close()
      }}
    >
      <style>{css}</style>
      <header className="rc-top">
        <div className="rc-logo">
          <Waypoints size={23} />
          <strong>
            REX <span>Project Canvas</span>
          </strong>
        </div>
        <label className="rc-picker">
          <select
            value={p.key}
            aria-label={t('项目', 'Projects')}
            onChange={(e) => switchBoard(boards.find((b) => b.key === e.target.value)!)}
          >
            {boards.map((b) => (
              <option key={b.key} value={b.key}>
                {b.plan.title}
              </option>
            ))}
          </select>
          <ChevronDown size={14} />
        </label>
        {shelf.planning && (
          <button
            className="rc-records-button rc-resume"
            data-ui="plan-resume"
            title={t('继续编排', 'Resume plan')}
            aria-label={t('继续编排', 'Resume plan')}
            onClick={() => {
              close()
              pop('resume')
            }}
          >
            <Waypoints size={16} />
            <span>{t('继续编排', 'Resume plan')}</span>
          </button>
        )}
        <div className="rc-lead-group" role="group" aria-label={t('总 Agent 协作', 'Project lead')}>
          {bridge && (
            <button
              data-ui="lead-chat"
              className="rc-records-button rc-chat"
              aria-label={t('总 Agent 对话', 'Lead chat')}
              title={t('打开或继续总 Agent 原生对话', 'Open or resume native lead chat')}
              disabled={busy}
              onClick={() => projectChat()}
            >
              <MessageSquare size={16} />
              <span>{t('总 Agent', 'Lead')}</span>
            </button>
          )}
          <button
            data-ui="lead"
            className="rc-records-button"
            aria-pressed={lead}
            aria-label={bridge ? t('总 Agent 协作面板', 'Lead workspace') : t('总 Agent', 'Project lead')}
            title={bridge ? t('总 Agent 协作、待办与评审', 'Lead tasks, changes and review') : t('总 Agent', 'Project lead')}
            onClick={() => {
              close()
              openLead(!lead)
            }}
          >
            <ListChecks size={16} />
            <span>{bridge ? t('协作', 'Hub') : t('总 Agent', 'Project lead')}</span>
            {conflicts > 0 && <i>{conflicts}</i>}
          </button>
        </div>
        <button
          data-ui="records"
          className="rc-records-button"
          aria-label={t('项目记录', 'Project records')}
          aria-pressed={!!journal}
          title={t('项目记录', 'Project records')}
          onClick={() =>
            journal
              ? close()
              : journalView(undefined, needsReview.length ? needsReview.map((item) => item.id) : undefined)
          }
        >
          <BookOpen size={16} />
          <span>{t('项目记录', 'Records')}</span>
          {needsReview.length > 0 && <i>{needsReview.length}</i>}
        </button>
        <button
          data-ui="new"
          className="rc-primary"
          onClick={() => {
            close()
            pop('new')
          }}
        >
          <Plus size={16} />
          {t('新项目', 'New project')}
        </button>
        <button
          aria-label={t('更多', 'More')}
          data-ui="more"
          onClick={() => {
            askDelete(false)
            pop(popover === 'menu' ? undefined : 'menu')
          }}
        >
          <MoreHorizontal size={18} />
        </button>
      </header>
      <input
        hidden
        type="file"
        ref={upload}
        accept=".json"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          try {
            if (f.size > 500000) throw Error()
            switchBoard(start(validatePlan(JSON.parse(await f.text()))))
          } catch {
            fail(t('无法读取模板，请选择有效的画布 JSON。', 'Choose a valid canvas JSON template.'))
          }
        }}
      />
      <div className="rc-stage">
        <Canvas
          key={p.key}
          plan={p.plan}
          links={links}
          activeLink={activeLink}
          choosing={choosing}
          versions={Object.fromEntries(cards.map((c) => [c.id, count(p, c.id)]))}
          previews={approvedPreviews}
          chats={Object.keys(p.sessions)}
          liveStates={cardLiveStates}
          onInspect={inspect}
          zh={zh}
          selected={selected}
          selectedAction={selectedAction}
          onAction={runNodeAction}
          panelOpen={!!n}
          overviewOpen={lead || !!journal}
          positions={p.positions}
          statuses={states}
          impact={activeLink ? undefined : previewCard ? impact(p.plan, states, previewCard) : path}
          onPositions={(positions) => update({ ...p, positions }, true)}
          onSelect={(id) => {
            if (!id && activeLink) return dismissLink()
            if (!id || id !== panel) close()
            select(id)
          }}
          onOpen={(id) => focus(id)}
          onLinks={(id, depends) => change({ ...cards.find((c) => c.id === id)!, depends })}
        />
        <div className="rc-floating">
          <button
            data-ui="undo"
            title={t('撤销布局或配置', 'Undo layout or settings')}
            disabled={!past.length}
            onClick={() => {
              const last = past.at(-1)!
              try {
                update(
                  loadBoard({
                    ...p,
                    plan: last.plan,
                    positions: last.positions,
                    capabilities: last.capabilities,
                  }),
                )
              } catch {
                fail(
                  t(
                    '记录仍在使用这条依赖，请先调整接收节点。',
                    'An entry needs this link. Update its recipients first.',
                  ),
                )
                return
              }
              history(past.slice(0, -1))
              edit(false)
            }}
          >
            <Undo2 size={16} />
          </button>
          <button onClick={() => focus(cards.find((c) => c.kind === 'brief')!.id)} title={report.goal}>
            {t('项目简报', 'Project brief')}
          </button>
          <button
            data-ui="add-card"
            disabled={cards.length >= 12}
            title={t('添加新的协作节点（最多 12 个）', 'Add a new agent card (up to 12)')}
            onClick={handleAddCard}
          >
            <Plus size={15} />
            <span>{t('节点', 'Card')}</span>
          </button>
          {!!live.roots.length && !trace && (
            <button data-ui="impact" className="rc-live" onClick={() => traceView()}>
              <Route size={15} />
              {t('变更影响', 'Changes')}
            </button>
          )}
        </div>
        {lead && (
          <Lead
            key={p.key}
            p={p}
            report={report}
            zh={zh}
            bridge={bridge}
            space={space}
            choose={selectWorkspace}
            focus={focus}
            save={update}
            close={close}
            highlight={highlight}
            storageCurrent={storageCurrent}
            briefLead={() => briefLead()}
            openChat={bridge ? () => projectChat() : undefined}
            journal={(items) => {
              close()
              openJournal({ notes: items })
            }}
          />
        )}
        {journal && (
          <Records
            key={p.key}
            board={p}
            t={t}
            close={close}
            save={(b) => persistBoard(b, false)}
            focus={follow}
            bridge={bridge}
            zh={zh}
            capture={journal.capture}
            initial={journal.view}
            scroll={journal.scroll}
            back={trail.length ? goBack : undefined}
            deliver={complete ? deliver : undefined}
            deliverDeliverable={complete ? deliverDeliverable : undefined}
            from={journal.from}
            featured={journal.notes}
            editDirect={journal.editDirect}
          />
        )}
        {path && !activeLink && (
          <div className="rc-next rc-trace">
            <Route size={16} />
            <b>{trace?.from ? t('影响预览', 'Preview') : t('变更影响', 'Changes')}</b>
            <span>
              {path.affected.length}
              {t(' 个下游', ' downstream')}
            </span>
            {next && !trace?.from && (
              <button
                data-ui="trace-next"
                onClick={() => (alertTarget ? journalView(undefined, [alertTarget.id], true) : focus(next.id))}
              >
                {t('处理', 'Review')}
                <ArrowRight size={15} />
              </button>
            )}
            {!trace?.from && (
              <button
                data-ui="trace-lead"
                title={t('带给总 Agent', 'Brief lead')}
                aria-label={t('带给总 Agent', 'Brief lead')}
                onClick={() => briefLead()}
              >
                <MessageSquare size={15} />
              </button>
            )}
            <button data-ui="exit-impact" onClick={close} aria-label={t('退出影响视图', 'Exit impact view')}>
              <X size={16} />
            </button>
          </div>
        )}
        {activeLink && (
          <HandoffView
            key={transfer}
            link={activeLink}
            board={p}
            states={states}
            view={linkView ?? 'info'}
            setView={setLinkView}
            briefLead={briefLead}
            onUnlink={
              canRemoveLink(p, activeLink.source, activeLink.target)
                ? () => handleUnlink(activeLink.source, activeLink.target)
                : undefined
            }
            journal={(items) => journalView(undefined, items)}
            hasOrigin={(v) => !!p.log[activeLink.source]?.[v - 1]?.origins?.length}
            cards={cards}
            t={t}
            open={follow}
            close={dismissLink}
          />
        )}
        {!n && !journal && !lead && !trace && !activeLink && (
          <div className="rc-next rc-progress">
            {branches.length > 1 && candidate?.state === 'ready' && (
              <>
                <button data-ui="parallel" aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>
                  <GitFork size={15} />
                  {branches.length}
                  {t(' 项可并行', ' in parallel')}
                </button>
                {choosing && <Parallel cards={branches} open={focus} t={t} />}
              </>
            )}
            <button
              data-ui="next"
              onClick={() =>
                complete
                  ? deliver()
                  : alertTarget
                    ? journalView(undefined, [alertTarget.id], true)
                    : next && focus(next.id)
              }
            >
              <span className="rc-dots">
                {cards.map((c) => (
                  <i key={c.id} data-state={states[c.id]} />
                ))}
              </span>
              <span>
                {done} / {cards.length}
              </span>
              <b>
                {complete
                  ? t('导出 Markdown', 'Export Markdown')
                  : alertTarget
                    ? alertTarget.kind === 'decision'
                      ? t('复核决策依据', 'Review evidence')
                      : t('复核记忆依据', 'Review memory')
                    : t('下一步 · ', 'Next · ') + next?.title}
              </b>
              {complete ? <Download size={16} /> : <ArrowRight size={16} />}
            </button>
          </div>
        )}
        {n && revising && ready ? (
          <Revision
            key={revisionKey(p, n.id)}
            p={p}
            id={n.id}
            t={t}
            bridge={bridge}
            space={space}
            workspace={workspace}
            active={storageCurrent}
            save={persistBoard}
            close={close}
            back={() => {
              returning.current = true
              setRevising(false)
            }}
          />
        ) : (
          n && (
            <NodePanel
              p={p}
              n={n}
              states={states}
              zh={zh}
              t={t}
              bridge={bridge}
              space={space}
              workspace={workspace}
              busy={busy}
              editing={editing}
              setEditing={edit}
              version={version}
              reveal={reveal}
              hasTrail={!!trail.length}
              goBack={goBack}
              dismissNode={dismissNode}
              follow={follow}
              reviewed={reviewed}
              ack={ack}
              collectIntent={collectIntent}
              clearCollectIntent={() => setCollectIntent(undefined)}
              onChangeCard={change}
              onRemoveCard={handleRemoveCard}
              onCompose={compose}
              onStartRevision={() => {
                pending.current++
                setRevising(true)
              }}
              onCapture={(id) => {
                close()
                openJournal({ capture: id })
              }}
              onJournalView={journalView}
              onTraceView={traceView}
              onUpdate={update}
              onFlushDraft={flushDraft}
              onPersistBoard={persistBoard}
              onApproved={(nextBoard, id) => {
                close()
                const followUp = afterApproval(nextBoard, id)
                if (followUp) select(followUp)
              }}
              onFail={fail}
            />
          )
        )}
      </div>
      {popover && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={
            popover === 'changes'
              ? t('带给总 Agent', 'Brief lead')
              : pickChat
                ? t('总 Agent', 'Project lead')
                : popover === 'new'
                  ? t('新项目', 'New project')
                  : popover === 'menu'
                    ? t('更多', 'More')
                    : t('总 Agent 编排', 'Plan with project lead')
          }
          onKeyDown={(e) => {
            if (e.key !== 'Tab') return
            const elements = Array.from(
              e.currentTarget.querySelectorAll<HTMLElement>(
                'textarea:enabled,button:enabled,select:enabled,input:enabled,summary,[tabindex="0"]',
              ),
            ).filter((el) => el.checkVisibility())
            const first = elements[0],
              last = elements[elements.length - 1]
            if (e.shiftKey && e.target === first) {
              e.preventDefault()
              last.focus()
            }
            if (!e.shiftKey && e.target === last) {
              e.preventDefault()
              first.focus()
            }
          }}
          className={'rc-overlay ' + (popover === 'menu' || pickChat ? 'rc-clear' : '')}
          onMouseDown={(e) => {
            if (e.target !== e.currentTarget) return
            if (popover === 'changes') return dismissChanges()
            const dismiss = e.currentTarget.querySelector<HTMLButtonElement>('[data-ui="plan-close"]')
            if (dismiss) dismiss.click()
            else pop(undefined)
          }}
        >
          {popover === 'changes' ? (
            <ChangeBrief
              p={p}
              zh={zh}
              {...edge}
              spaces={spaces}
              space={space}
              choose={selectWorkspace}
              busy={busy}
              close={dismissChanges}
              send={bridge ? prepareChange : undefined}
              storageCurrent={storageCurrent}
            />
          ) : pickChat ? (
            <nav data-ui="lead-workspace" className="rc-chat-spaces">
              <small>
                {popover === 'replace'
                  ? t('原对话不可用 · 新建对话', 'Chat unavailable · Start a new chat')
                  : t('选择工作区', 'Choose workspace')}
              </small>
              {spaces.map((w) => (
                <button key={w.id} onClick={() => projectChat(w.id)}>
                  {w.title}
                </button>
              ))}
            </nav>
          ) : popover === 'menu' ? (
            <nav>
              <button
                onClick={() => {
                  pop(undefined)
                  upload.current?.click()
                }}
              >
                <Upload size={16} />
                {t('导入模板', 'Import template')}
              </button>
              <button
                title={t('不含本地 Agent 能力和授权', 'Local capabilities and permissions are excluded')}
                data-ui="template"
                onClick={() => {
                  if (storageCurrent()) download('canvas.json', JSON.stringify(p.plan, null, 2))
                  pop(undefined)
                }}
              >
                <FileJson size={16} />
                {t('导出模板（含目标与任务）', 'Export template with goal and tasks')}
              </button>
              <button
                data-ui="export-deliverable"
                disabled={!complete}
                onClick={() => {
                  deliverDeliverable()
                  pop(undefined)
                }}
              >
                <Download size={16} />
                {t('仅导出交付稿', 'Export deliverable only')}
              </button>
              <button
                disabled={!complete}
                onClick={() => {
                  deliver()
                  pop(undefined)
                }}
              >
                <Download size={16} />
                {t('导出 Markdown', 'Export Markdown')}
              </button>
              <button
                onClick={() => {
                  set({ ...shelf, zh: !zh })
                  pop(undefined)
                }}
              >
                <Globe2 size={16} />
                {zh ? 'English' : '简体中文'}
              </button>
              {deleting ? (
                <div className="rc-remove">
                  <p>
                    {t(
                      '删除本地项目及所有版本？DSH 会话会保留。',
                      'Delete this board and its versions? DSH chats will remain.',
                    )}
                  </p>
                  <button autoFocus onClick={() => askDelete(false)}>
                    {t('取消', 'Cancel')}
                  </button>
                  <button
                    data-ui="delete"
                    onClick={() => {
                      close()
                      history([])
                      set({
                        ...shelf,
                        boards: rest.length ? rest : [start(planGoal(examples[0][zh ? 0 : 1]))],
                      })
                    }}
                  >
                    {t('确认删除', 'Confirm deletion')}
                  </button>
                </div>
              ) : (
                <button data-ui="forget" onClick={() => askDelete(true)}>
                  {t('删除本地项目…', 'Delete local board…')}
                </button>
              )}
            </nav>
          ) : popover === 'plan' || popover === 'resume' ? (
            <PlanningView
              key={popover}
              goal={popover === 'resume' ? shelf.planning!.goal : goal.trim()}
              zh={zh}
              bridge={popover === 'plan' && shelf.planning ? undefined : bridge}
              job={popover === 'resume' ? shelf.planning : undefined}
              current={storageCurrent}
              store={saveJob}
              create={acceptPlan}
              close={close}
              back={() => {
                if (popover === 'resume') {
                  close()
                } else pop('new')
              }}
            />
          ) : (
            <form
              className="rc-new"
              onSubmit={(e) => {
                e.preventDefault()
                try {
                  if (goal.trim()) switchBoard(start(planGoal(goal)))
                } catch {
                  fail(t('请检查目标文字，再试一次。', 'Check the goal text and try again.'))
                }
              }}
            >
              <div className="rc-title">
                <h2>{t('你想完成什么？', 'What do you want to deliver?')}</h2>
                <button type="button" aria-label={t('关闭', 'Close')} onClick={close}>
                  <X size={18} />
                </button>
              </div>
              <textarea
                autoFocus
                rows={4}
                maxLength={2000}
                data-ui="goal"
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder={examples[0][zh ? 0 : 1]}
              />
              <div className="rc-actions">
                {examples.map((pair, i) => (
                  <button type="button" key={i} onClick={() => setGoal(pair[zh ? 0 : 1])}>
                    {(zh ? ['活动策划', '供应商比选', '产品立项'] : ['Event', 'Sourcing', 'Product'])[i]}
                  </button>
                ))}
              </div>
              {shelf.planning && (
                <small>
                  {t(
                    '已有一份待取回的 DSH 编排。先在画布顶部继续处理，或使用本地方案。',
                    'A plan is pending in DSH. Resume it above or use local planning here.',
                  )}
                </small>
              )}
              <div className="rc-title rc-new-footer">
                <button data-ui="generate" disabled={!goal.trim()}>
                  {t('快速生成', 'Quick start')}
                </button>
                <button
                  type="button"
                  data-ui="plan"
                  className="rc-primary"
                  disabled={!goal.trim()}
                  onClick={() => {
                    try {
                      planningPrompt(goal, zh)
                      pop('plan')
                    } catch {
                      fail(t('请检查目标文字。', 'Check the goal text.'))
                    }
                  }}
                >
                  <Orbit size={16} />
                  {t('总 Agent 编排', 'Plan with lead')}
                  <ArrowRight size={15} />
                </button>
              </div>
            </form>
          )}
        </div>
      )}
      {(memory || error) && (
        <div className="rc-toast" role="status">
          <span>
            {error ||
              t(
                '存储不可用或已被其他窗口修改，本页更改尚未保存。',
                'Storage unavailable or changed elsewhere. Edits are unsaved.',
              )}
          </span>
          {memory && !error && (
            <button type="button" data-ui="reload-storage" onClick={reloadStorage}>
              <RefreshCw size={13} />
              {t('重新读取', 'Reload')}
            </button>
          )}
        </div>
      )}
    </section>
  )
}
