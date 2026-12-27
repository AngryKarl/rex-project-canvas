// The rest of the file/message lives only in the open picker. The digest refers
// to its original bytes, while positions count physical lines (also for CSV).
export type Clip = {
  kind: 'file' | 'message'
  name: string
  sha256: string
  start: number
  end: number
  text: string
}
type Source = Pick<Clip, 'kind' | 'name' | 'sha256'> & { lines: string[] }

export const maxSourceBytes = 1024 * 1024
const unsupported = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/
export function validName(kind: Clip['kind'], name: unknown): name is string {
  return (
    typeof name === 'string' &&
    !!name.trim() &&
    name.length <= 255 &&
    !/[\\/\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(name) &&
    (kind === 'message' || (kind === 'file' && /\.(txt|md|csv|tsv)$/i.test(name)))
  )
}

export function linesOf(text: string) {
  if (unsupported.test(text)) throw Error('Invalid text')
  return text.split(/\r\n|\r|\n/)
}
export async function readSource(input: File | string, label = ''): Promise<Source> {
  const kind = typeof input === 'string' ? 'message' : 'file'
  const name = typeof input === 'string' ? label.trim() : input.name
  if (!validName(kind, name) || (typeof input === 'string' ? input.length : input.size) > maxSourceBytes)
    throw Error('Invalid source')
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : await input.arrayBuffer()
  if (bytes.byteLength > maxSourceBytes) throw Error('Source too large')
  const text = typeof input === 'string' ? input : new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  const lines = linesOf(text)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  const sha256 = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
  return { kind, name, sha256, lines }
}

export function lineRange(lines: string[], start: number, end: number) {
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end > lines.length) return
  while (start <= end && !lines[start - 1].trim()) start++
  while (end >= start && !lines[end - 1].trim()) end--
  if (start > end) return
  return { start, end, text: lines.slice(start - 1, end).join('\n') }
}
export function extractClip({ lines, ...source }: Source, start: number, end: number): Clip {
  const range = lineRange(lines, start, end)
  if (!range || range.text.length > 12000) throw Error('Invalid range')
  return { ...source, ...range }
}

export function sameClip(a: Clip, b: Clip) {
  return a.kind === b.kind && a.sha256 === b.sha256 && a.start === b.start && a.end === b.end
}
export function retainedClips(text: string, clips: Clip[] = []) {
  // Whole lines only. Changing "18 seats" to "118 seats" removes the citation.
  const body = '\n' + text.trim().replace(/\r\n?/g, '\n') + '\n'
  // Approval trims the document, but the source snapshot keeps indentation
  // and empty TSV fields even when more excerpts are appended later.
  return clips.filter(({ text }) =>
    [text, text.trimStart(), text.trimEnd(), text.trim()].some((q) => body.includes('\n' + q + '\n')),
  )
}
export function checkClips(text: string, clips: Clip[]): Clip[] {
  if (!Array.isArray(clips) || !clips.length || clips.length > 100) throw Error('Invalid sources')
  const result: Clip[] = []
  for (const clip of clips) {
    if (
      !clip ||
      !validName(clip.kind, clip.name) ||
      typeof clip.sha256 !== 'string' ||
      !/^[0-9a-f]{64}$/.test(clip.sha256) ||
      !Number.isSafeInteger(clip.start) ||
      !Number.isSafeInteger(clip.end) ||
      clip.start < 1 ||
      clip.end > maxSourceBytes ||
      typeof clip.text !== 'string' ||
      !clip.text.trim() ||
      clip.text.length > 12000 ||
      clip.text.includes('\r') ||
      linesOf(clip.text).length !== clip.end - clip.start + 1 ||
      result.some((x) => sameClip(x, clip)) ||
      !retainedClips(text, [clip]).length
    )
      throw Error('Invalid clip')
    const { kind, name, sha256, start, end, text: excerpt } = clip
    result.push({ kind, name, sha256, start, end, text: excerpt })
  }
  return result
}
