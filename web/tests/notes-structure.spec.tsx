import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import NotePageTree from '@/features/notes/components/NotePageTree'
import {
  dropEdge,
  flattenTree,
  orderedChildren,
  pageDescendants,
  resolveDrop,
} from '@/features/notes/model/page-tree'
import { moveNoteBlock } from '@/features/notes/model/move-block'
import type { NoteBlock, NoteSummary } from '@/lib/notes-api'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, vars?: Record<string, unknown>) =>
      key.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(vars?.[name] ?? '')),
  }),
}))
const block = (id: string, children: NoteBlock[] = []): NoteBlock => ({ id, type: 'paragraph', props: {}, content: [{type: 'text', text: id, styles: {}}], children })
const pages = [
  {id: 'root', title: 'Root', parent_id: null, pinned: false, order: 3, created_at: 3},
  {id: 'child', title: 'Long child page title', parent_id: 'root', pinned: false, order: 2, created_at: 2},
  {id: 'leaf', title: 'Leaf', parent_id: 'child', pinned: false, order: 1, created_at: 1},
] as NoteSummary[]
const treeProps = { busy: false, onNavigate: vi.fn(), onCreate: vi.fn(), onMove: vi.fn(), onDelete: vi.fn(), onImport: vi.fn() }
it('moves nested subtrees without losing IDs or siblings and prevents self-nesting', () => {
  const original = [block('first'), block('parent', [block('child', [block('leaf')]), block('sibling')]), block('last')]
  const moved = moveNoteBlock(original, 'child', 'first', 'before')!
  expect(moved.map(b => b.id)).toEqual(['child', 'first', 'parent', 'last'])
  expect(moved[0].children).toEqual([block('leaf')])
  expect(moved[2].children).toEqual([block('sibling')])
  expect(original[1].children).toHaveLength(2)
  expect(moveNoteBlock(original, 'parent', 'leaf', 'after')).toBeNull()
  expect(moveNoteBlock(original, 'parent', 'parent', 'after')).toBeNull()
  expect(moveNoteBlock(original, 'missing', 'last', 'after')).toBeNull()
  const back = moveNoteBlock(moved, 'child', 'sibling', 'before')
  expect(back).toEqual(original)
})
it('allows folding page branches and identifies the current page', () => {
  const onNavigate = vi.fn((event: React.MouseEvent) => event.preventDefault())
  render(<NotePageTree pages={pages} currentId="child" {...treeProps} onNavigate={onNavigate} />)
  const current = screen.getByRole('link', {name: 'Long child page title'})
  expect(current).toHaveAttribute('aria-current', 'page')
  fireEvent.click(screen.getByRole('button', {name: 'Collapse Root'}))
  expect(screen.queryByRole('link', {name: 'Long child page title'})).toBeNull()
  fireEvent.click(screen.getByRole('button', {name: 'Expand Root'}))
  fireEvent.click(screen.getByRole('link', {name: 'Long child page title'}))
  expect(onNavigate).toHaveBeenCalledWith(expect.anything(), 'child')
  expect(pageDescendants(pages, 'root')).toEqual(new Set(['root', 'child', 'leaf']))
})
it('orders siblings by pin, then manual order, with legacy pages leading', () => {
  const rows = [
    {id: 'second', parent_id: null, pinned: false, order: 2, created_at: 1},
    {id: 'first', parent_id: null, pinned: false, order: 1, created_at: 9},
    {id: 'legacy', parent_id: null, pinned: false, created_at: 5},
    {id: 'pinned', parent_id: null, pinned: true, order: 99, created_at: 9},
  ] as NoteSummary[]
  expect(orderedChildren(rows, null).map(page => page.id)).toEqual(['pinned', 'legacy', 'first', 'second'])
})
it('flattens the tree in reading order, with each page’s depth', () => {
  const rows = [
    {id: 'root', parent_id: null, pinned: false, order: 1, created_at: 1},
    {id: 'child', parent_id: 'root', pinned: false, order: 1, created_at: 2},
    {id: 'leaf', parent_id: 'child', pinned: false, order: 1, created_at: 3},
    {id: 'other', parent_id: null, pinned: false, order: 2, created_at: 4},
    {id: 'orphan', parent_id: 'gone', pinned: false, order: 1, created_at: 5},
  ] as NoteSummary[]
  expect(flattenTree(rows).map(({page, depth}) => `${page.id}:${depth}`)).toEqual([
    'root:0',
    'child:1',
    'leaf:2',
    'other:0',
    'orphan:0',
  ])
})
it('reads the drop band from the pointer and refuses to nest a page in itself', () => {
  expect(dropEdge(110, 100, 100)).toBe('before')
  expect(dropEdge(150, 100, 100)).toBe('inside')
  expect(dropEdge(195, 100, 100)).toBe('after')
  expect(dropEdge(50, 0, 0)).toBe('inside')
  expect(resolveDrop(pages, 'leaf', 'child', 'inside')).toEqual({parentId: 'child', beforeId: null})
  expect(resolveDrop(pages, 'leaf', 'root', 'before')).toEqual({parentId: null, beforeId: 'root'})
  expect(resolveDrop(pages, 'leaf', 'root', 'after')).toEqual({parentId: null, beforeId: null})
  expect(resolveDrop(pages, 'root', 'child', 'inside')).toBeNull()
  expect(resolveDrop(pages, 'root', 'root', 'after')).toBeNull()
})
it('drags a row onto another row and reports the drop', () => {
  const onMove = vi.fn()
  render(<NotePageTree pages={pages} currentId="child" {...treeProps} onMove={onMove} />)
  const leafRow = document.querySelector('[data-note-page-id="leaf"]')!
  const rootRow = document.querySelector('[data-note-page-id="root"]')!
  const dataTransfer = { effectAllowed: '', setData: vi.fn(), setDragImage: vi.fn() }
  fireEvent.dragStart(leafRow, { dataTransfer })
  fireEvent.dragOver(rootRow, { dataTransfer })
  fireEvent.drop(rootRow, { dataTransfer })
  expect(onMove).toHaveBeenCalledWith('leaf', { parentId: 'root', beforeId: null })
})
it('moves a page to the trash in one click, without a confirmation step', () => {
  const onDelete = vi.fn()
  render(<NotePageTree pages={pages} currentId="child" {...treeProps} onDelete={onDelete} />)
  fireEvent.click(screen.getByRole('button', {name: 'Move Long child page title to trash'}))
  expect(screen.queryByRole('alertdialog')).toBeNull()
  expect(onDelete).toHaveBeenCalledWith(expect.objectContaining({id: 'child'}))
})
it('flattens the tree into search results and keeps the trash entry at hand', () => {
  render(<NotePageTree pages={pages} currentId="child" {...treeProps} />)
  fireEvent.change(screen.getByRole('searchbox', {name: 'Search pages'}), {target: {value: 'leaf'}})
  expect(screen.getByRole('link', {name: 'Leaf'})).toBeTruthy()
  expect(screen.queryByRole('link', {name: 'Root'})).toBeNull()
  fireEvent.change(screen.getByRole('searchbox', {name: 'Search pages'}), {target: {value: 'nothing'}})
  expect(screen.getByText('No pages match “nothing”.')).toBeTruthy()
  expect(screen.getByRole('link', {name: 'Trash'})).toHaveAttribute('href', '/co-writer/trash')
  expect(screen.getByRole('button', {name: 'Import Word'})).toBeTruthy()
})
