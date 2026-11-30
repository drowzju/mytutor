"use client";

import { FileText, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import Tooltip from "@/shared/ui/Tooltip";

/**
 * A notebook page attached to the next message, inside the composer.
 *
 * Drawn as a chip rather than a quoted passage: the learner picked a page, not
 * a piece of text, and the chip has to name which page without showing its
 * body.
 */
export function NotePageChip({
  title,
  onRemove,
}: {
  title: string;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-1.5 px-4 pt-3">
      <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-[var(--border)]/70 bg-[var(--muted)]/35 px-2.5 py-1.5">
        <FileText size={13} strokeWidth={1.8} className="shrink-0 text-[var(--primary)]" />
        <span className="min-w-0 truncate text-[12.5px] text-[var(--foreground)]">
          {title || t("Notebook page")}
        </span>
        <span className="shrink-0 text-[11px] text-[var(--muted-foreground)]">
          {t("Notebook page")}
        </span>
      </div>
      <Tooltip label={t("Remove notebook page")}>
        <button
          type="button"
          aria-label={t("Remove notebook page")}
          onClick={onRemove}
          className="-mr-1 inline-flex size-6 shrink-0 items-center justify-center rounded-md text-[var(--muted-foreground)] transition hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
        >
          <X size={12} />
        </button>
      </Tooltip>
    </div>
  );
}
