"""Text the learner pointed at, attached to a chat message.

Two shapes ride ordinary attachments and are read back here instead of going
through document extraction:

- ``type == "quote"`` — a passage selected in the transcript.
- ``type == "note"`` — a notebook page the learner picked by title; the title
  travels as the record's ``filename``.

Both carry UTF-8 Markdown in ``base64``. The turn puts them in front of the
question rather than filing them as documents.
"""

from __future__ import annotations

import base64
import binascii

QUOTE_ATTACHMENT_TYPE = "quote"
NOTE_ATTACHMENT_TYPE = "note"
INLINE_ATTACHMENT_TYPES = frozenset({QUOTE_ATTACHMENT_TYPE, NOTE_ATTACHMENT_TYPE})
# Same bound as the browser's; a longer selection is clipped, never refused.
QUOTE_MAX_CHARS = 12_000
# A page is longer than a passage; the cap still keeps one attachment small
# enough to sit in the prompt beside the conversation.
NOTE_MAX_CHARS = 24_000


def is_quote(record: dict) -> bool:
    return str(record.get("type") or "") == QUOTE_ATTACHMENT_TYPE


def is_note(record: dict) -> bool:
    return str(record.get("type") or "") == NOTE_ATTACHMENT_TYPE


def is_inline(record: dict) -> bool:
    """True for records the turn reads as text instead of extracting."""
    return str(record.get("type") or "") in INLINE_ATTACHMENT_TYPES


def _read_text(record: dict, limit: int) -> str:
    """Decode one record's text in place, keeping it for the transcript."""
    text = str(record.get("extracted_text") or "")
    if not text:
        try:
            text = base64.b64decode(record.get("base64") or "", validate=False).decode(
                "utf-8", errors="replace"
            )
        except (binascii.Error, ValueError):
            text = ""
    text = text.strip()[:limit]
    record["extracted_text"] = text
    record["extracted_chars"] = len(text)
    return text


def read_quotes(records: list[dict]) -> list[str]:
    """Decode every quote record in place and return their texts in order."""
    quotes: list[str] = []
    for record in records:
        if not is_quote(record):
            continue
        text = _read_text(record, QUOTE_MAX_CHARS)
        if text:
            quotes.append(text)
    return quotes


def read_notes(records: list[dict]) -> list[dict[str, str]]:
    """Decode every notebook-page record in place, with the page title."""
    notes: list[dict[str, str]] = []
    for record in records:
        if not is_note(record):
            continue
        text = _read_text(record, NOTE_MAX_CHARS)
        if text:
            notes.append({"title": str(record.get("filename") or "").strip(), "text": text})
    return notes


def quote_block(quotes: list[str]) -> str:
    """The passages as the model reads them, ahead of the learner's words."""
    if not quotes:
        return ""
    blocks = ["\n".join(f"> {line}" if line else ">" for line in q.splitlines()) for q in quotes]
    return (
        "[Quoted Passages — selected by the learner; the message below is about them]\n"
        + "\n\n".join(blocks)
    )


def note_block(notes: list[dict[str, str]]) -> str:
    """The pages as the model reads them: each under its own title."""
    if not notes:
        return ""
    blocks = [f"### {note.get('title') or 'Notebook page'}\n\n{note.get('text', '')}" for note in notes]
    return (
        "[Notebook Pages — the learner's own notes, attached to this message]\n"
        + "\n\n".join(blocks)
    )


def with_inline(
    user_message: str,
    *,
    quotes: list[str] | None = None,
    notes: list[dict[str, str]] | None = None,
) -> str:
    """Pages and passages first, then the learner's own words."""
    blocks = [block for block in (note_block(notes or []), quote_block(quotes or [])) if block]
    return "\n\n".join([*blocks, user_message]) if blocks else user_message


__all__ = [
    "INLINE_ATTACHMENT_TYPES",
    "NOTE_ATTACHMENT_TYPE",
    "QUOTE_ATTACHMENT_TYPE",
    "is_inline",
    "is_note",
    "is_quote",
    "note_block",
    "quote_block",
    "read_notes",
    "read_quotes",
    "with_inline",
]
