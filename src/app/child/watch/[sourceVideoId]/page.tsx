import Link from "next/link";
import { headers } from "next/headers";

import { EmptyState } from "@/components/empty-state";
import { PlayerFrame } from "@/components/player-frame";
import { YouTubePlayer } from "@/components/youtube-player";
import { isChildRequestContext, resolveRequestContext } from "@/server/auth/request-context";
import { getAppOrigin } from "@/server/security/config";
import { createChildLibraryServiceForRequest } from "@/server/video-services";

export const dynamic = "force-dynamic";

type RouteParams = Readonly<{ sourceVideoId: string }>;

function formatDuration(durationSeconds: number | null): string {
  if (durationSeconds === null || !Number.isSafeInteger(durationSeconds) || durationSeconds < 0) {
    return "Duration unavailable";
  }

  const minutes = Math.floor(durationSeconds / 60);
  const seconds = durationSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export default async function ChildWatchPage({
  params,
}: Readonly<{ params: Promise<RouteParams> }>) {
  let authorized:
    | {
        sourceVideoId: string;
        youtubeVideoId: string;
        title: string | null;
        channelTitle: string | null;
        durationSeconds: number | null;
      }
    | undefined;
  let nonce: string | undefined;
  let origin: string | undefined;

  try {
    const context = await resolveRequestContext();
    const { sourceVideoId } = await params;

    if (isChildRequestContext(context)) {
      const library = await createChildLibraryServiceForRequest();
      const result = await library.authorizeWatch({
        householdId: context.householdId,
        childProfileId: context.childProfileId,
        sourceVideoId,
        now: new Date(),
      });

      if (result.authorized) {
        const requestHeaders = await headers();
        const currentNonce = requestHeaders.get("x-nonce");

        if (currentNonce) {
          authorized = result.video;
          nonce = currentNonce;
          origin = getAppOrigin();
        }
      }
    }
  } catch {
    authorized = undefined;
  }

  if (!authorized || !nonce || !origin) {
    return (
      <section aria-labelledby="watch-unavailable-title">
        <EmptyState
          title="Playback unavailable"
          description="Return to the library to choose another video."
        />
        <p className="page-links">
          <Link href="/child">Back to library</Link>
        </p>
      </section>
    );
  }

  return (
    <section aria-labelledby="watch-title">
      <p className="page-links">
        <Link href="/child">Back to library</Link>
      </p>
      <p className="eyebrow">Now playing</p>
      <h1 id="watch-title">{authorized.title ?? "Untitled video"}</h1>
      <p className="section-copy">
        {authorized.channelTitle ?? "Unknown channel"} · {formatDuration(authorized.durationSeconds)}
      </p>
      <PlayerFrame authorized label="Authorized YouTube video player">
        <YouTubePlayer
          authorization={{
            authorized: true,
            youtubeVideoId: authorized.youtubeVideoId,
          }}
          origin={origin}
          nonce={nonce}
        />
      </PlayerFrame>
    </section>
  );
}
