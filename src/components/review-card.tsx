"use client";

export type ReviewRisk = "Short-form risk" | "No duration risk";
export type ReviewPlayability = "Playable when approved" | "Not playable";
export type ReviewFreshness = "Local candidate" | "Metadata needs refresh";

type ReviewCardProps = Readonly<{
  candidateId: string;
  title: string;
  source: string;
  risk: ReviewRisk;
  playability: ReviewPlayability;
  freshness: ReviewFreshness;
  expectedVersion?: number;
  disabled?: boolean;
  onApprove?: (candidateId: string, expectedVersion?: number) => void;
  onReject?: (candidateId: string, expectedVersion?: number) => void;
}>;

export function ReviewCard({
  candidateId,
  title,
  source,
  risk,
  playability,
  freshness,
  expectedVersion,
  disabled = false,
  onApprove,
  onReject,
}: ReviewCardProps) {
  const actionsAvailable = Boolean(onApprove && onReject) && !disabled;

  return (
    <article className="review-card" aria-labelledby={`review-${candidateId}`}>
      <div className="review-card__main">
        <p className="review-card__eyebrow">Pending review</p>
        <h3 id={`review-${candidateId}`}>{title}</h3>
        <p className="review-card__source">{source}</p>
        <dl className="review-card__labels">
          <div>
            <dt>Risk</dt>
            <dd className="review-label review-label--risk">{risk}</dd>
          </div>
          <div>
            <dt>Playback</dt>
            <dd className="review-label">{playability}</dd>
          </div>
          <div>
            <dt>Freshness</dt>
            <dd className="review-label">{freshness}</dd>
          </div>
        </dl>
      </div>
      <div className="review-card__actions">
        <button
          className="button button--quiet"
          type="button"
          disabled={!actionsAvailable}
          onClick={() => {
            if (expectedVersion === undefined) {
              onReject?.(candidateId);
              return;
            }

            onReject?.(candidateId, expectedVersion);
          }}
        >
          Reject
        </button>
        <button
          className="button"
          type="button"
          disabled={!actionsAvailable}
          onClick={() => {
            if (expectedVersion === undefined) {
              onApprove?.(candidateId);
              return;
            }

            onApprove?.(candidateId, expectedVersion);
          }}
        >
          Approve
        </button>
        {!actionsAvailable ? (
          <p className="review-card__note">
            Actions are available after parent mode is connected.
          </p>
        ) : null}
      </div>
    </article>
  );
}
