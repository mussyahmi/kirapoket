import assert from "node:assert/strict";
import { test } from "node:test";
import { accountProfile } from "./accountProfile.ts";

const google = (displayName: string | null, photoURL: string | null) => ({
  providerId: "google.com",
  displayName,
  photoURL,
});

test("the latest Google name and photo beat the copy made at sign-up", () => {
  const p = accountProfile(
    { displayName: "Old", photoURL: "old.jpg", email: "a@b.c", providerData: [google("New", "new.jpg")] },
    null,
  );
  assert.deepEqual(p, { name: "New", photo: "new.jpg", initial: "N" });
});

test("a name set in Settings and an uploaded photo beat Google", () => {
  const p = accountProfile(
    { displayName: "G", photoURL: "g.jpg", email: "a@b.c", providerData: [google("G", "g.jpg")] },
    { displayName: "Mine", customPhotoURL: "mine.jpg" },
  );
  assert.deepEqual(p, { name: "Mine", photo: "mine.jpg", initial: "M" });
});

test("no name falls back to the email's initial, no photo to null", () => {
  const p = accountProfile({ displayName: "", photoURL: null, email: " zed@x.y", providerData: [] }, null);
  assert.deepEqual(p, { name: null, photo: null, initial: "Z" });
});
