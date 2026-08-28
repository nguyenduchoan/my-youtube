export type LibraryMode = "child" | "parent";

export function ModeBadge({ mode }: Readonly<{ mode: LibraryMode }>) {
  const label = mode === "child" ? "Child mode" : "Parent mode";

  return (
    <span
      className={`mode-badge mode-badge--${mode}`}
      aria-label={`Current preview: ${label}`}
    >
      <span className="mode-badge__dot" aria-hidden="true" />
      {label}
    </span>
  );
}
