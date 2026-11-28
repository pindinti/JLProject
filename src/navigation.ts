import { useEffect } from "react";
import { messages } from "./locales/pt-BR";

const leaveEvent = "jl:leave-page";
export const routeChanged = "jl:route-changed";

export function canLeavePage() {
  return window.dispatchEvent(new Event(leaveEvent, { cancelable: true }));
}

export function useNavigationGuard(dirty: boolean | (() => boolean), busy = false) {
  useEffect(() => {
    if (!dirty && !busy) return;
    const isDirty = () => typeof dirty === "function" ? dirty() : dirty;
    const confirmLeave = (event: Event) => {
      if (!event.defaultPrevented && (busy || (isDirty() && !window.confirm(messages.confirmDiscardChanges))))
        event.preventDefault();
    };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!busy && !isDirty()) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener(leaveEvent, confirmLeave);
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      window.removeEventListener(leaveEvent, confirmLeave);
      window.removeEventListener("beforeunload", beforeUnload);
    };
  }, [dirty, busy]);
}

export function pushRoute(path: string, state: Record<string, unknown> = {}) {
  const index = window.history.state?.jlIndex ?? 0;
  if (window.history.state?.jlIndex === undefined) {
    window.history.replaceState({ ...window.history.state, jlIndex: index }, "");
  }
  window.history.pushState({ ...state, jlIndex: index + 1 }, "", path);
  window.dispatchEvent(new Event(routeChanged));
}
