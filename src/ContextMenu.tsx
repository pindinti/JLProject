import { type CSSProperties, type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";

function menuItems(menu: HTMLDivElement | null): HTMLElement[] {
  return [...(menu?.querySelectorAll<HTMLElement>(
    '[role="menuitem"]:not([aria-disabled="true"]):not(:disabled)'
  ) ?? [])];
}

export function ContextMenu({ label, title = label, menuId, className = "", floating = false, triggerText, disabled = false, children }: {
  triggerText?: string;
  label: string; title?: string; menuId: string; className?: string; floating?: boolean; disabled?: boolean; children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<CSSProperties>();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const openAtEnd = useRef(false);

  useEffect(() => {
    if (!open) return;
    const items = menuItems(menuRef.current);
    items[openAtEnd.current ? items.length - 1 : 0]?.focus();
    openAtEnd.current = false;
    const dismissOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const dismissFloating = (event: Event) => {
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return;
      if (menuRef.current?.contains(document.activeElement)) triggerRef.current?.focus({ preventScroll: true });
      setOpen(false);
    };
    document.addEventListener("pointerdown", dismissOutside);
    if (floating) {
      window.addEventListener("scroll", dismissFloating, true);
      window.addEventListener("resize", dismissFloating);
    }
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      window.removeEventListener("scroll", dismissFloating, true);
      window.removeEventListener("resize", dismissFloating);
    };
  }, [floating, open]);

  function showMenu(atEnd = false) {
    if (floating && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const below = window.innerHeight - rect.bottom;
      const above = rect.top;
      const openUp = below < 220 && above > below;
      const width = Math.min(224, window.innerWidth - 16);
      setPosition({
        position: "fixed",
        width,
        right: Math.max(8, Math.min(window.innerWidth - width - 8, window.innerWidth - rect.right)),
        top: openUp ? "auto" : rect.bottom + 4,
        bottom: openUp ? window.innerHeight - rect.top + 4 : "auto",
        maxHeight: Math.max(0, (openUp ? above : below) - 12),
        overflowY: "auto"
      });
    }
    openAtEnd.current = atEnd;
    setOpen(true);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const items = menuItems(menuRef.current);
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (event.key === "Tab") setOpen(false);
    else if (items.length && ["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1
        : (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
      items[next]?.focus();
    }
  }

  return <div ref={rootRef} className={`jl-context-menu ${className}`.trim()} onKeyDown={handleKeyDown}
    onClickCapture={(event) => {
      if ((event.target as Element).closest('[role="menuitem"]')) triggerRef.current?.focus({ preventScroll: true });
    }}
    onClick={(event) => {
      if ((event.target as Element).closest('[role="menuitem"]')) setOpen(false);
    }}>
    <button ref={triggerRef} type="button" className={triggerText ? "jl-context-menu__trigger jl-button jl-button--primary" : "jl-context-menu__trigger jl-icon-button"}
      aria-label={label} title={title} aria-haspopup="menu" aria-expanded={open && !disabled} aria-controls={menuId}
      disabled={disabled}
      onKeyDown={(event) => {
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        event.stopPropagation();
        if (!open) {
          showMenu(event.key === "ArrowUp");
        } else {
          const items = menuItems(menuRef.current);
          items[event.key === "ArrowDown" ? 0 : items.length - 1]?.focus();
        }
      }} onClick={() => { if (open) setOpen(false); else showMenu(); }}>
      {triggerText ?? <svg aria-hidden="true" viewBox="0 0 24 24" focusable="false">
        <circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" />
      </svg>}
    </button>
    {open && !disabled && <div ref={menuRef} id={menuId} className="jl-context-menu__items" role="menu" style={position}>{children}</div>}
  </div>;
}
