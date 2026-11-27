/**
 * Build-time switches for features that can be taken offline without a code
 * rewrite. A constant rather than a Firestore flag on purpose: turning a
 * feature off should not depend on the thing being turned off still working,
 * and a value read at runtime is one more round trip that can fail.
 */

/**
 * The AI assistant. Off while the Cloud Function is down: billing on the
 * Firebase project is disabled, so `/api/chat` cannot run, and a chat box
 * that accepts a question and returns an error is worse than no chat box.
 *
 * Off for the admin too. Keeping a private door open means the one person who
 * could notice the feature is broken is the only person who never sees it
 * broken.
 *
 * Turning this back on needs nothing else: the per-user `assistantAccess`
 * grants are untouched and resume exactly as they were.
 */
export const ASSISTANT_ENABLED = false;
