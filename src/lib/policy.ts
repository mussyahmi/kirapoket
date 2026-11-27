/**
 * The privacy policy's effective date, in one place so the page and the
 * in-app notice cannot drift apart. Bump it whenever the policy changes in a
 * way a user would want to know about, and write a line for `PRIVACY_SUMMARY`
 * saying what changed. A date bumped without a summary tells someone their
 * policy changed and leaves them to go and find out how.
 */
export const PRIVACY_EFFECTIVE = "2026-11-27";

/** One sentence on what changed, shown on the notice card. */
export const PRIVACY_SUMMARY =
  "We have spelled out who can see your data, and your assistant conversations are now readable only by you, enforced by the database rather than promised.";
