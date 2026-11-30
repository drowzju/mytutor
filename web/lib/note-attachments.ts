/**
 * A notebook page the learner picked in the composer, sent with the message.
 *
 * It rides the same attachment channel as a quoted passage (UTF-8 Markdown in
 * ``base64``) under its own ``type``, so the turn reads it back as text
 * instead of running it through document extraction. The page title travels
 * as ``filename`` — that is what the chip and the model's heading show.
 */
import { base64ToUtf8, utf8ToBase64 } from "./quote-attachments";

export const NOTE_ATTACHMENT_TYPE = "note";
const NOTE_MIME_TYPE = "text/markdown";
/** A page is longer than a passage; past this it is clipped, not refused. */
export const MAX_NOTE_LENGTH = 24_000;

interface NoteLike {
  type?: string;
  filename?: string;
  text?: string;
  base64?: string;
  extracted_text?: string;
}

export interface NotePendingAttachment {
  type: typeof NOTE_ATTACHMENT_TYPE;
  filename: string;
  text: string;
  base64: string;
  mimeType: string;
}

export function isNoteAttachment(
  attachment: { type?: string } | null | undefined,
): boolean {
  return attachment?.type === NOTE_ATTACHMENT_TYPE;
}

/** The page's own text, whichever side of the wire the attachment came from. */
export function noteText(attachment: NoteLike): string {
  if (attachment.text) return attachment.text;
  if (attachment.extracted_text) return attachment.extracted_text;
  return attachment.base64 ? base64ToUtf8(attachment.base64) : "";
}

/** The page's title: what the chip is labelled with. */
export function noteTitle(attachment: NoteLike): string {
  return (attachment.filename || "").trim();
}

/** An attachment holding one page; null when the page has no text yet. */
export function noteAttachment(page: {
  title?: string | null;
  content?: string | null;
}): NotePendingAttachment | null {
  const body = (page.content || "").trim().slice(0, MAX_NOTE_LENGTH);
  if (!body) return null;
  return {
    type: NOTE_ATTACHMENT_TYPE,
    filename: (page.title || "").trim(),
    text: body,
    base64: utf8ToBase64(body),
    mimeType: NOTE_MIME_TYPE,
  };
}
