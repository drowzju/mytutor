import base64

from deeptutor.services.session.quote_attachments import (
    is_inline,
    is_note,
    is_quote,
    note_block,
    read_notes,
    read_quotes,
    with_inline,
)


def _record(kind: str, text: str, filename: str = "") -> dict:
    return {
        "type": kind,
        "filename": filename,
        "base64": base64.b64encode(text.encode("utf-8")).decode("ascii"),
    }


def test_a_notebook_page_keeps_its_title_and_stays_out_of_extraction():
    records = [_record("note", "## Body\n\nText.", filename="Fourier")]

    assert is_note(records[0]) and is_inline(records[0]) and not is_quote(records[0])
    assert read_notes(records) == [{"title": "Fourier", "text": "## Body\n\nText."}]
    # The decoded text is kept on the record for the transcript.
    assert records[0]["extracted_text"] == "## Body\n\nText."


def test_quotes_and_pages_do_not_read_each_other():
    records = [
        _record("quote", "a passage"),
        _record("note", "a page", filename="Page"),
        _record("file", "a document"),
    ]

    assert read_quotes(records) == ["a passage"]
    assert read_notes(records) == [{"title": "Page", "text": "a page"}]
    assert [r["type"] for r in records if is_inline(r)] == ["quote", "note"]


def test_pages_lead_the_message_and_carry_their_own_heading():
    message = with_inline(
        "What does this mean?",
        notes=[{"title": "Fourier", "text": "A transform."}],
        quotes=["a passage"],
    )

    assert message.startswith("[Notebook Pages — the learner's own notes")
    assert "### Fourier\n\nA transform." in message
    assert "[Quoted Passages — selected by the learner" in message
    assert message.endswith("What does this mean?")


def test_a_message_without_references_is_left_alone():
    assert with_inline("Just a question.") == "Just a question."
    assert note_block([]) == ""
