import type { Grade } from "./domain";

/**
 * Parent accounts. A parent signs in only through the Dynamic Donalds mobile app, never the web
 * portal. The webapp (approval screens), the backend (accounts, login, app API) and the mobile app
 * all import these names, so the wording and codes stay in one place.
 */

/** The account role of a parent. Parents are linked to their children through StudentParent. */
export const PARENT_ROLE = "PARENT" as const;

/** The name of the mobile app, as parents know it. */
export const PARENT_APP_NAME = "Dynamic Donalds app";

/** Messages for parents and admins. Safe to show as they are. */
export const PARENT_MESSAGES = {
  /** Shown on the web sign-in when a parent tries the portal (backend code WRONG_PORTAL, portal "app"). */
  signInInApp: `Parents sign in with the ${PARENT_APP_NAME}.`,
  /** Approval, when a new parent login was created and emailed. */
  loginDetailsSent: `Login details for the ${PARENT_APP_NAME} were sent to the parent's email.`,
  /** Approval, when the email already has a parent login and the child was linked to it. */
  childLinkedToExistingLogin: "The parent already has a login for the app. The child has been added to it.",
  /** Approval, when the email belongs to an admin or staff account, so no parent login is made. */
  emailUsedByPortalAccount: "This email belongs to an admin or staff account, so no parent login was made. Ask the parent for a different email address.",
  /** Approval, when the registration has no email address. */
  noEmailForLogin: "The registration has no email address, so no login for the app was made. Add the parent's email and approve again.",
  /** Approval, when the parent login was made but the email could not be sent. */
  loginEmailFailed: "The parent's login was made, but the email with the login details could not be sent. Check the email settings, then ask the parent to contact the centre.",
  /** Parent's in-app notification when a registration is approved. */
  registrationApprovedTitle: "Registration approved",
  registrationApprovedBody: (student: string) => `${student} is now enrolled. Welcome to Dynamic Donalds!`,
} as const;

/** How a registration approval handled the parent's login. Returned by the approve endpoint. */
export const PARENT_ACCOUNT_OUTCOMES = ["CREATED", "LINKED", "EMAIL_IN_USE", "NO_EMAIL", "EMAIL_FAILED"] as const;
export type ParentAccountOutcome = (typeof PARENT_ACCOUNT_OUTCOMES)[number];

/** Admin-facing message for each outcome. */
export const parentOutcomeMessage: Record<ParentAccountOutcome, string> = {
  CREATED: PARENT_MESSAGES.loginDetailsSent,
  LINKED: PARENT_MESSAGES.childLinkedToExistingLogin,
  EMAIL_IN_USE: PARENT_MESSAGES.emailUsedByPortalAccount,
  NO_EMAIL: PARENT_MESSAGES.noEmailForLogin,
  EMAIL_FAILED: PARENT_MESSAGES.loginEmailFailed,
};

/** A child as the parent app shows it. */
export type ParentChild = {
  id: string;
  code: string;
  name: string;
  grade: Grade;
  status: "ACTIVE" | "INACTIVE";
  fatherName: string | null;
  motherName: string | null;
  parentName: string | null;
  mobile: string;
  email: string | null;
  address: string | null;
  sessionType: "ONLINE" | "OFFLINE";
  learningMode: "GROUP" | "ONE_ON_ONE";
};

/** An in-app notification as the parent app receives it. */
export type ParentNotification = {
  id: string;
  studentId: string;
  category: string;
  title: string;
  body: string;
  actionLabel: string | null;
  href: string | null;
  urgent: boolean;
  readAt: string | null;
  createdAt: string;
};
