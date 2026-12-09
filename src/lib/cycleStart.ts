/**
 * What saving a cycle's start date should do, on Home's "Cycle start"
 * banner. `recorded` is the start saved for this cycle (undefined when none
 * is), `key` the usual start from the salary day, `date` the one picked
 * (null for "back to the usual date").
 *
 * - "record": save it without asking. Confirming the usual date when none is
 *   recorded moves no boundary and no transaction, so a "move the cycle
 *   start?" question would be nonsense; it was once skipped as "no change"
 *   instead, so the banner said "not recorded" for good.
 * - "confirm": the boundary moves; ask first, saying what changes cycle.
 * - "none": already as picked.
 */
export function startChangeAction(
  recorded: string | undefined,
  key: string,
  date: string | null,
): "record" | "confirm" | "none" {
  if (recorded === undefined) {
    if (date === null) return "none";
    return date === key ? "record" : "confirm";
  }
  return date === recorded ? "none" : "confirm";
}
