export function ScheduleToolbarButton({ icon, label, onClick, disabled }: {
  icon: "print" | "refresh";
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return <button type="button" className="jl-icon-button jl-icon-button--toolbar"
    aria-label={label} title={label} onClick={onClick} disabled={disabled}>
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {icon === "print" ? <>
        <path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 13h.01" />
        <path d="M6 15h12v6H6z" />
      </> : <path d="M21 3v6h-6M21 9a9 9 0 1 0 0 6" />}
    </svg>
  </button>;
}
