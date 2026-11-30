import type { NoteSummary } from '@/lib/notes-api'

export function pageDescendants(pages: NoteSummary[], id: string): Set<string> {
  const result = new Set([id])
  const queue = [id]
  for (let i = 0; i < queue.length; i++) {
    for (const page of pages) {
      if (page.parent_id === queue[i] && !result.has(page.id)) {
        result.add(page.id)
        queue.push(page.id)
      }
    }
  }
  return result
}

/** Where a dragged row would land relative to the row under the pointer. */
export type DropEdge = 'before' | 'inside' | 'after'

export interface PageDrop {
  parentId: string | null
  /** The sibling the page is inserted before; null appends at the end. */
  beforeId: string | null
}

export function orderedChildren(pages: NoteSummary[], parentId: string | null): NoteSummary[] {
  return pages.filter(page => page.parent_id === parentId).sort((a, b) => {
    const pinned = Number(b.pinned) - Number(a.pinned)
    if (pinned) return pinned
    // Pages written before manual ordering existed lead their siblings, so the
    // tree does not shuffle them behind the ones a drag has placed.
    const legacy = (page: NoteSummary) => page.order === null || page.order === undefined
    const aLegacy = legacy(a)
    const bLegacy = legacy(b)
    if (aLegacy !== bLegacy) return aLegacy ? -1 : 1
    if (aLegacy) return a.created_at - b.created_at
    return a.order! - b.order! || a.created_at - b.created_at
  })
}

/** Every page once, in tree order, with how deep it sits. */
export function flattenTree(pages: NoteSummary[]): { page: NoteSummary; depth: number }[] {
  const rows: { page: NoteSummary; depth: number }[] = []
  const seen = new Set<string>()
  const walk = (parentId: string | null, depth: number) => {
    for (const page of orderedChildren(pages, parentId)) {
      // A page whose parent is missing still has to appear somewhere.
      if (seen.has(page.id)) continue
      seen.add(page.id)
      rows.push({ page, depth })
      walk(page.id, depth + 1)
    }
  }
  walk(null, 0)
  for (const page of pages) if (!seen.has(page.id)) rows.push({ page, depth: 0 })
  return rows
}

/** The top band reorders above the row, the bottom band below it, the middle nests. */
export function dropEdge(clientY: number, top: number, height: number): DropEdge {  if (height <= 0) return 'inside'
  const ratio = (clientY - top) / height
  if (ratio < 0.3) return 'before'
  if (ratio > 0.7) return 'after'
  return 'inside'
}

/** Translate a drop onto `targetId` into the move the server understands. */
export function resolveDrop(
  pages: NoteSummary[],
  dragId: string,
  targetId: string,
  edge: DropEdge
): PageDrop | null {
  if (dragId === targetId) return null
  const target = pages.find(page => page.id === targetId)
  if (!target) return null
  // A page can never become its own descendant.
  if (pageDescendants(pages, dragId).has(targetId)) return null
  if (edge === 'inside') return { parentId: targetId, beforeId: null }
  const siblings = orderedChildren(pages, target.parent_id).filter(page => page.id !== dragId)
  const at = siblings.findIndex(page => page.id === targetId)
  if (at < 0) return null
  return {
    parentId: target.parent_id,
    beforeId: edge === 'before' ? targetId : (siblings[at + 1]?.id ?? null),
  }
}
