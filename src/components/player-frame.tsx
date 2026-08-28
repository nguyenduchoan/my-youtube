import type { ReactNode } from "react";

type PlayerFrameProps = Readonly<{
  authorized: boolean;
  children: ReactNode;
  label?: string;
}>;

export function PlayerFrame({
  authorized,
  children,
  label = "Authorized video player",
}: PlayerFrameProps) {
  if (!authorized) {
    return (
      <section className="player-frame player-frame--unavailable" role="status">
        <div className="player-frame__unavailable">
          <span aria-hidden="true" className="player-frame__lock" />
          <p>Playback is unavailable.</p>
          <span>Return to the library to choose another video.</span>
        </div>
      </section>
    );
  }

  return (
    <section className="player-frame" aria-label={label}>
      {children}
    </section>
  );
}
