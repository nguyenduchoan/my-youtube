import Link from "next/link";

import { ParentLibrary } from "@/components/parent-library";
import { isParentRequestContext, resolveRequestContext } from "@/server/auth/request-context";
import { listParentLibraryForRequest } from "@/server/video-services";

export const dynamic = "force-dynamic";

function formatDuration(durationSeconds: number | null): string {
  if (durationSeconds === null || !Number.isSafeInteger(durationSeconds) || durationSeconds < 0) {
    return "Duration unavailable";
  }

  const minutes = Math.floor(durationSeconds / 60);
  const seconds = durationSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function getLibraryStatus(
  item: Awaited<ReturnType<typeof listParentLibraryForRequest>>[number],
  now: Date,
): "approved" | "revoked" | "stale" | "unavailable" {
  if (item.review.revokedAt) {
    return "revoked";
  }

  if (item.video.playability !== "PLAYABLE" || !item.video.embeddable) {
    return "unavailable";
  }

  if (
    item.video.metadataFreshUntil === null ||
    !Number.isFinite(item.video.metadataFreshUntil.getTime()) ||
    item.video.metadataFreshUntil < now
  ) {
    return "stale";
  }

  return "approved";
}

export default async function ParentLibraryPage() {
  const context = await resolveRequestContext();
  const now = new Date();
  let unavailable = false;
  let items: Awaited<ReturnType<typeof listParentLibraryForRequest>> = [];

  if (isParentRequestContext(context)) {
    try {
      items = await listParentLibraryForRequest(context.householdId, 50);
    } catch {
      unavailable = true;
    }
  }

  return (
    <section aria-labelledby="parent-library-title">
      <p className="eyebrow">Parent library</p>
      <h1 id="parent-library-title">Reviewed videos</h1>
      <p className="section-copy">
        This finite list shows approved videos and any access state that requires attention.
      </p>
      {unavailable ? (
        <p className="form-warning" role="status">
          The reviewed library is temporarily unavailable. Please try again shortly.
        </p>
      ) : (
        <ParentLibrary
          items={items.map((item) => ({
            sourceVideoId: item.sourceVideo.id,
            title: item.video.title ?? "Untitled video",
            channelTitle: item.video.channelTitle ?? "Unknown channel",
            duration: formatDuration(item.video.durationSeconds),
            status: getLibraryStatus(item, now),
            expectedVersion: item.review.version,
          }))}
        />
      )}
      <p className="page-links">
        <Link href="/parent/videos/new">Add a video</Link>
        <Link href="/parent/review">Review queue</Link>
      </p>
    </section>
  );
}
