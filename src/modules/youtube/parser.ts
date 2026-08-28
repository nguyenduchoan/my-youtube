const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

const urlPatterns = [
  /^https:\/\/youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})$/,
  /^https:\/\/www\.youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})$/,
  /^https:\/\/m\.youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})$/,
  /^https:\/\/youtu\.be\/([A-Za-z0-9_-]{11})$/,
  /^https:\/\/youtube\.com\/shorts\/([A-Za-z0-9_-]{11})$/,
  /^https:\/\/youtube\.com\/embed\/([A-Za-z0-9_-]{11})$/,
] as const;

export type YouTubeVideoInputSource = "id" | "url";

export type YouTubeVideoInputParseResult =
  | {
      readonly ok: true;
      readonly videoId: string;
      readonly source: YouTubeVideoInputSource;
    }
  | {
      readonly ok: false;
      readonly reason: "INVALID_YOUTUBE_VIDEO_INPUT";
    };

export function isYouTubeVideoId(value: string): boolean {
  return VIDEO_ID_PATTERN.test(value);
}

export function parseYouTubeVideoInput(
  rawInput: string,
): YouTubeVideoInputParseResult {
  if (VIDEO_ID_PATTERN.test(rawInput)) {
    return { ok: true, videoId: rawInput, source: "id" };
  }

  for (const urlPattern of urlPatterns) {
    const match = urlPattern.exec(rawInput);

    if (match) {
      return { ok: true, videoId: match[1], source: "url" };
    }
  }

  return { ok: false, reason: "INVALID_YOUTUBE_VIDEO_INPUT" };
}
