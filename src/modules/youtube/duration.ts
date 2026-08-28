import type { YouTubeRiskFlag } from "./types";

const YOUTUBE_DURATION_PATTERN =
  /^P(?:(?<days>\d+)D)?(?:T(?:(?<hours>\d+)H)?(?:(?<minutes>\d+)M)?(?:(?<seconds>\d+(?:\.\d+)?)S)?)?$/;

const SHORT_FORM_RISK_MAX_SECONDS = 180;

export function parseYouTubeIso8601Duration(
  value: string,
): number | undefined {
  const match = YOUTUBE_DURATION_PATTERN.exec(value);

  if (!match?.groups || value.endsWith("T")) {
    return undefined;
  }

  const { days, hours, minutes, seconds } = match.groups;

  if (!days && !hours && !minutes && !seconds) {
    return undefined;
  }

  const durationSeconds =
    Number(days ?? 0) * 86_400 +
    Number(hours ?? 0) * 3_600 +
    Number(minutes ?? 0) * 60 +
    Number(seconds ?? 0);

  if (!Number.isFinite(durationSeconds)) {
    return undefined;
  }

  const wholeSeconds = Math.ceil(durationSeconds);

  return wholeSeconds <= Number.MAX_SAFE_INTEGER ? wholeSeconds : undefined;
}

export function getYouTubeRiskFlags(
  durationSeconds: number,
): readonly YouTubeRiskFlag[] {
  return Number.isFinite(durationSeconds) &&
    durationSeconds >= 0 &&
    durationSeconds <= SHORT_FORM_RISK_MAX_SECONDS
    ? ["SHORT_FORM_RISK"]
    : [];
}
