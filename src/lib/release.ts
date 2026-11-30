/**
 * How a raw app version maps onto What's new (/whats-new), so the admin page
 * names releases the same way the public page does.
 *
 * - Before 0.22.0, history is one entry per minor line: "0.13.3" → "0.13.x".
 * - From 0.22.0 on, one version per day: shown as is.
 * - Versions that were renumbered into a day's single version map to it
 *   (0.22.1 and 0.22.2 all shipped on 30 Nov 2026 and became 0.22.0).
 */
const MERGED: Record<string, string> = {
  "0.22.1": "0.22.0",
  "0.22.2": "0.22.0",
};

const parts = (v: string) => v.split(".").map((n) => parseInt(n, 10) || 0);

export function releaseLabel(version: string): string {
  const v = MERGED[version] ?? version;
  const [major, minor] = parts(v);
  if (major === 0 && minor < 22) return `${major}.${minor}.x`;
  return v;
}

/** Newest first. "0.13.x" sorts after every 0.13 patch, before 0.14. */
export function compareReleasesDesc(a: string, b: string): number {
  const num = (v: string) =>
    v.split(".").map((n) => (n === "x" ? Infinity : parseInt(n, 10) || 0));
  const pa = num(a);
  const pb = num(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x !== y) return y > x ? 1 : -1;
  }
  return 0;
}
