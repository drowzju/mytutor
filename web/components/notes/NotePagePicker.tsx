"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, FileText, Loader2, Search } from "lucide-react";
import { useTranslation } from "react-i18next";
import PickerShell from "@/components/common/PickerShell";
import PickerHeader from "@/components/common/PickerHeader";
import { flattenTree } from "@/features/notes/model/page-tree";
import { getNote, listNotes, type NotePage, type NoteSummary } from "@/lib/notes-api";

/**
 * Pick notebook pages to send with the next message.
 *
 * The composer has no way to point at a page by hand — the chat only knows
 * pages through the `search_notes` tool, which the model calls on its own
 * guess. This makes the guess unnecessary: the learner picks pages, and each
 * rides the message as text (see `lib/note-attachments`), so the answer is
 * grounded in exactly what they chose.
 */
export default function NotePagePicker({
  open,
  onClose,
  onApply,
}: {
  open: boolean;
  onClose: () => void;
  /** The chosen pages, with their text, ready to become attachments. */
  onApply: (pages: NotePage[]) => void;
}) {
  const { t } = useTranslation();
  const [pages, setPages] = useState<NoteSummary[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setSelected(new Set());
    setQuery("");
    setError("");
    setLoading(true);
    let mounted = true;
    void listNotes()
      .then((result) => {
        if (mounted) setPages(result.documents ?? []);
      })
      .catch(() => {
        if (mounted) setPages([]);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [open]);

  const rows = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    const all = flattenTree(pages);
    if (!keyword) return all;
    return all.filter(({ page }) => (page.title || "").toLowerCase().includes(keyword));
  }, [pages, query]);

  const toggle = (id: string) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const apply = async () => {
    if (!selected.size || applying) return;
    setApplying(true);
    setError("");
    try {
      const loaded = await Promise.all(
        [...selected].map((id) => getNote(id).catch(() => null)),
      );
      const found = loaded.filter((page): page is NotePage => page !== null);
      if (!found.length) {
        setError(t("That page could not be loaded."));
        return;
      }
      onApply(found);
      onClose();
    } finally {
      setApplying(false);
    }
  };

  return (
    <PickerShell
      open={open}
      onClose={onClose}
      labelledBy="note-page-picker-title"
      className="p-4 backdrop-blur-md"
      backdropClass="bg-[var(--background)]/65"
    >
      <div className="surface-card w-full max-w-3xl overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] text-[var(--card-foreground)] shadow-[0_22px_70px_rgba(0,0,0,0.18)]">
        <PickerHeader
          icon={FileText}
          titleId="note-page-picker-title"
          title={t("Select notebook pages")}
          subtitle={t("Attach pages from your notebook to the next message.")}
          onClose={onClose}
        />

        <div className="bg-[var(--background)]/40 p-5">
          <label className="mb-3 flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2">
            <Search size={15} className="shrink-0 text-[var(--muted-foreground)]" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("Search notebook pages…")}
              aria-label={t("Search notebook pages…")}
              className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-[var(--muted-foreground)]"
            />
          </label>

          <div className="max-h-[46vh] min-h-[180px] overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--card)]">
            {loading ? (
              <div className="flex items-center justify-center gap-2 px-6 py-14 text-[13px] text-[var(--muted-foreground)]">
                <Loader2 size={15} className="animate-spin" />
                {t("Loading…")}
              </div>
            ) : rows.length ? (
              <ul className="p-1.5">
                {rows.map(({ page, depth }) => {
                  const active = selected.has(page.id);
                  const title = page.title || t("Untitled");
                  return (
                    <li key={page.id}>
                      <button
                        type="button"
                        onClick={() => toggle(page.id)}
                        aria-pressed={active}
                        className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                          active
                            ? "bg-[var(--primary)]/[0.08]"
                            : "hover:bg-[var(--muted)]/45"
                        }`}
                        style={{ paddingLeft: 10 + depth * 16 }}
                      >
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--muted)]/60 text-[13px] text-[var(--muted-foreground)]">
                          {page.icon || <FileText size={13} strokeWidth={1.7} />}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[13px] text-[var(--foreground)]">
                          {title}
                        </span>
                        <span
                          className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border transition-colors ${
                            active
                              ? "border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)]"
                              : "border-[var(--border)]"
                          }`}
                          aria-hidden
                        >
                          {active ? <Check size={11} strokeWidth={3} /> : null}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="px-6 py-14 text-center text-[13px] text-[var(--muted-foreground)]">
                {pages.length ? t("No matching pages.") : t("No notebook pages yet.")}
              </div>
            )}
          </div>

          {error ? <p className="mt-2 text-[12px] text-red-600">{error}</p> : null}

          <div className="mt-4 flex items-center justify-between gap-3">
            <div className="text-[12px] text-[var(--muted-foreground)]">
              {t("Selected: {{n}}", { n: selected.size })}
            </div>
            <button
              type="button"
              onClick={() => void apply()}
              disabled={!selected.size || applying}
              className="btn-primary inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-[13px] font-medium text-[var(--primary-foreground)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {applying ? <Loader2 size={14} className="animate-spin" /> : null}
              {t("Use Selected Pages ({{n}})", { n: selected.size })}
            </button>
          </div>
        </div>
      </div>
    </PickerShell>
  );
}
