import type { ReactNode } from "react";

type EmptyStateProps = Readonly<{
  title: string;
  description: string;
  children?: ReactNode;
}>;

export function EmptyState({
  title,
  description,
  children,
}: EmptyStateProps) {
  return (
    <section className="empty-state" aria-labelledby="empty-state-title">
      <span className="empty-state__mark" aria-hidden="true" />
      <h2 id="empty-state-title">{title}</h2>
      <p>{description}</p>
      {children ? <div className="empty-state__action">{children}</div> : null}
    </section>
  );
}
