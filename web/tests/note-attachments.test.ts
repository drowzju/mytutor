import test from "node:test";
import assert from "node:assert/strict";
import {
  isNoteAttachment,
  noteAttachment,
  noteText,
  noteTitle,
  MAX_NOTE_LENGTH,
} from "../lib/note-attachments";
import { quoteAttachment, quoteText } from "../lib/quote-attachments";

test("a page attachment carries its title and text on the quote channel", () => {
  const attachment = noteAttachment({
    title: "Fourier transform",
    content: "  ## Definition\n\nA transform.  ",
  });

  assert.ok(attachment);
  assert.equal(attachment.type, "note");
  assert.equal(attachment.filename, "Fourier transform");
  assert.equal(noteTitle(attachment), "Fourier transform");
  assert.equal(noteText(attachment), "## Definition\n\nA transform.");
  // The body rides as Markdown, so the turn reads it back instead of parsing.
  assert.equal(attachment.mimeType, "text/markdown");
  assert.equal(isNoteAttachment(attachment), true);
});

test("a page with no text is not attachable", () => {
  assert.equal(noteAttachment({ title: "Empty", content: "   " }), null);
  assert.equal(noteAttachment({ title: "Empty", content: null }), null);
});

test("a long page is clipped rather than refused", () => {
  const attachment = noteAttachment({
    title: "Long",
    content: "x".repeat(MAX_NOTE_LENGTH + 500),
  });

  assert.ok(attachment);
  assert.equal(attachment.text.length, MAX_NOTE_LENGTH);
});

test("quotes and pages stay apart", () => {
  const quote = quoteAttachment("a passage");

  assert.ok(quote);
  assert.equal(isNoteAttachment(quote), false);
  assert.equal(quoteText(quote), "a passage");
});
