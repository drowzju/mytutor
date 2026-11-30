'use client'
/**
 * A free conversation about the page, as a card beside it.
 *
 * Dito works *on* the page: it is held at a line and proposes changes there.
 * This card is the other half — a plain chat that reads the page. The page
 * travels with every message as a reference (the same attachment the
 * composer's notebook picker sends), so the answer is about what the learner
 * is reading, and nothing on the page changes unless they ask Dito for it.
 *
 * The conversation is an ordinary session in the shared chat runtime, and the
 * transcript is the main chat's own component — this is the main chat, held
 * in a card.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import './note-companion.css'
import { ArrowUp, FileText, MessagesSquare, Square, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ChatMessageList } from '@/features/chat/messages'
import ModelSelector from '@/components/chat/home/ModelSelector'
import { useChatStateAdapter } from '@/features/chat/ChatStateAdapter'
import { useResearchOutlineContinuation } from '@/hooks/useResearchOutlineContinuation'
import { useChatAutoScroll } from '@/hooks/useChatAutoScroll'
import { useMeasuredHeight } from '@/hooks/useMeasuredHeight'
import { hasPendingAskUser } from '@/lib/ask-user-state'
import { copyText } from '@/lib/clipboard'
import { listLLMOptions, type LLMOption } from '@/lib/llm-options'
import { noteAttachment } from '@/lib/note-attachments'
import type { LLMSelection } from '@/features/chat/model/protocol'
import { browserStorage } from '@/shared/storage'
import Tooltip from '@/shared/ui/Tooltip'

const COMPOSER_FADE = 'linear-gradient(to bottom, #000 calc(100% - 28px), transparent)'

/** Where the page's chat is remembered between openings. */
const chatKey = (owner: string | null, pageId: string) =>
  owner ? `deeptutor.notes.chat:${owner}:${pageId}` : null

const STARTERS = [
  {
    label: 'Explain this page',
    prompt: 'Explain this page to me.',
    Icon: FileText,
  },
  {
    label: 'Quiz me on this page',
    prompt: 'Ask me three questions about this page and check my answers.',
    Icon: MessagesSquare,
  },
  {
    label: 'What should I learn next?',
    prompt: 'What should I learn next from this page?',
    Icon: ArrowUp,
  },
]

export default function NoteChatCard({
  pageId,
  pageTitle,
  owner,
  readPage,
  onClose,
}: {
  pageId: string
  pageTitle: string
  /** Who owns the page; the chat is remembered per owner and page. */
  owner: string | null
  /** The page's current text, for the reference each message carries. */
  readPage: () => Promise<string>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const {
    state,
    newSession,
    loadSession,
    sendMessage,
    regenerateLastMessage,
    cancelStreamingTurn,
    setLLMSelection,
    deleteTurn,
    editMessage,
    switchBranch,
    submitUserReply,
  } = useChatStateAdapter()
  const confirmResearchOutline = useResearchOutlineContinuation()
  // The runtime's key for this conversation: a draft until the first turn
  // makes it a session.
  const [key, setKey] = useState<string | null>(null)
  const storageKey = chatKey(owner, pageId)

  // The conversation is remembered, so closing the card and opening it again
  // finds the same session rather than a blank one.
  useEffect(() => {
    let cancelled = false
    const stored = storageKey ? browserStorage.readRaw('local', storageKey) : ''
    if (!stored) {
      const draft = newSession({ capability: null, workspaceMode: null })
      void Promise.resolve().then(() => {
        if (!cancelled) setKey(draft)
      })
      return () => {
        cancelled = true
      }
    }
    void loadSession(stored).then(
      () => {
        if (!cancelled) setKey(stored)
      },
      () => {
        const draft = newSession({ capability: null, workspaceMode: null })
        if (!cancelled) setKey(draft)
      },
    )
    return () => {
      cancelled = true
    }
  }, [loadSession, newSession, storageKey])

  const bound = !!key && (state.sessionKey === key || state.boundFromKey === key)

  // The runtime names the session on the first turn; remember it afterwards.
  useEffect(() => {
    if (!storageKey || !bound) return
    const id = state.sessionId
    if (!id) return
    if (browserStorage.readRaw('local', storageKey) !== id)
      browserStorage.writeRaw('local', storageKey, id)
  }, [bound, state.sessionId, storageKey])

  const messages = useMemo(() => (bound ? state.messages : []), [bound, state.messages])
  const streaming = bound && state.isStreaming
  const lastMessage = messages[messages.length - 1]
  const awaitingUserReply = hasPendingAskUser(lastMessage?.events)

  const send = useCallback(
    async (content: string) => {
      const text = content.trim()
      if (!text || !key) return
      // A turn paused on a question: what was typed is the answer.
      if (awaitingUserReply) {
        void submitUserReply({ text }).then(sent => {
          if (!sent) sendMessage(text, [])
        })
        return
      }
      // The page is saved first, so the reference is what the learner sees.
      const page = await readPage().catch(() => '')
      const reference = noteAttachment({ title: pageTitle, content: page })
      sendMessage(text, reference ? [reference] : [])
    },
    [awaitingUserReply, key, pageTitle, readPage, sendMessage, submitUserReply],
  )

  const { ref: composerBoxRef, height: composerHeight } = useMeasuredHeight<HTMLDivElement>()
  const { containerRef, endRef, shouldAutoScrollRef, handleScroll } = useChatAutoScroll({
    hasMessages: messages.length > 0,
    isStreaming: streaming,
    composerHeight,
    messageCount: messages.length,
    lastMessageContent: lastMessage?.content,
    lastEventCount: lastMessage?.events?.length,
  })
  useEffect(() => {
    if (!streaming) return
    shouldAutoScrollRef.current = true
    const el = containerRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [containerRef, shouldAutoScrollRef, streaming])

  return (
    <aside className="dt-note-companion" aria-label={t('Chat about this page')}>
      <header className="dt-note-companion-head">
        <MessagesSquare
          size={15}
          strokeWidth={1.8}
          className="shrink-0 text-[var(--primary)]"
          aria-hidden
        />
        <div className="min-w-0 flex-1">
          <h2 className="truncate">{t('Chat about this page')}</h2>
          <p className="truncate">{pageTitle || t('Untitled')}</p>
        </div>
        <Tooltip label={t('Close')} side="bottom">
          <button className="dt-note-icon-button" aria-label={t('Close')} onClick={onClose}>
            <X size={16} strokeWidth={1.7} />
          </button>
        </Tooltip>
      </header>

      {/* What the conversation is about: the page itself, carried with every
          message. */}
      <div className="dt-note-chat-ref">
        <FileText size={13} strokeWidth={1.8} aria-hidden />
        <span className="min-w-0 flex-1 truncate">
          {pageTitle || t('Untitled')}
        </span>
        <span className="shrink-0">{t('Notebook page')}</span>
      </div>

      <div
        ref={containerRef}
        data-chat-scroll-root="true"
        className="dt-note-companion-thread"
        onScroll={() => {
          const el = containerRef.current
          if (!el) return
          if (el.scrollHeight - el.scrollTop - el.clientHeight < 80)
            shouldAutoScrollRef.current = true
          else if (!streaming) handleScroll()
        }}
        style={{ WebkitMaskImage: COMPOSER_FADE, maskImage: COMPOSER_FADE }}
      >
        {messages.length ? (
          <ChatMessageList
            messages={messages}
            isStreaming={streaming}
            sessionId={state.sessionId}
            language={state.language}
            onCopyAssistantMessage={content => copyText(content)}
            onRegenerateMessage={regenerateLastMessage}
            onDeleteTurn={deleteTurn}
            selectedBranches={state.selectedBranches}
            onEditMessage={editMessage}
            onSwitchBranch={switchBranch}
            onSubmitUserReply={submitUserReply}
            onConfirmOutline={confirmResearchOutline}
            showModeBadge={false}
            compactActions
          />
        ) : (
          <div className="dt-note-companion-welcome">
            <div className="dt-note-starters">
              {STARTERS.map(({ label, prompt, Icon }) => (
                <button key={label} disabled={!bound} onClick={() => void send(prompt)}>
                  <Icon size={15} strokeWidth={1.7} />
                  {t(label)}
                </button>
              ))}
            </div>
            <p className="dt-note-make-title">{t('This page travels with every message')}</p>
          </div>
        )}
        <div ref={endRef} className="h-px" />      </div>

      <div ref={composerBoxRef} className="dt-note-companion-composer">
        <ChatComposerBox
          disabled={!bound}
          streaming={streaming}
          awaitingUserReply={awaitingUserReply}
          onSubmit={content => void send(content)}
          onStop={cancelStreamingTurn}
          llmSelection={state.llmSelection}
          onLLMSelectionChange={setLLMSelection}
        />
      </div>
    </aside>
  )
}

/** A plain chat box: the main chat's composer, without its modes. */
function ChatComposerBox({
  disabled,
  streaming,
  awaitingUserReply,
  onSubmit,
  onStop,
  llmSelection,
  onLLMSelectionChange,
}: {
  disabled: boolean
  streaming: boolean
  awaitingUserReply: boolean
  onSubmit: (content: string) => void
  onStop: () => void
  llmSelection: LLMSelection | null
  onLLMSelectionChange: (value: LLMSelection | null) => void
}) {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const input = useRef<HTMLTextAreaElement>(null)
  const [options, setOptions] = useState<LLMOption[]>([])
  const [activeDefault, setActiveDefault] = useState<LLMSelection | null>(null)
  const [optionsState, setOptionsState] = useState<'loading' | 'error' | 'ready'>('loading')
  const fetchOptions = useCallback(
    () =>
      listLLMOptions()
        .then(payload => {
          setOptions(payload.options)
          setActiveDefault(payload.active)
          setOptionsState('ready')
        })
        .catch(() => setOptionsState('error')),
    [],
  )
  useEffect(() => {
    void fetchOptions()
  }, [fetchOptions])
  useEffect(() => {
    if (!disabled) requestAnimationFrame(() => input.current?.focus({ preventScroll: true }))
  }, [disabled])
  // Grow with the text up to a third of the panel.
  useEffect(() => {
    const el = input.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`
  }, [text])
  const canSend = !disabled && text.trim().length > 0 && (!streaming || awaitingUserReply)
  const submit = () => {
    if (!canSend) return
    onSubmit(text.trim())
    setText('')
  }
  return (
    <div className="dt-note-composer" data-disabled={disabled || undefined}>
      <textarea
        ref={input}
        rows={1}
        value={text}
        disabled={disabled}
        aria-label={t('Message DeepTutor')}
        placeholder={t('Ask anything about this page…')}
        onChange={e => setText(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            submit()
          }
        }}
      />
      <div className="dt-note-composer-bar">
        <span className="flex-1" />
        <ModelSelector
          options={options}
          activeDefault={activeDefault}
          value={llmSelection}
          loading={optionsState === 'loading'}
          error={optionsState === 'error'}
          onChange={onLLMSelectionChange}
          onRefresh={() => {
            setOptionsState('loading')
            void fetchOptions()
          }}
        />
        {streaming && !awaitingUserReply ? (
          <Tooltip label={t('Stop')}>
            <button
              className="dt-note-composer-send is-stop"
              aria-label={t('Stop')}
              onClick={onStop}
            >
              <Square size={11} fill="currentColor" />
            </button>
          </Tooltip>
        ) : (
          <button
            className="dt-note-composer-send"
            aria-label={t('Send')}
            disabled={!canSend}
            onClick={submit}
          >
            <ArrowUp size={15} strokeWidth={2} />
          </button>
        )}
      </div>
    </div>
  )
}
