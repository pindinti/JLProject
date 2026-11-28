import { type KeyboardEvent } from "react";

export function SegmentedControl<T extends string>({ label, value, options, onChange, className = "", disabled = false }: {
  label: string;
  value: T | undefined;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  className?: string;
  disabled?: boolean;
}) {
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    if (index < 0 || !["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
      : (index + (["ArrowRight", "ArrowDown"].includes(event.key) ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next]?.focus();
    const nextValue = options[next]?.value;
    if (nextValue !== undefined) onChange(nextValue);
  }

  return <div className={`jl-segmented-control ${className}`.trim()} role="group" aria-label={label}
    onKeyDown={handleKeyDown}>
    {options.map((option) => <button key={option.value} type="button" disabled={disabled} aria-pressed={value === option.value}
      onClick={() => onChange(option.value)}>{option.label}</button>)}
  </div>;
}
