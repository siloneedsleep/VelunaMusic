import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertCircle, CheckCircle2, Download, Info } from "lucide-react";
import { SPRINGS } from "../motion";
import type { DownloadProgressPayload, ToastPayload } from "../types";

export interface ToastItem extends ToastPayload {
  id: number;
}

interface Props {
  toasts: ToastItem[];
  downloadProgress: DownloadProgressPayload | null;
}

export const ToastStack: React.FC<Props> = ({ toasts, downloadProgress }) => {
  const showDl = downloadProgress && !downloadProgress.done && downloadProgress.total > 0;
  const dlPct = showDl
    ? Math.round((downloadProgress.completed / downloadProgress.total) * 100)
    : 0;

  return (
    <div className="pointer-events-none fixed bottom-24 right-5 z-[75] flex flex-col items-end gap-2">
      <AnimatePresence mode="popLayout">
        {showDl && (
          <motion.div
            key="dl-ring"
            layout
            initial={{ opacity: 0, x: 24, scale: 0.94 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 24, scale: 0.94 }}
            transition={SPRINGS.snappy}
            className="glass-modal flex items-center gap-3 rounded-2xl border border-[var(--accent)]/35 px-4 py-2.5 text-[12.5px] text-white"
          >
            <div className="relative flex h-8 w-8 shrink-0 items-center justify-center">
              <svg className="h-8 w-8 -rotate-90" viewBox="0 0 36 36">
                <circle
                  cx="18"
                  cy="18"
                  r="14"
                  fill="none"
                  stroke="rgba(255,255,255,0.12)"
                  strokeWidth="3"
                />
                <circle
                  cx="18"
                  cy="18"
                  r="14"
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="3"
                  strokeDasharray={`${(dlPct / 100) * 88} 88`}
                  strokeLinecap="round"
                />
              </svg>
              <Download className="absolute h-3.5 w-3.5 text-[var(--accent)]" />
            </div>
            <div className="max-w-[220px]">
              <div className="font-mono-num text-[11px] font-semibold text-[var(--accent)]">
                {downloadProgress.completed}/{downloadProgress.total} ({dlPct}%)
              </div>
              <div className="truncate text-[12px] text-zinc-200">
                {downloadProgress.currentTitle}
              </div>
            </div>
          </motion.div>
        )}

        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 16, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, x: 28, scale: 0.92 }}
            transition={SPRINGS.snappy}
            className={`glass-modal flex max-w-[340px] items-center gap-2.5 rounded-2xl px-4 py-2.5 text-[12.5px] font-medium ${
              t.kind === "error"
                ? "border-red-500/35 text-red-200"
                : t.kind === "success"
                ? "border-emerald-400/35 text-emerald-100"
                : "border-white/14 text-white"
            }`}
          >
            {t.kind === "error" ? (
              <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
            ) : t.kind === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <Info className="h-4 w-4 shrink-0 text-[var(--accent)]" />
            )}
            <span className="leading-snug">{t.message}</span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
};
