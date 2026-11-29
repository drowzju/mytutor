"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import { ArrowLeft, FileText, Loader2, RotateCcw, Trash2 } from "lucide-react";
import { FeaturePage, PageHeader, pageActionClass } from "@/components/layout/FeaturePage";
import { Dialog } from "@/shared/ui/Dialog";
import { notifyCoWriterChanged } from "@/lib/co-writer-events";
import { deleteNoteForever, listTrash, restoreNote, type NoteSummary } from "@/lib/notes-api";
import { formatRelativeTime } from "@/lib/relative-time";
import "@/features/notes/components/note-library.css";

/**
 * Deleted pages wait here. Restoring puts a page (and its subpages) back where
 * it was; erasing is the only irreversible step, so it asks first.
 */
export default function NoteTrashPage() {
  const { t, i18n } = useTranslation();
  const [pages, setPages] = useState<NoteSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pending, setPending] = useState<NoteSummary | null>(null);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setError("");
    try {
      setPages((await listTrash()).documents);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const byId = useMemo(() => new Map(pages.map((page) => [page.id, page])), [pages]);

  const restore = async (page: NoteSummary) => {
    setBusyId(page.id);
    try {
      await restoreNote(page.id);
      notifyCoWriterChanged();
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  const erase = async (page: NoteSummary) => {
    setPending(null);
    setBusyId(page.id);
    try {
      await deleteNoteForever(page.id);
      notifyCoWriterChanged();
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <FeaturePage>
      <PageHeader
        icon={Trash2}
        title={t("Trash")}
        description={t("Deleted pages wait here. Restore one, or erase it for good.")}
        action={
          <Link href="/co-writer" className={pageActionClass("secondary")}>
            <ArrowLeft size={14} />
            {t("Back to notebook")}
          </Link>
        }
      />

      {error ? (
        <div className="dt-notes-error" role="alert">
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="dt-notes-skeleton" aria-busy="true" aria-label={t("Loading pages…")}>
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} />
          ))}
        </div>
      ) : pages.length === 0 ? (
        <div className="dt-notes-empty">
          <span aria-hidden>🗑️</span>
          <h2>{t("Trash is empty")}</h2>
          <p>{t("Pages you delete from the notebook will show up here.")}</p>
        </div>
      ) : (
        <ul className="dt-trash-list">
          {pages.map((page) => {
            const title = page.title || t("Untitled");
            const parent = page.parent_id ? byId.get(page.parent_id) : undefined;
            return (
              <li key={page.id} className="dt-trash-row">
                <span className="dt-trash-icon" aria-hidden>
                  {page.icon || <FileText size={16} strokeWidth={1.6} />}
                </span>
                <div className="dt-trash-body">
                  <h3>{title}</h3>
                  <p>
                    {parent ? `${parent.title || t("Untitled")} · ` : ""}
                    {page.trashed_at
                      ? formatRelativeTime(page.trashed_at, i18n.language)
                      : formatRelativeTime(page.updated_at, i18n.language)}
                  </p>
                </div>
                <div className="dt-trash-actions">
                  <button
                    type="button"
                    disabled={busyId === page.id}
                    onClick={() => void restore(page)}
                  >
                    {busyId === page.id ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <RotateCcw size={13} />
                    )}
                    {t("Restore")}
                  </button>
                  <button
                    type="button"
                    className="is-danger"
                    disabled={busyId === page.id}
                    onClick={() => setPending(page)}
                  >
                    <Trash2 size={13} />
                    {t("Delete forever")}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog
        open={Boolean(pending)}
        alert
        size="sm"
        title={t("Delete forever")}
        description={t("This page and its subpages will be erased. This cannot be undone.")}
        busy={Boolean(pending && busyId === pending.id)}
        onClose={() => setPending(null)}
        className="dt-trash-dialog"
        footer={
          <>
            <button
              type="button"
              className="dt-trash-cancel"
              disabled={Boolean(pending && busyId === pending.id)}
              onClick={() => setPending(null)}
            >
              {t("Cancel")}
            </button>
            <button
              type="button"
              className="dt-trash-confirm"
              disabled={Boolean(pending && busyId === pending.id)}
              onClick={() => pending && void erase(pending)}
            >
              {t("Delete forever")}
            </button>
          </>
        }
      >
        <p className="dt-trash-dialog-page">{pending?.title || t("Untitled")}</p>
      </Dialog>
    </FeaturePage>
  );
}
