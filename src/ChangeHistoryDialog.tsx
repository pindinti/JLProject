import { type KeyboardEvent, type ReactNode, useEffect, useRef } from "react";
import { messages } from "./locales/pt-BR";
import { useNavigationGuard } from "./navigation";

type DialogFooter = ReactNode | ((requestClose: () => void) => ReactNode);

export function ChangeHistoryDialog({ title, closeLabel, onClose, children, footer, className = "",
  hasUnsavedChanges = false, busy = false, dismissOnBackdrop = true }: {
  title: string; closeLabel: string; onClose: () => void; children: ReactNode; footer: DialogFooter;
  className?: string; hasUnsavedChanges?: boolean | (() => boolean); busy?: boolean; dismissOnBackdrop?: boolean;
}) {
  const dialogRef = useRef<HTMLElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  useNavigationGuard(hasUnsavedChanges, busy);
  function requestClose() {
    if (busy) return;
    const changed = typeof hasUnsavedChanges === "function" ? hasUnsavedChanges() : hasUnsavedChanges;
    if (changed && !window.confirm(messages.confirmDiscardChanges)) return;
    onClose();
  }
  useEffect(() => {
    const dialog = dialogRef.current;
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && !dialog?.contains(focused)) previousFocus.current = focused;
    dialog?.querySelector<HTMLElement>("button, input, select, textarea, [tabindex='0']")?.focus();
    return () => queueMicrotask(() => {
      if (!dialog?.isConnected && !document.activeElement?.closest("[aria-modal='true']"))
        previousFocus.current?.focus();
    });
  }, []);
  function handleKeys(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") { event.preventDefault(); requestClose(); return; }
    if (event.key !== "Tab" || !dialogRef.current) return;
    const items = [...dialogRef.current.querySelectorAll<HTMLElement>(
      "button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex]:not([tabindex='-1'])"
    )].filter((item) => item.tabIndex >= 0 && item.getAttribute("aria-hidden") !== "true" &&
      !item.closest("details:not([open])") && !item.hidden);
    if (!items.length) return;
    const first = items[0]; const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
  return <div className="change-history-backdrop" onMouseDown={(event) => {
    if (dismissOnBackdrop && event.target === event.currentTarget) requestClose();
  }}>
    <section ref={dialogRef} className={`change-history-dialog ${className}`.trim()} role="dialog" aria-modal="true"
      aria-labelledby="change-history-title" aria-busy={busy || undefined} onKeyDown={handleKeys}>
      <header className="change-history-dialog__header">
        <h2 id="change-history-title">{title}</h2>
        <button type="button" className="change-history-dialog__close jl-icon-button" aria-label={closeLabel}
          title={closeLabel} onClick={requestClose} disabled={busy}>×</button>
      </header>
      <div className="change-history-dialog__body">{children}</div>
      <footer className="change-history-dialog__footer">
        {typeof footer === "function" ? footer(requestClose) : footer}
      </footer>
    </section>
  </div>;
}
