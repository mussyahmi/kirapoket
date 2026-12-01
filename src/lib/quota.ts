/**
 * Firestore refusing to read, and what to tell people while it does.
 *
 * `resource-exhausted` covers both a burst rate limit, which clears in
 * seconds, and the daily document allowance, which does not. They cannot be
 * told apart from the error, so this promises no hour: an earlier version
 * said "back by about 4pm", which would have been wrong every time the cause
 * was a burst, and the first time it fired that is exactly what it was.
 *
 * What it does instead is say the one thing that is true either way and that
 * a blank screen in a money app badly needs said: nothing is gone. The flag
 * clears itself the moment any read succeeds.
 */

type Listener = () => void;

let exhausted = false;
const listeners = new Set<Listener>();

/**
 * Records a failed Firestore call. Anything other than `resource-exhausted`
 * is ignored, so an ordinary offline blip never raises the banner.
 */
export function noteFirestoreError(err: unknown): void {
  const e = err as { code?: string; message?: string } | null;
  // Matched two ways on purpose. `resource-exhausted` is the documented
  // code, but getting this wrong means the banner never appears and the
  // whole thing is dead weight, so the message the SDK actually printed on
  // 1 Dec 2026 is accepted as well.
  const hit =
    e?.code === "resource-exhausted" ||
    /quota exceeded/i.test(e?.message ?? "");
  if (!hit) return;
  if (exhausted) return;
  exhausted = true;
  listeners.forEach((l) => l());
}

/** Clears the flag once a read succeeds again. */
export function noteFirestoreSuccess(): void {
  if (!exhausted) return;
  exhausted = false;
  listeners.forEach((l) => l());
}

export const quotaStore = {
  subscribe(onChange: Listener) {
    listeners.add(onChange);
    return () => listeners.delete(onChange);
  },
  get: () => exhausted,
};

/**
 * The instant the daily allowance resets: midnight in US Pacific, which is
 * where Google counts the day. Only meaningful if the daily cap is what was
 * hit, which the error does not say, so nothing user-facing uses this yet.
 */
export function nextQuotaReset(now: Date = new Date()): Date {
  const offsetName =
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Los_Angeles",
      timeZoneName: "shortOffset",
    })
      .formatToParts(now)
      .find((p) => p.type === "timeZoneName")?.value ?? "GMT-8";
  const hours = parseInt(offsetName.replace("GMT", ""), 10) || -8;
  // Shift into Pacific wall-clock, roll to the next midnight, shift back.
  const pacific = new Date(now.getTime() + hours * 3_600_000);
  pacific.setUTCHours(24, 0, 0, 0);
  return new Date(pacific.getTime() - hours * 3_600_000);
}
