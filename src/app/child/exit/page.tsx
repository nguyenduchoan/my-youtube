import { ExitChildModeForm } from "@/components/security-forms";

export default function ChildExitPage() {
  return (
    <section className="welcome" aria-labelledby="exit-title">
      <p className="eyebrow">Parent area</p>
      <h1 id="exit-title">Return to parent mode</h1>
      <p>Enter the household exit code to leave child mode.</p>
      <ExitChildModeForm />
    </section>
  );
}
