import { type Board, type Origin } from './flow.ts'
import type { Clip } from './sourceCapture.ts'

type Citation = { card: string; version?: number }
type Source = { clip: Clip } | { origin: Origin }
type Item = { key: string; source: Source; citedBy: Citation[] }

// Index the original snapshots on demand, never infer provenance from similar text.
// A draft is a reference too, but never an approval or a downstream receipt.
export function sources(p: Board) {
  const items = new Map<string, Item>()
  function add(card: string, version?: number) {
    const row = version ? p.log[card][version - 1] : undefined
    function cite(key: string, source: Source) {
      let item = items.get(key)
      if (!item) {
        item = { key, source, citedBy: [] }
        items.set(key, item)
      }
      if (!item.citedBy.some((c) => c.card === card && c.version === version))
        item.citedBy.push({ card, version })
    }
    for (const clip of (row ? row.clips : p.clips?.[card]) ?? [])
      cite(JSON.stringify([clip.kind, clip.sha256, clip.start, clip.end, clip.text]), { clip })
    for (const origin of (row ? row.origins : p.origins[card]) ?? [])
      cite(JSON.stringify(['chat', origin.session, origin.message, origin.whole, origin.segments]), {
        origin,
      })
  }
  for (const { id } of p.plan.cards) {
    if (Object.hasOwn(p.drafts, id)) add(id)
    for (let v = p.log[id]?.length ?? 0; v; v--) add(id, v)
  }
  return [...items.values()]
}
