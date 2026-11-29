'use client'

import { useRef, useState, type DragEvent, type MouseEvent } from 'react'
import Link from 'next/link'
import {
  ChevronRight,
  FileText,
  Loader2,
  Minus,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import Tooltip from '@/shared/ui/Tooltip'
import type { NoteSummary } from '@/lib/notes-api'
import {
  dropEdge,
  orderedChildren,
  resolveDrop,
  type DropEdge,
  type PageDrop,
} from '../model/page-tree'

export default function NotePageTree({
  pages,
  currentId,
  busy,
  embedded = false,
  importing = false,
  onNavigate,
  onCreate,
  onMove,
  onDelete,
  onImport,
}: {
  pages: NoteSummary[]
  currentId: string
  busy: boolean
  embedded?: boolean
  importing?: boolean
  onNavigate: (event: MouseEvent<HTMLAnchorElement>, id: string) => void
  onClose?: () => void
  onCreate: (parentId: string | null) => void
  onMove: (id: string, target: PageDrop) => void
  onDelete: (page: NoteSummary) => void
  onImport: (file: File) => void
}) {
  const { t } = useTranslation()
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [drop, setDrop] = useState<{ id: string; edge: DropEdge } | null>(null)
  const [query, setQuery] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)

  const expand = (id: string) =>
    setCollapsed(previous => {
      if (!previous.has(id)) return previous
      const next = new Set(previous)
      next.delete(id)
      return next
    })

  const startDrag = (page: NoteSummary) => (event: DragEvent<HTMLDivElement>) => {
    setDraggingId(page.id)
    setDrop(null)
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', page.id)
    const rect = event.currentTarget.getBoundingClientRect()
    event.dataTransfer.setDragImage(event.currentTarget, 16, rect.height / 2)
  }

  const dragOver = (page: NoteSummary) => (event: DragEvent<HTMLDivElement>) => {
    if (!draggingId) return
    const rect = event.currentTarget.getBoundingClientRect()
    const edge = dropEdge(event.clientY, rect.top, rect.height)
    if (!resolveDrop(pages, draggingId, page.id, edge)) {
      setDrop(null)
      return
    }
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    setDrop(current =>
      current?.id === page.id && current.edge === edge ? current : { id: page.id, edge }
    )
  }

  const dropOn = (page: NoteSummary) => (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    const movedId = draggingId
    const edge = drop?.id === page.id ? drop.edge : null
    setDraggingId(null)
    setDrop(null)
    if (!movedId || !edge) return
    const target = resolveDrop(pages, movedId, page.id, edge)
    if (!target) return
    // A nested page is only useful if the new parent shows it.
    if (edge === 'inside') expand(page.id)
    onMove(movedId, target)
  }

  const endDrag = () => {
    setDraggingId(null)
    setDrop(null)
  }

  const needle = query.trim().toLocaleLowerCase()
  // Searching flattens the tree: a match may sit under a collapsed parent.
  const matches = needle
    ? pages.filter(page =>
        `${page.title} ${page.preview}`.toLocaleLowerCase().includes(needle)
      )
    : []

  const row = (page: NoteSummary, depth: number) => {
    const title = page.title || t('Untitled')
    const hasChildren = pages.some(p => p.parent_id === page.id)
    const expanded = !collapsed.has(page.id)
    const target = drop?.id === page.id ? drop.edge : null
    return (
      <div
        className={[
          'dt-note-tree-row',
          page.id === currentId ? 'is-current' : '',
          draggingId === page.id ? 'is-dragging' : '',
          target ? `is-drop-${target}` : '',
        ]
          .filter(Boolean)
          .join(' ')}
        style={{ paddingLeft: depth * 14 }}
        draggable
        data-note-page-id={page.id}
        onDragStart={startDrag(page)}
        onDragEnd={endDrag}
        onDragOver={dragOver(page)}
        onDragLeave={() => setDrop(current => (current?.id === page.id ? null : current))}
        onDrop={dropOn(page)}
      >
        {hasChildren ? (
          <button
            className="dt-note-tree-toggle"
            aria-label={t(expanded ? 'Collapse {{page}}' : 'Expand {{page}}', { page: title })}
            aria-expanded={expanded}
            onClick={() =>
              setCollapsed(previous => {
                const next = new Set(previous)
                if (expanded) next.add(page.id)
                else next.delete(page.id)
                return next
              })
            }
          >
            <ChevronRight size={13} className={expanded ? 'rotate-90' : ''} />
          </button>
        ) : (
          <span className="dt-note-tree-toggle" />
        )}
        <Link
          href={`/co-writer/${page.id}`}
          draggable={false}
          onClick={event => onNavigate(event, page.id)}
          aria-current={page.id === currentId ? 'page' : undefined}
        >
          <span className="dt-note-tree-icon" aria-hidden>
            {page.icon || <FileText size={15} strokeWidth={1.6} />}
          </span>
          <span className="truncate">{title}</span>
        </Link>
        <Tooltip label={t('Add a page inside')}>
          <button
            className="dt-note-tree-add"
            aria-label={t('Add a page inside {{page}}', { page: title })}
            disabled={busy}
            onClick={() => onCreate(page.id)}
          >
            <Plus size={14} />
          </button>
        </Tooltip>
        <Tooltip label={t('Move to trash')}>
          <button
            className="dt-note-tree-remove"
            aria-label={t('Move {{page}} to trash', { page: title })}
            disabled={busy}
            onClick={() => onDelete(page)}
          >
            <Minus size={14} />
          </button>
        </Tooltip>
      </div>
    )
  }

  const rows = (parent: string | null, depth: number, ancestors = new Set<string>()): React.ReactNode => {
    const children = orderedChildren(pages, parent).filter(page => !ancestors.has(page.id))
    if (!children.length) return null
    return (
      <ul className={parent ? 'dt-note-tree-children' : 'dt-note-tree-roots'}>
        {children.map(page => (
          <li key={page.id}>
            {row(page, depth)}
            {!collapsed.has(page.id) &&
              rows(page.id, depth + 1, new Set([...ancestors, page.id]))}
          </li>
        ))}
      </ul>
    )
  }

  return (
    <nav id="note-page-tree" className="dt-note-page-tree" aria-label={t('Page tree')}>
      <div className="dt-note-tree-heading">
        {embedded ? (
          <span>{t('Learning notebook')}</span>
        ) : (
          <Link href="/co-writer">{t('Learning notebook')}</Link>
        )}
        <Tooltip label={t('New page')}>
          <button
            className="dt-note-icon-button"
            aria-label={t('New page')}
            disabled={busy}
            onClick={() => onCreate(null)}
          >
            <Plus size={15} />
          </button>
        </Tooltip>
      </div>
      <label className="dt-note-tree-search">
        <Search size={13} strokeWidth={1.8} aria-hidden />
        <input
          type="search"
          value={query}
          onChange={event => setQuery(event.target.value)}
          placeholder={t('Search pages…')}
          aria-label={t('Search pages')}
        />
      </label>
      <div className="dt-note-tree-scroll">
        {needle ? (
          matches.length ? (
            <ul className="dt-note-tree-roots dt-note-tree-results">
              {matches.map(page => (
                <li key={page.id}>{row(page, 0)}</li>
              ))}
            </ul>
          ) : (
            <p className="dt-note-tree-empty">{t('No pages match “{{query}}”.', { query: query.trim() })}</p>
          )
        ) : (
          rows(null, 0)
        )}
      </div>
      <div className="dt-note-tree-footer">
        <input
          ref={fileInput}
          type="file"
          accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          className="hidden"
          onChange={event => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) onImport(file)
          }}
        />
        <button
          className="dt-note-tree-action"
          disabled={busy || importing}
          onClick={() => fileInput.current?.click()}
        >
          {importing ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
          {t('Import Word')}
        </button>
        <Link className="dt-note-tree-action" href="/co-writer/trash">
          <Trash2 size={14} />
          {t('Trash')}
        </Link>
      </div>
    </nav>
  )
}
