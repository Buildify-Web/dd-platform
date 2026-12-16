import type { AsideContent } from "@/components/auth/AuthAside";

/**
 * Right-panel copy for each auth screen. The copy only describes the portal. It contains no counts,
 * statuses or other figures, because nothing about the institute is shown before sign-in.
 */
export const asides = {
  chooseRole: {
    title: (
      <>
        Run Dynamic Donalds
        <br />
        from one place
      </>
    ),
    body: "Approvals, attendance, fees and class updates for every grade, with each role seeing only what it should.",
  },
  adminLogin: {
    title: "Manage every class, fee and approval",
    body: "One portal for registrations, enrolments, fees, RFID attendance and parent communication.",
  },
  staffLogin: {
    title: "Teach, track and update in one place.",
    body: "Mark attendance, post class updates, share homework and notify parents of your own classes.",
  },
  activate: {
    title: (
      <>
        Welcome to the
        <br />
        Dynamic Donalds team.
      </>
    ),
    body: "Your login details are emailed once admin approves your registration. Activate once, then sign in any time.",
  },
  forgot: {
    title: "Locked out? Back in two minutes",
    body: "Reset links are single-use, expire quickly and every reset is recorded in the audit log.",
  },
  setPassword: {
    title: "Keep every account secure",
    body: "Strong passwords, lockout after repeated failures and a permanent log of every sign-in.",
  },
} satisfies Record<string, AsideContent>;

/** 403 and Session expired share this panel; the idle time comes from settings. */
export function accessAside(idleMinutes: number): AsideContent {
  return {
    title: "Each role sees only what it should",
    body: (
      <>
        Admin manages fees, approvals, courses and settings. Staff see their own classes. Sessions end after{" "}
        <strong className="font-semibold text-ink">{idleMinutes} minutes</strong> idle.
      </>
    ),
  };
}
