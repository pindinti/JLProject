import { type KeyboardEvent, type ReactNode, useId, useRef } from "react";

export function Tabs({ ariaLabel, selectedId, tabs, onSelect }: {
  ariaLabel: string;
  selectedId: string;
  tabs: readonly { id: string; label: string; content: ReactNode }[];
  onSelect: (id: string) => void;
}) {
  const prefix = useId().replace(/:/g, "");
  const listRef = useRef<HTMLDivElement>(null);
  const selected = tabs.find((tab) => tab.id === selectedId) ?? tabs[0];
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const buttons = [...(listRef.current?.querySelectorAll<HTMLButtonElement>("[role=tab]") ?? [])];
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    if (index < 0 || !["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
      : (index + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next]?.focus();
    const nextId = tabs[next]?.id;
    if (nextId !== undefined) onSelect(nextId);
  }
  if (!selected) return null;
  const tabId = (id: string) => `${prefix}-tab-${id}`;
  const panelId = (id: string) => `${prefix}-panel-${id}`;

  return <div className="jl-tabs">
    <div ref={listRef} className="jl-tabs__list" role="tablist" aria-label={ariaLabel} onKeyDown={handleKeyDown}>
      {tabs.map((tab) => <button key={tab.id} id={tabId(tab.id)} type="button" role="tab"
        aria-selected={tab.id === selected.id} aria-controls={panelId(tab.id)} tabIndex={tab.id === selected.id ? 0 : -1}
        onClick={() => onSelect(tab.id)}>{tab.label}</button>)}
    </div>
    {tabs.map((tab) => <div key={tab.id} id={panelId(tab.id)} className="jl-tabs__panel" role="tabpanel"
      aria-labelledby={tabId(tab.id)} tabIndex={0} hidden={tab.id !== selected.id}>
      {tab.content}
    </div>)}
  </div>;
}
