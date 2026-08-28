import Link from "next/link";

import { VideoIntakeForm } from "@/components/video-intake-form";

export default function NewParentVideoPage() {
  return (
    <section className="welcome" aria-labelledby="new-video-title">
      <p className="eyebrow">Parent library</p>
      <h1 id="new-video-title">Add a video for review</h1>
      <p>
        Add one YouTube video at a time. A parent must approve it before it can
        appear in the child library.
      </p>
      <VideoIntakeForm />
      <p className="page-links">
        <Link href="/parent/review">Review queue</Link>
        <Link href="/parent/library">Reviewed library</Link>
      </p>
    </section>
  );
}
