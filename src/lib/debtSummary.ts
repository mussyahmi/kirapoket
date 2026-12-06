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
      (a, b) => b.total - a.total || a.name.localeCompare(b.name),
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
