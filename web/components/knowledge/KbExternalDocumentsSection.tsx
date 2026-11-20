"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight, FileText, Loader2, RefreshCw, Search } from "lucide-react";
import { apiFetch, apiUrl } from "@/lib/api";

interface ExternalDocument {
  id: string;
  name: string;
  file_name: string;
  folder: string;
  size: number;
  type: string;
  status: string;
  created_at: string;
  updated_at: string;
}

interface Listing {
  total: number;
  page: number;
  page_size: number;
  documents: ExternalDocument[];
}

const PAGE_SIZE = 50;

function formatSize(bytes: number): string {
  if (!bytes || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function formatDate(value: string): string {
  if (!value) return "";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString();
}

/** WeKnora reports parse states in English; show them in the interface language. */
const STATUS_KEYS: Record<string, string> = {
  completed: "Completed",
  failed: "Failed",
  processing: "Processing",
  pending: "Processing",
};

/**
 * Read-only view of a knowledge base that lives in WeKnora.
 *
 * Documents are never copied into DeepTutor, so the ordinary Files tab has
 * nothing to show for these bases. This lists what the remote service reports,
 * one page at a time, and offers nothing that would mutate it.
 */
export default function KbExternalDocumentsSection({ kbName }: { kbName: string }) {
  const { t } = useTranslation();
  const [listing, setListing] = useState<Listing | null>(null);
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState("");
  const [keyword, setKeyword] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      const params = new URLSearchParams({
        page: String(page),
        page_size: String(PAGE_SIZE),
        resource_library: "true",
      });
      if (keyword) params.set("keyword", keyword);
      try {
        const response = await apiFetch(
          apiUrl(
            `/api/knowledge-bases/${encodeURIComponent(kbName)}/external-documents?${params.toString()}`,
          ),
          { cache: "no-store", signal },
        );
        if (!response.ok) {
          const detail = await response
            .json()
            .then((body: { detail?: string }) => body?.detail)
            .catch(() => null);
          throw new Error(detail || `Failed to list documents (${response.status})`);
        }
        setListing((await response.json()) as Listing);
      } catch (exc) {
        if ((exc as Error).name === "AbortError") return;
        setError((exc as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [kbName, page, keyword],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const total = listing?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] px-6 py-3">
        <span className="text-[13px] font-medium text-[var(--foreground)]">
          {t("Documents")}
        </span>
        <span className="text-[12px] text-[var(--muted-foreground)]">
          {loading && !listing ? t("Loading") : `${total}`}
        </span>
        <form
          className="ml-auto flex items-center gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            setPage(1);
            setKeyword(draft.trim());
          }}
        >
          <div className="relative">
            <Search
              size={13}
              className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]"
            />
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={t("Search")}
              className="w-48 rounded-md border border-[var(--border)] bg-[var(--background)] py-1 pl-7 pr-2 text-[12.5px] text-[var(--foreground)] outline-none focus:border-[var(--foreground)]/25"
            />
          </div>
          <button
            type="submit"
            className="rounded-md border border-[var(--border)] px-2 py-1 text-[12px] text-[var(--foreground)] transition-colors hover:bg-[var(--muted)]"
          >
            {t("Search")}
          </button>
          <button
            type="button"
            onClick={() => void load()}
            aria-label={t("Retry")}
            className="rounded-md border border-[var(--border)] p-1 text-[var(--muted-foreground)] transition-colors hover:bg-[var(--muted)]"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          </button>
        </form>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-3">
        {error ? (
          <p className="text-[12.5px] text-[var(--destructive)]">{error}</p>
        ) : loading && !listing ? (
          <div className="flex items-center gap-2 text-[12.5px] text-[var(--muted-foreground)]">
            <Loader2 size={14} className="animate-spin" /> {t("Loading")}
          </div>
        ) : total === 0 ? (
          <p className="text-[12.5px] text-[var(--muted-foreground)]">{t("No documents")}</p>
        ) : (
          <table className="w-full border-collapse text-[12.5px]">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wide text-[var(--muted-foreground)]">
                <th className="py-1.5 pr-3 font-medium">{t("Files")}</th>
                <th className="w-24 py-1.5 pr-3 font-medium">{t("Size")}</th>
                <th className="w-28 py-1.5 pr-3 font-medium">{t("Status")}</th>
                <th className="w-28 py-1.5 font-medium">{t("Date")}</th>
              </tr>
            </thead>
            <tbody>
              {(listing?.documents ?? []).map((doc) => (
                <tr
                  key={doc.id || doc.name}
                  className="border-t border-[var(--border)] align-top"
                >
                  <td className="py-1.5 pr-3">
                    <span className="flex items-start gap-1.5">
                      <FileText
                        size={13}
                        className="mt-0.5 shrink-0 text-[var(--muted-foreground)]"
                      />
                      <span className="min-w-0 break-words">
                        {doc.folder ? (
                          <span className="text-[var(--muted-foreground)]">{doc.folder}/</span>
                        ) : null}
                        {doc.name}
                      </span>
                    </span>
                  </td>
                  <td className="py-1.5 pr-3 text-[var(--muted-foreground)]">
                    {formatSize(doc.size)}
                  </td>
                  <td className="py-1.5 pr-3 text-[var(--muted-foreground)]">
                    {doc.status ? t(STATUS_KEYS[doc.status] ?? doc.status) : ""}
                  </td>
                  <td className="py-1.5 text-[var(--muted-foreground)]">
                    {formatDate(doc.updated_at || doc.created_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {pageCount > 1 && (
        <div className="flex items-center justify-end gap-2 border-t border-[var(--border)] px-6 py-2 text-[12px] text-[var(--muted-foreground)]">
          <button
            type="button"
            onClick={() => setPage((current) => Math.max(1, current - 1))}
            disabled={page <= 1 || loading}
            className="rounded-md border border-[var(--border)] p-1 transition-colors hover:bg-[var(--muted)] disabled:opacity-40"
            aria-label={t("Previous")}
          >
            <ChevronLeft size={13} />
          </button>
          <span>
            {page} / {pageCount}
          </span>
          <button
            type="button"
            onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
            disabled={page >= pageCount || loading}
            className="rounded-md border border-[var(--border)] p-1 transition-colors hover:bg-[var(--muted)] disabled:opacity-40"
            aria-label={t("Next")}
          >
            <ChevronRight size={13} />
          </button>
        </div>
      )}
    </div>
  );
}
