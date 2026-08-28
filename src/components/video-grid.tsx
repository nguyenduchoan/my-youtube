import { EmptyState } from "@/components/empty-state";
import { VideoCard, type VideoCardData } from "@/components/video-card";

type VideoGridProps = Readonly<{
  videos: readonly VideoCardData[];
  label?: string;
  emptyTitle?: string;
  emptyDescription?: string;
}>;

export function VideoGrid({
  videos,
  label = "Video library",
  emptyTitle = "No videos are ready yet",
  emptyDescription = "Approved, playable videos will appear here when the library is ready.",
}: VideoGridProps) {
  if (videos.length === 0) {
    return (
      <EmptyState title={emptyTitle} description={emptyDescription} />
    );
  }

  return (
    <div className="video-grid" role="list" aria-label={label}>
      {videos.map((video) => (
        <VideoCard key={video.id} video={video} />
      ))}
    </div>
  );
}
