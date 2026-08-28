import {
  EnterChildModeButton,
  SetChildPinForm,
} from "@/components/security-forms";

export default function ParentSecurityPage() {
  return (
    <section className="welcome" aria-labelledby="security-title">
      <p className="eyebrow">Security settings</p>
      <h1 id="security-title">Set the child exit code</h1>
      <p>
        This six-digit code only returns the current active session to parent mode.
        It does not create a new parent session.
      </p>
      <SetChildPinForm />
      <EnterChildModeButton />
    </section>
  );
}
