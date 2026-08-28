export type VideoCardTone = "mint" | "sky" | "apricot" | "lavender";

export type VideoCardData = Readonly<{
  id: string;
  title: string;
  summary?: string;
  channelTitle?: string;
  duration: string;
  thumbnailUrl?: string;
  href?: string;
  tone?: VideoCardTone;
}>;

type VideoCardProps = Readonly<{
  video: VideoCardData;
}>;

function isSafeThumbnailUrl(value: string | undefined): value is string {
  if (!value) {
    return false;
  }

  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      url.hostname === "i.ytimg.com" &&
      url.pathname.startsWith("/vi/") &&
      !/\s/.test(value)
    );
  } catch {
    return false;
  }
}

export function VideoCard({ video }: VideoCardProps) {
  const tone = video.tone ?? "mint";
  const thumbnailUrl = isSafeThumbnailUrl(video.thumbnailUrl)
    ? video.thumbnailUrl
    : undefined;
  const summary = video.channelTitle ?? video.summary ?? "Ready when your family is.";
  const content = (
    <>
      <div
        className={`video-card__poster video-card__poster--${tone}${thumbnailUrl ? " video-card__poster--image" : ""}`}
        role="img"
        aria-label={`${video.title} cover`}
      >
        {thumbnailUrl ? (
          // The URL is constrained to YouTube's HTTPS thumbnail host before rendering.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbnailUrl} alt="" />
        ) : (
          <>
            <span className="video-card__poster-orbit" aria-hidden="true" />
            <span className="video-card__poster-spark" aria-hidden="true" />
          </>
        )}
        <span className="video-card__duration">{video.duration}</span>
      </div>
      <div className="video-card__content">
        <p className="video-card__eyebrow">Ready in your library</p>
        <h3>{video.title}</h3>
        <p>{summary}</p>
      </div>
    </>
  );

  return (
    <article className="video-card" role="listitem">
      {video.href ? (
        <a className="video-card__link" href={video.href} aria-label={`Watch ${video.title}`}>
          {content}
        </a>
      ) : content}
    </article>
  );
}
