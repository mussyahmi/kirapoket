/**
 * What a failed save tells the user. "Check your connection" only when the
 * connection is the likely cause; otherwise the user would go hunting for a
 * network problem that isn't there, as they did when a debt edit was refused
 * for an empty Monthly instalment.
 */

const NETWORK_CODES = new Set([
  "unavailable",
  "deadline-exceeded",
  "auth/network-request-failed",
]);

function looksLikeNetwork(err: unknown): boolean {
  if (err instanceof TypeError && /fetch|network/i.test(err.message))
    return true;
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === "string" && NETWORK_CODES.has(code);
}

/** `lead` says what failed, e.g. "Couldn't save the debt. Nothing was changed." */
export function saveFailedMessage(err: unknown, lead: string): string {
  return looksLikeNetwork(err)
    ? `${lead} Check your connection and try again.`
    : `${lead} Please try again.`;
}

/**
 * The message for the toast, with the real reason kept in the browser console
 * so the next "it won't save" can be traced in one look instead of guessed.
 */
export function saveFailed(err: unknown, lead: string): string {
  console.error(`[save failed] ${lead}`, err);
  return saveFailedMessage(err, lead);
}
