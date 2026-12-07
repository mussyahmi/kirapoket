/**
 * The top of Debts, answering "how much do I still owe, and to whom?"
 * (DESIGN.md). What you owe leads; what you're owed supports it. Owing
 * nothing, what you're owed leads instead.
 */

type Direction = "i_owe" | "they_owe";

export type DebtSide = {
  direction: Direction;
  /** What is still outstanding, in RM. */
  total: number;
  /** "to Aiman", "to Aiman and Bob", "by Hafiz and 2 others". */
  people: string;
};

export function debtSummary(
  debts: { personName: string; direction: Direction; amount: number; settled: boolean }[],
): { lead: DebtSide; other: DebtSide | null } | null {
  const side = (direction: Direction): DebtSide | null => {
    // One person, however many debts: keyed as the list groups them.
    const byPerson = new Map<string, { name: string; total: number }>();
    for (const d of debts) {
      if (d.settled || d.direction !== direction || d.amount <= 0) continue;
      const key = d.personName.trim().toLowerCase();
      const p = byPerson.get(key) ?? { name: d.personName.trim(), total: 0 };
      p.total += d.amount;
      byPerson.set(key, p);
    }
    if (byPerson.size === 0) return null;
    const people = [...byPerson.values()].sort(
      (a, b) => b.total - a.total || cmp(a.name, b.name),
    );
    const total = people.reduce((s, p) => s + p.total, 0);
    const word = direction === "i_owe" ? "to" : "by";
    const names =
      people.length === 1
        ? people[0].name
        : people.length === 2
          ? `${people[0].name} and ${people[1].name}`
          : `${people[0].name} and ${people.length - 1} others`;
    return { direction, total, people: `${word} ${names}` };
  };

  const owe = side("i_owe");
  const owed = side("they_owe");
  if (owe) return { lead: owe, other: owed };
  if (owed) return { lead: owed, other: null };
  return null;
}

export type DebtGroup<T> = {
  /** The person, lowercased and trimmed: one group however it is typed. */
  key: string;
  /** As the newest of their debts spells it. */
  displayName: string;
  /** Newest first, by the date the debt was made. */
  debts: T[];
};

/**
 * Debts, one group per person, the way the Debts list shows them.
 * Unsettled: each person's debts newest first, people by their newest debt.
 * Settled: people by the day they last settled (`settledDate`, or the debt's
 * own date on old rows without one). Ties keep the order given.
 */
export function groupDebts<
  T extends { personName: string; date: string; settled: boolean; settledDate?: string | null },
>(debts: T[], settled: boolean): DebtGroup<T>[] {
  const chosen = debts
    .filter((d) => d.settled === settled)
    .sort((a, b) => cmp(b.date, a.date));
  const map = new Map<string, T[]>();
  for (const d of chosen) {
    const key = d.personName.trim().toLowerCase();
    map.set(key, [...(map.get(key) ?? []), d]);
  }
  const latest = (g: T[]) =>
    settled
      ? g.map((d) => d.settledDate ?? d.date).sort((a, b) => cmp(b, a))[0]
      : g[0].date;
  return [...map.entries()]
    .map(([key, g]) => ({ key, displayName: g[0].personName, debts: g, latest: latest(g) }))
    .sort((a, b) => cmp(b.latest, a.latest))
    .map(({ key, displayName, debts }) => ({ key, displayName, debts }));
}

/**
 * Plain code-unit order, not localeCompare: Kotlin and Swift compare strings
 * the same way, so the three clients agree on every tie (fixtures/balance.json).
 */
function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Payments left on an instalment debt, derived from what is still owing so it
 * can never disagree with the balance. RM2,121 at RM707 a month reads 3. The
 * 0.005 keeps a sen of rounding (RM1,414.01 at RM707) from adding a payment.
 */
export function paymentsLeft(debt: { amount: number; installmentAmount?: number | null }): number | null {
  return debt.installmentAmount && debt.installmentAmount > 0
    ? Math.ceil(debt.amount / debt.installmentAmount - 0.005)
    : null;
}
