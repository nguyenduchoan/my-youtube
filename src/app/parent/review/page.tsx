import Link from "next/link";

import { ParentReviewQueue } from "@/components/parent-review-queue";
import { isParentRequestContext, resolveRequestContext } from "@/server/auth/request-context";
import { listParentReviewQueueForRequest } from "@/server/video-services";

export const dynamic = "force-dynamic";

function isFreshUntil(value: Date | null, now: Date): boolean {
  return value !== null && Number.isFinite(value.getTime()) && value >= now;
}

export default async function ParentReviewPage() {
  const context = await resolveRequestContext();
  const now = new Date();
  let unavailable = false;
  let items: Awaited<ReturnType<typeof listParentReviewQueueForRequest>> = [];

  if (isParentRequestContext(context)) {
    try {
      items = await listParentReviewQueueForRequest(context.householdId, 50);
    } catch {
      unavailable = true;
    }
  }

  return (
    <section aria-labelledby="review-queue-title">
      <p className="eyebrow">Parent review</p>
      <h1 id="review-queue-title">Review queue</h1>
      <p className="section-copy">
        Review each finite candidate before it can appear in the child library.
      </p>
      {unavailable ? (
        <p className="form-warning" role="status">
          The review queue is temporarily unavailable. Please try again shortly.
        </p>
      ) : (
        <ParentReviewQueue
          items={items.map((item) => ({
            sourceVideoId: item.sourceVideo.id,
            title: item.video.title ?? "Untitled video",
            channelTitle: item.video.channelTitle ?? "Unknown channel",
            hasShortFormRisk: item.review.riskFlags.includes("SHORT_FORM_RISK"),
            playable: item.video.playability === "PLAYABLE" && item.video.embeddable,
            metadataFresh: isFreshUntil(item.video.metadataFreshUntil, now),
            expectedVersion: item.review.version,
          }))}
        />
      )}
      <p className="page-links">
        <Link href="/parent/videos/new">Add a video</Link>
        <Link href="/parent/library">Reviewed library</Link>
      </p>
    </section>
  );
}
