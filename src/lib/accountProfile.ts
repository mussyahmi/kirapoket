/**
 * The name, photo and initial the header and account menu show, as
 * MariSolat's `profilAkaun`. Firebase copies the Google name and photo once,
 * when the account is created; the Google provider entry is refreshed at
 * every sign-in, so a changed Google photo only shows through it. A name set
 * in Settings and a photo uploaded there still win, as Settings shows them.
 */
export interface AuthUserLike {
  displayName: string | null;
  photoURL: string | null;
  email: string | null;
  providerData: { providerId: string; displayName: string | null; photoURL: string | null }[];
}

export interface ProfileLike {
  displayName?: string | null;
  customPhotoURL?: string | null;
}

export function accountProfile(
  user: AuthUserLike,
  profile: ProfileLike | null,
): { name: string | null; photo: string | null; initial: string | null } {
  const google = user.providerData.find((p) => p.providerId === "google.com");
  const name =
    profile?.displayName?.trim() ||
    google?.displayName?.trim() ||
    user.displayName?.trim() ||
    null;
  const photo = profile?.customPhotoURL || google?.photoURL || user.photoURL || null;
  const initial = (name ?? user.email ?? "").trim().charAt(0).toUpperCase() || null;
  return { name, photo, initial };
}
