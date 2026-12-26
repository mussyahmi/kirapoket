/**
 * Shapes a payload for a Firestore write. Firestore rejects `undefined`
 * anywhere in a write (top level, inside a map, inside an array), and a form
 * field the user leaves empty arrives as undefined. Twice a hand-written list
 * of optional fields fell behind a new one and every save that left that box
 * empty failed, so the payload decides, not a list.
 *
 * Every write in `firestore.ts` goes through one of these; the lint rule in
 * `eslint.config.mjs` refuses a write that doesn't. Pure, so `npm test` covers
 * it without Firebase: `forUpdate` takes the delete sentinel as an argument.
 */

function isPlainObject(v: unknown): v is Record<string, unknown> {
  if (v === null || typeof v !== "object") return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

/** Drops undefined inside maps and arrays; leaves class instances alone. */
function clean(v: unknown): unknown {
  if (Array.isArray(v)) {
    return v.filter((x) => x !== undefined).map(clean);
  }
  if (isPlainObject(v)) {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) {
      if (x !== undefined) out[k] = clean(x);
    }
    return out;
  }
  return v;
}

/** A new document: fields left empty are left out. */
export function forCreate(data: object): Record<string, unknown> {
  return clean(data) as Record<string, unknown>;
}

/**
 * An edit (`updateDoc`, or `setDoc` with merge): a top-level field set to
 * undefined is cleared with `del()` (pass `deleteField`). To leave a field
 * untouched, omit the key. Below the top level undefined is dropped, since
 * Firestore allows no delete sentinel inside an array.
 */
export function forUpdate(
  data: object,
  del: () => unknown,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    out[k] = v === undefined ? del() : clean(v);
  }
  return out;
}
