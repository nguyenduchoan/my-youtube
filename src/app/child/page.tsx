import { EmptyState } from "@/components/empty-state";
import { VideoGrid } from "@/components/video-grid";
import type { VideoCardData } from "@/components/video-card";
import { isChildRequestContext, resolveRequestContext } from "@/server/auth/request-context";
import { createChildLibraryServiceForRequest } from "@/server/video-services";

export const dynamic = "force-dynamic";

function formatDuration(durationSeconds: number | null): string {
  if (durationSeconds === null || !Number.isSafeInteger(durationSeconds) || durationSeconds < 0) {
    return "Duration unavailable";
  }

  const minutes = Math.floor(durationSeconds / 60);
  const seconds = durationSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export default async function ChildLibraryPage() {
  const context = await resolveRequestContext();
  let unavailable = false;
  let videos: readonly VideoCardData[] = [];

  if (isChildRequestContext(context)) {
    try {
      const library = await createChildLibraryServiceForRequest();
      const items = await library.listEligibleVideos({
        householdId: context.householdId,
        childProfileId: context.childProfileId,
        limit: 50,
      });

      videos = items.map((item) => ({
        id: item.sourceVideoId,
        title: item.title ?? "Untitled video",
        channelTitle: item.channelTitle ?? "Unknown channel",
        duration: formatDuration(item.durationSeconds),
        thumbnailUrl: item.thumbnailUrl ?? undefined,
        href: `/child/watch/${encodeURIComponent(item.sourceVideoId)}`,
      }));
    } catch {
      unavailable = true;
    }
  }

  return (
    <section aria-labelledby="child-library-title">
      <p className="eyebrow">Child library</p>
      <h1 id="child-library-title">Choose a video</h1>
      <p className="section-copy">A small library, chosen by your family.</p>
      {unavailable ? (
        <EmptyState
          title="Library unavailable"
          description="The library cannot be loaded right now. Please try again shortly."
        />
      ) : (
        <VideoGrid
          videos={videos}
          label="Approved video library"
          emptyTitle="No videos are ready yet"
          emptyDescription="A parent-approved video will appear here when the library is ready."
        />
      )}
    </section>
  );
}
