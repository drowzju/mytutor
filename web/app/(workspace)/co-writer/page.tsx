"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { Loader2, PenLine, Plus, Upload } from "lucide-react";
import { FeaturePage, PageHeader, pageActionClass } from "@/components/layout/FeaturePage";
import { importCoWriterDocx } from "@/lib/co-writer-api";
import { notifyCoWriterChanged } from "@/lib/co-writer-events";
import { createNote, listNotes } from "@/lib/notes-api";
import { orderedChildren } from "@/features/notes/model/page-tree";

/**
 * The notebook opens straight into a page: the left page tree is the map, so
 * a grid of cards in front of it only adds a click. An empty notebook keeps
 * the first-run screen instead of redirecting nowhere.
 */
export default function CoWriterHomePage() {
  const router = useRouter();
  const { t } = useTranslation();
  const [empty, setEmpty] = useState(false);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");
  const importInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    void listNotes()
      .then(({ documents }) => {
        if (cancelled) return;
        const first = orderedChildren(documents, null)[0];
        if (first) router.replace(`/co-writer/${first.id}`);
        else setEmpty(true);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
          setEmpty(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  const handleCreate = useCallback(async () => {
    if (creating) return;
    setCreating(true);
    setError("");
    try {
      const page = await createNote("");
      notifyCoWriterChanged();
      router.replace(`/co-writer/${page.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setCreating(false);
    }
  }, [creating, router]);

  const handleImportDocx = useCallback(
    async (file: File | undefined) => {
      if (!file || creating || importing) return;
      setImporting(true);
      setError("");
      try {
        const document = await importCoWriterDocx(file);
        notifyCoWriterChanged();
        router.replace(`/co-writer/${document.id}`);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        setImporting(false);
      }
    },
    [creating, importing, router],
  );

  return (
    <FeaturePage>
      <input
        ref={importInputRef}
        type="file"
        accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          void handleImportDocx(file);
        }}
      />
      <PageHeader icon={PenLine} title={t("Learning notebook")} />
      {error ? (
        <div className="dt-notes-error" role="alert">
          {error}
        </div>
      ) : null}
      {empty ? (
        <div className="dt-notes-empty">
          <span aria-hidden>📓</span>
          <h2>{t("Your notebook is empty")}</h2>
          <p>
            {t(
              "Start a page for a topic, a lecture or a paper. Dito can help you write and turn it into practice.",
            )}
          </p>
          <div>
            <button
              type="button"
              onClick={() => void handleCreate()}
              disabled={creating || importing}
              className={pageActionClass()}
            >
              {creating ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
              {t("New page")}
            </button>
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              disabled={creating || importing}
              className={pageActionClass("secondary")}
            >
              {importing ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
              {t("Import Word")}
            </button>
          </div>
        </div>
      ) : (
        <div className="dt-notes-skeleton" aria-busy="true" aria-label={t("Loading pages…")}>
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} />
          ))}
        </div>
      )}
    </FeaturePage>
  );
}
