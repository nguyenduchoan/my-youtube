import { EmptyState } from "@/components/empty-state";
import { LibraryNav } from "@/components/library-nav";
import { ModeBadge } from "@/components/mode-badge";
import { PinInput } from "@/components/pin-input";
import { PlayerFrame } from "@/components/player-frame";
import { ReviewCard } from "@/components/review-card";
import { StatusBanner } from "@/components/status-banner";
import { VideoGrid } from "@/components/video-grid";
import {
  isChildRequestContext,
  isParentRequestContext,
  resolveRequestContext,
} from "@/server/auth/request-context";
import { redirect } from "next/navigation";

const previewVideos = [
  {
    id: "night-garden",
    title: "A Night Garden Walk",
    summary: "A quiet illustrated tour through the garden after sunset.",
    duration: "08:42",
    tone: "mint" as const,
  },
  {
    id: "paper-workshop",
    title: "Paper Shapes Workshop",
    summary: "Simple paper forms and a thoughtful making process.",
    duration: "12:16",
    tone: "apricot" as const,
  },
  {
    id: "weather-notes",
    title: "Weather Notes",
    summary: "A slow look at clouds, wind, and changing light.",
    duration: "06:30",
    tone: "sky" as const,
  },
];

export default async function HomePage() {
  let context = null;

  try {
    context = await resolveRequestContext();
  } catch {
    // Authentication configuration may be intentionally absent for the landing page build.
  }

  if (isParentRequestContext(context)) {
    redirect("/parent/review");
  }

  if (isChildRequestContext(context)) {
    redirect("/child");
  }

  return (
    <div className="library-page">
      <section className="library-hero" aria-labelledby="welcome-title">
        <div>
          <p className="eyebrow">Family video, thoughtfully chosen</p>
          <h1 id="welcome-title">A quieter way to share videos at home.</h1>
          <p className="library-hero__lede">
            Luma Library keeps a small, finite collection easy to browse. Parents
            review what is eligible; children see only the library prepared for
            them.
          </p>
          <div className="hero-paths" aria-label="How Luma Library works">
            <a className="button" href="#library">
              Explore child library
            </a>
            <a className="button button--quiet" href="/auth/sign-in">
              Parent sign in
            </a>
          </div>
        </div>
        <div className="hero-panel" aria-label="Luma Library experience preview">
          <div className="hero-panel__topline">
            <span className="hero-panel__orb" aria-hidden="true" />
            <ModeBadge mode="child" />
          </div>
          <p className="hero-panel__eyebrow">A finite library</p>
          <p className="hero-panel__title">Three gentle choices, ready when the family is.</p>
          <div className="hero-panel__bars" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
        </div>
      </section>

      <div className="library-layout">
        <LibraryNav />
        <div className="library-content">
          <StatusBanner tone="info" title="A presentation preview">
            This screen demonstrates the library interface. It does not connect to
            accounts, create sources, or start playback.
          </StatusBanner>

          <section className="content-section" id="library" aria-labelledby="library-title">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Child home</p>
                <h2 id="library-title">A small library, not a feed.</h2>
              </div>
              <ModeBadge mode="child" />
            </div>
            <p className="section-copy">
              Video cards are intentionally finite. There is no search, endless
              continuation, or engagement signal competing for attention.
            </p>
            <VideoGrid videos={previewVideos} label="Example approved video library" />
          </section>

          <section className="content-section split-section" id="watch" aria-labelledby="watch-title">
            <div>
              <p className="eyebrow">Playback boundary</p>
              <h2 id="watch-title">Authorization comes before the player.</h2>
              <p className="section-copy">
                A video space stays reserved at a comfortable 16:9 size. The
                official player belongs here only after the server authorizes a
                current, approved, playable item.
              </p>
              <ul className="feature-list">
                <li>Back to library remains outside the player area.</li>
                <li>Playback ends without autoplay or recommendations.</li>
                <li>Unavailable access fails closed without video details.</li>
              </ul>
            </div>
            <PlayerFrame authorized={false}>
              <p>This child content only appears after authorization.</p>
            </PlayerFrame>
          </section>

          <section className="content-section" id="review" aria-labelledby="review-title">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Parent space</p>
                <h2 id="review-title">Review before it reaches the library.</h2>
              </div>
              <ModeBadge mode="parent" />
            </div>
            <p className="section-copy">
              Parents see clear local review signals and a deliberate approval
              choice. This preview does not submit an outcome.
            </p>
            <ReviewCard
              candidateId="garden-study"
              title="Garden Study: Color and Change"
              source="Direct video candidate"
              risk="Short-form risk"
              playability="Playable when approved"
              freshness="Local candidate"
            />
          </section>

          <section className="content-section pin-section" id="pin-gate" aria-labelledby="pin-title">
            <div>
              <p className="eyebrow">Exit gate</p>
              <h2 id="pin-title">A clear pause before parent space.</h2>
              <p className="section-copy">
                The six-digit PIN is a presentation-only exit gate. It does not
                grant parent access, authenticate anyone, or save a code in this
                interface.
              </p>
            </div>
            <PinInput />
          </section>

          <section className="content-section empty-preview" aria-labelledby="empty-preview-title">
            <p className="eyebrow">Empty state</p>
            <h2 id="empty-preview-title">Every library starts with room to grow.</h2>
            <EmptyState
              title="No videos are ready yet"
              description="When a parent-approved video is available to play, it will appear in this finite library."
            />
          </section>
        </div>
      </div>
    </div>
  );
}
