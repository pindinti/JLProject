export function ExecutiveTargetLabel({ names, width }: { names: readonly string[]; width?: number }) {
  if (!width || width < 36) return null;
  return <span className="executive-target-label" aria-hidden="true" style={{ maxWidth: width }}>
    {names.join(" / ")}
  </span>;
}
