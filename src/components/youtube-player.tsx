"use client";

import { useEffect, useId, useMemo, useRef } from "react";

import { isYouTubeVideoId } from "@/modules/youtube/parser";

const YOUTUBE_IFRAME_API_SRC = "https://www.youtube.com/iframe_api";
const YOUTUBE_IFRAME_API_SCRIPT_ID = "youtube-iframe-api";
const ENDED_PLAYER_STATE = 0;
const UNAVAILABLE_ERROR_CODES = new Set([100, 101, 150]);

type YouTubePlayerEvent = Readonly<{ data: number }>;

interface YouTubePlayerInstance {
  destroy(): void;
}

interface YouTubeIframeApi {
  Player: new (
    elementId: string,
    options: {
      videoId: string;
      playerVars: YouTubePlayerOptions;
      events: {
        onAutoplayBlocked: () => void;
        onError: (event: YouTubePlayerEvent) => void;
        onStateChange: (event: YouTubePlayerEvent) => void;
      };
    },
  ) => YouTubePlayerInstance;
}

declare global {
  interface Window {
    YT?: YouTubeIframeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export interface YouTubePlayerOptions {
  readonly autoplay: 0;
  readonly controls: 1;
  readonly enablejsapi: 1;
  readonly origin: string;
  readonly playsinline: 1;
  readonly rel: 0;
}

export interface AuthorizedYouTubePlayerData {
  readonly authorized: true;
  readonly youtubeVideoId: string;
}

export interface UnauthorizedYouTubePlayerData {
  readonly authorized: false;
}

export type YouTubePlayerAuthorization =
  | AuthorizedYouTubePlayerData
  | UnauthorizedYouTubePlayerData;

export interface YouTubePlayerProps {
  readonly authorization: YouTubePlayerAuthorization;
  readonly origin: string;
  readonly nonce: string;
  readonly onUnavailable?: () => void;
  readonly onEnded?: () => void;
}

export function buildPlayerOptions(origin: string): YouTubePlayerOptions | null {
  let parsedOrigin: URL;

  try {
    parsedOrigin = new URL(origin);
  } catch {
    return null;
  }

  if (
    (parsedOrigin.protocol !== "https:" && parsedOrigin.protocol !== "http:") ||
    parsedOrigin.origin !== origin
  ) {
    return null;
  }

  return {
    autoplay: 0,
    controls: 1,
    enablejsapi: 1,
    origin,
    playsinline: 1,
    rel: 0,
  };
}

export function YouTubePlayer({
  authorization,
  origin,
  nonce,
  onUnavailable,
  onEnded,
}: YouTubePlayerProps) {
  const rawContainerId = useId();
  const playerRef = useRef<YouTubePlayerInstance | null>(null);
  const containerId = `youtube-player-${rawContainerId.replace(/[^A-Za-z0-9_-]/g, "")}`;
  const playerOptions = useMemo(() => buildPlayerOptions(origin), [origin]);
  const videoId = authorization.authorized
    ? authorization.youtubeVideoId
    : undefined;

  useEffect(() => {
    if (!videoId || !isYouTubeVideoId(videoId) || !playerOptions) {
      return;
    }

    let cancelled = false;

    void loadYouTubeIframeApi(nonce)
      .then((api) => {
        if (cancelled) {
          return;
        }

        playerRef.current = new api.Player(containerId, {
          videoId,
          playerVars: playerOptions,
          events: {
            onAutoplayBlocked: () => onUnavailable?.(),
            onError: ({ data }) => {
              if (UNAVAILABLE_ERROR_CODES.has(data)) {
                onUnavailable?.();
              }
            },
            onStateChange: ({ data }) => {
              if (data === ENDED_PLAYER_STATE) {
                onEnded?.();
              }
            },
          },
        });
      })
      .catch(() => {
        if (!cancelled) {
          onUnavailable?.();
        }
      });

    return () => {
      cancelled = true;
      playerRef.current?.destroy();
      playerRef.current = null;
    };
  }, [containerId, nonce, onEnded, onUnavailable, playerOptions, videoId]);

  if (!videoId || !isYouTubeVideoId(videoId) || !playerOptions) {
    return null;
  }

  return <div id={containerId} data-testid="youtube-player-container" />;
}

let youtubeIframeApiPromise: Promise<YouTubeIframeApi> | undefined;

function loadYouTubeIframeApi(nonce: string): Promise<YouTubeIframeApi> {
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }

  if (youtubeIframeApiPromise) {
    return youtubeIframeApiPromise;
  }

  const promise = new Promise<YouTubeIframeApi>((resolve, reject) => {
    const existingScript = document.getElementById(
      YOUTUBE_IFRAME_API_SCRIPT_ID,
    ) as HTMLScriptElement | null;
    const script = existingScript ?? document.createElement("script");
    const previousReadyCallback = window.onYouTubeIframeAPIReady;
    let settled = false;

    const cleanup = () => {
      script.removeEventListener("error", handleError);

      if (window.onYouTubeIframeAPIReady === handleReady) {
        window.onYouTubeIframeAPIReady = previousReadyCallback;
      }
    };
    const fail = (error: Error) => {
      if (settled) {
        return;
      }

      settled = true;
      cleanup();
      script.remove();
      reject(error);
    };
    const succeed = (api: YouTubeIframeApi) => {
      if (settled) {
        return;
      }

      settled = true;
      cleanup();
      resolve(api);
    };
    function handleError() {
      fail(new Error("YouTube IFrame API failed to load."));
    }
    function handleReady() {
      const api = window.YT;

      if (api?.Player) {
        succeed(api);
      } else {
        fail(new Error("YouTube IFrame API loaded without a player."));
      }

      previousReadyCallback?.();
    }

    window.onYouTubeIframeAPIReady = handleReady;
    script.addEventListener("error", handleError, { once: true });

    if (!existingScript) {
      script.id = YOUTUBE_IFRAME_API_SCRIPT_ID;
      script.nonce = nonce;
      script.src = YOUTUBE_IFRAME_API_SRC;
      script.async = true;
      document.head.append(script);
    }
  });

  youtubeIframeApiPromise = promise;
  void promise.catch(() => {
    if (youtubeIframeApiPromise === promise) {
      youtubeIframeApiPromise = undefined;
    }
  });

  return promise;
}
