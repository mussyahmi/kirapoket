/**
 * Firestore rejects `undefined` anywhere in a write: top level, inside a map,
 * inside an array. A form field the user leaves empty arrives as undefined, so
 * every write goes through these two helpers. Twice a hand-written field list
 * fell behind a new optional field (Due day on categories, Monthly instalment
 * on debts) and every save that left the box empty failed.
 *
 *   npm test
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { forCreate, forUpdate } from "./writePayload.ts";

const DEL = Symbol("deleteField");
const del = () => DEL;

test("forUpdate: a cleared top-level field is deleted, not sent as undefined", () => {
  const out = forUpdate({ amount: 50, installmentAmount: undefined }, del);
  assert.deepEqual(out, { amount: 50, installmentAmount: DEL });
});

test("forUpdate: falsy values that are real values are kept", () => {
  const out = forUpdate({ a: 0, b: false, c: "", d: null }, del);
  assert.deepEqual(out, { a: 0, b: false, c: "", d: null });
});

test("forUpdate: a key that is absent stays absent (left untouched)", () => {
  assert.deepEqual(forUpdate({ amount: 50 }, del), { amount: 50 });
});

test("forUpdate: undefined inside a map or an array is dropped", () => {
  const out = forUpdate(
    {
      cycleStarts: { "2026-12": "2026-11-28", "2027-01": undefined },
      forecastIncomeItems: [{ id: "1", label: "Bonus", note: undefined }],
    },
    del,
  );
  assert.deepEqual(out, {
    cycleStarts: { "2026-12": "2026-11-28" },
    forecastIncomeItems: [{ id: "1", label: "Bonus" }],
  });
});

test("forCreate: undefined fields are left out at every depth", () => {
  const out = forCreate({
    personName: "Ali",
    note: undefined,
    items: [{ a: 1, b: undefined }],
  });
  assert.deepEqual(out, { personName: "Ali", items: [{ a: 1 }] });
  assert.ok(!("note" in out));
});

test("class instances (Timestamp, FieldValue) pass through untouched", () => {
  class Stamp {
    seconds: number;
    extra: number | undefined = undefined;
    constructor(seconds: number) {
      this.seconds = seconds;
    }
  }
  const s = new Stamp(1);
  const out = forCreate({ createdAt: s });
  assert.equal(out.createdAt, s);
});
