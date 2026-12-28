/**
 * What the Categories screen allows, and what it writes.
 *
 * These rules lived inside the web page. The phones edit categories too now,
 * so they sit here, held to `fixtures/money.json` (`categoryRules`) and ported
 * to `android/core` and `ios/KiraCore`: a phone save and a website save of the
 * same form write the same document, and all three refuse the same deletes.
 */

import type { Category } from "./types.ts";
import type { CycleRange } from "./cycle.ts";
import { countWeekdays, effectiveCatBudget } from "./budget.ts";

/** Made and used by the Debts flow, so they cannot be renamed, archived or deleted. */
export const PROTECTED_GROUPS = ["Debt Repayment", "Money Lent"];
/** Their items are created by the Debts flow, so manual Add item is not offered. */
export const AUTO_ITEM_GROUPS = ["Money Lent"];

export type CategoryActions = {
  addItem: boolean;
  rename: boolean;
  archive: boolean;
  delete: boolean;
};

export function categoryActions(c: Category): CategoryActions {
  if (c.level === 1) return { addItem: false, rename: false, archive: false, delete: false };
  if (c.level === 2) {
    const open = !PROTECTED_GROUPS.includes(c.name);
    return { addItem: !AUTO_ITEM_GROUPS.includes(c.name), rename: open, archive: open, delete: open };
  }
  return { addItem: false, rename: true, archive: true, delete: true };
}

/**
 * Why `target` cannot be deleted, in the words the delete sheet shows, or
 * null when it can. `linkedTxCount` is every transaction on the item, all
 * time, counted on the server: a loaded list misses older ones.
 */
export function deleteBlockReason(
  target: Category,
  categories: Category[],
  linkedTxCount: number,
): string | null {
  if (target.level === 2 && PROTECTED_GROUPS.includes(target.name))
    return "This is a system category and cannot be deleted.";
  if (target.level === 2) {
    const n = categories.filter((c) => c.level === 3 && c.parentId === target.id).length;
    if (n > 0)
      return `This subcategory has ${n} item${n > 1 ? "s" : ""} inside it. Delete all items first.`;
  }
  if (target.level === 3 && linkedTxCount > 0)
    return `${linkedTxCount} transaction${linkedTxCount > 1 ? "s are" : " is"} linked to this item. Reassign or delete them first.`;
  return null;
}

/**
 * The budget subtotal beside each group (level 2) and each root (level 1),
 * keyed by id. A group adds up its items that are not archived; a root adds
 * up its groups that are not archived.
 */
export function categorySubtotals(categories: Category[], range: CycleRange): Record<string, number> {
  const out: Record<string, number> = {};
  for (const g of categories.filter((c) => c.level === 2)) {
    out[g.id] = categories
      .filter((c) => c.level === 3 && c.parentId === g.id && !c.archived)
      .reduce((sum, c) => sum + effectiveCatBudget(c, range), 0);
  }
  for (const r of categories.filter((c) => c.level === 1)) {
    out[r.id] = categories
      .filter((c) => c.level === 2 && c.parentId === r.id && !c.archived)
      .reduce((sum, c) => sum + (out[c.id] ?? 0), 0);
  }
  return out;
}

export type CategoryForm = {
  name: string;
  budgetType: "cycle" | "daily";
  budget: string;
  budgetWeekdays: number[];
  dueDay: string;
  note: string;
  links: string[];
  color: string;
};

/** A typed amount, or NaN. Strict, so "12,50" is refused rather than read as 12. */
const amountOf = (s: string): number => {
  const t = s.trim();
  return t === "" ? NaN : Number(t);
};

/** The first thing wrong with the form, in the website's words, or null. */
export function validateCategoryForm(form: CategoryForm): string | null {
  if (!form.name.trim()) return "Category name is required.";
  if (form.budget.trim()) {
    const b = amountOf(form.budget);
    if (!Number.isFinite(b) || b < 0) return "Please enter a valid budget amount.";
  }
  if (form.dueDay.trim()) {
    const d = amountOf(form.dueDay);
    if (!Number.isInteger(d) || d < 1 || d > 31) return "Due day must be a day of the month, 1 to 31.";
  }
  if (form.budget.trim() && form.budgetType === "daily" && form.budgetWeekdays.length === 0)
    return "Pick at least one day for this budget.";
  return null;
}

/**
 * The fields an edit writes. `null` means delete the field: a budget, due
 * day, note or link list the user cleared must go, not linger.
 */
export function categoryEditFields(form: CategoryForm, range: CycleRange): Record<string, unknown> {
  const hasBudget = form.budget.trim() !== "";
  const daily = hasBudget && form.budgetType === "daily";
  const weekdays = daily ? [...form.budgetWeekdays].sort((a, b) => a - b) : null;
  const links = form.links.map((l) => l.trim()).filter((l) => l);
  return {
    name: form.name.trim(),
    budget: hasBudget ? amountOf(form.budget) : null,
    budgetType: hasBudget ? form.budgetType : null,
    // Still written so older app versions, which read only a day count, show
    // this cycle's total; current code recounts from budgetWeekdays.
    budgetDays: weekdays ? countWeekdays(weekdays, range) : null,
    budgetWeekdays: weekdays,
    // Legacy picked dates are superseded by weekdays; cleared on every save.
    budgetSelectedDates: null,
    dueDay: form.dueDay.trim() ? amountOf(form.dueDay) : null,
    note: form.note.trim() || null,
    links: links.length > 0 ? links : null,
    color: form.color.trim() || null,
  };
}

/** The document a new category is created with: no empty fields at all. */
export function categoryCreateFields(
  form: CategoryForm,
  ctx: { level: 1 | 2 | 3; parentId: string | null; type?: string },
  range: CycleRange,
): Record<string, unknown> {
  const edit = categoryEditFields(form, range);
  const out: Record<string, unknown> = { name: edit.name, level: ctx.level, parentId: ctx.parentId };
  if (ctx.type !== undefined) out.type = ctx.type;
  for (const [k, v] of Object.entries(edit)) if (k !== "name" && v !== null) out[k] = v;
  return out;
}
