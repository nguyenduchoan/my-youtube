export type StatusTone = "info" | "success" | "warning" | "error";

type StatusBannerProps = Readonly<{
  tone: StatusTone;
  title: string;
  children: string;
}>;

export function StatusBanner({
  tone,
  title,
  children,
}: StatusBannerProps) {
  const role = tone === "warning" || tone === "error" ? "alert" : "status";

  return (
    <section className={`status-banner status-banner--${tone}`} role={role}>
      <span className="status-banner__mark" aria-hidden="true" />
      <div>
        <p className="status-banner__title">{title}</p>
        <p className="status-banner__copy">{children}</p>
      </div>
    </section>
  );
}
