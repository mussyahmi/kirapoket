"use client";

import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useCallback,
  useMemo,
} from "react";
import type {
  Account,
  Category,
  Transaction,
  UserProfile,
  Debt,
  Partnership,
} from "@/lib/types";
import {
  getAccounts,
  claimDefaultAccountSeed,
  addAccount,
  updateAccount,
  deleteAccount,
  reorderAccounts,
  getCategories,
  addCategory,
  updateCategory,
  deleteCategory,
  reorderCategories,
  getTransactions,
  addTransaction,
  updateTransaction,
  deleteTransaction,
  getDebts,
  addDebt,
  updateDebt,
  deleteDebt,
  getUserProfile,
  updateUserProfile,
  ensureDefaultCategories,
  applySeedV2,
  applySeedV3,
  logActivity,
  sendPartnerInvite,
  getPartnershipForInviter,
  getPartnershipForInvitee,
  acceptPartnership,
  declinePartnership,
  stopPartnership,
  getPartnerDeclinedNotification,
  clearPartnerDeclinedFlag,
  updatePartnershipName,
} from "@/lib/firestore";
import { Timestamp } from "firebase/firestore";
import { useAuth } from "./AuthContext";
import { ADMIN_UID } from "@/lib/admin";
import { noteFirestoreError } from "@/lib/quota";

export { ADMIN_UID };

const round2 = (n: number) => Math.round(n * 100) / 100;

function sortTransactions(txs: Transaction[]): Transaction[] {
  return [...txs].sort((a, b) => {
    const dateCompare = b.date.localeCompare(a.date);
    if (dateCompare !== 0) return dateCompare;
    const aTime = a.time ?? "00:00";
    const bTime = b.time ?? "00:00";
    return bTime.localeCompare(aTime);
  });
}

interface AppContextValue {
  accounts: Account[];
  /** Accounts minus archived ones — use for pickers, lists and balance totals. */
  activeAccounts: Account[];
  categories: Category[];
  /**
   * Categories minus archived ones, and minus the children of an archived
   * group. Use for the picker, the budget list, due dates and anything else
   * that decides what happens next. `categories` stays whole so a past
   * transaction can still be named.
   */
  activeCategories: Category[];
  transactions: Transaction[];
  userProfile: UserProfile | null;
  ownProfile: UserProfile | null;
  loadingAccounts: boolean;
  loadingCategories: boolean;
  loadingTransactions: boolean;
  loadingProfile: boolean;
  loadError: {
    accounts: boolean;
    categories: boolean;
    transactions: boolean;
    debts: boolean;
    profile: boolean;
  };
  isImpersonating: boolean;
  impersonate: (uid: string) => void;
  stopImpersonating: () => void;

  // Accounts
  refreshAccounts: () => Promise<void>;
  createAccount: (
    data: Omit<Account, "id" | "userId" | "createdAt">,
  ) => Promise<Account>;
  editAccount: (
    id: string,
    data: Partial<Omit<Account, "id" | "userId" | "createdAt">>,
  ) => Promise<void>;
  removeAccount: (id: string) => Promise<void>;
  setAccountArchived: (id: string, archived: boolean) => Promise<void>;
  reorderAccounts: (ids: string[]) => Promise<void>;

  // Categories
  refreshCategories: () => Promise<void>;
  createCategory: (data: Omit<Category, "id" | "userId">) => Promise<Category>;
  editCategory: (
    id: string,
    data: Partial<Omit<Category, "id" | "userId">>,
  ) => Promise<void>;
  removeCategory: (id: string) => Promise<void>;
  reorderCategoryItems: (ids: string[]) => Promise<void>;
  setCategoryArchived: (id: string, archived: boolean) => Promise<void>;

  // Transactions
  refreshTransactions: () => Promise<void>;
  createTransaction: (
    data: Omit<Transaction, "id" | "userId" | "createdAt">,
  ) => Promise<Transaction>;
  editTransaction: (
    id: string,
    data: Partial<Omit<Transaction, "id" | "userId" | "createdAt">>,
  ) => Promise<void>;
  removeTransaction: (id: string) => Promise<void>;

  // Debts
  debts: Debt[];
  loadingDebts: boolean;
  refreshDebts: () => Promise<void>;
  createDebt: (
    data: Omit<Debt, "id" | "userId" | "createdAt">,
  ) => Promise<Debt>;
  editDebt: (
    id: string,
    data: Partial<Omit<Debt, "id" | "userId" | "createdAt">>,
  ) => Promise<void>;
  removeDebt: (id: string) => Promise<void>;

  // Profile
  refreshProfile: () => Promise<void>;
  saveUserProfile: (data: Partial<UserProfile>) => Promise<void>;

  // Refresh every entity at once (used by pull-to-refresh)
  refreshAll: () => Promise<void>;

  // Partnership
  partnership: Partnership | null;
  pendingInvite: Partnership | null; // incoming invite awaiting acceptance
  isViewingPartner: boolean;
  invitePartner: (inviteeEmail: string) => Promise<void>;
  acceptInvite: () => Promise<void>;
  declineInvite: () => Promise<void>;
  pausePartnerView: () => void;
  resumePartnerView: () => void;
  terminatePartnership: () => Promise<void>;
  cancelInvite: () => Promise<void>;
  partnerDeclinedAlert: boolean;
  clearPartnerDeclinedAlert: () => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

// Firestore does not fail fast: with a dead connection getDocs retries
// indefinitely rather than rejecting, so a stalled read never reached the catch
// blocks below — loading stayed true forever and the user sat on skeletons with
// no error and no retry. iOS makes this routine, because Safari kills the
// connection of a suspended PWA. A deadline turns the hang into a normal
// failure, which the existing LoadError + retry UI already handles.
const READ_TIMEOUT_MS = 12_000;

function withDeadline<T>(work: Promise<T>, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Timed out loading ${what}`)),
      READ_TIMEOUT_MS,
    );
    work.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading } = useAuth();

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [ownProfile, setOwnProfile] = useState<UserProfile | null>(null);

  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [loadingCategories, setLoadingCategories] = useState(true);
  const [loadingTransactions, setLoadingTransactions] = useState(true);
  const [loadingDebts, setLoadingDebts] = useState(true);
  const [loadError, setLoadError] = useState({
    accounts: false,
    categories: false,
    transactions: false,
    debts: false,
    profile: false,
  });
  const [partnerDeclinedAlert, setPartnerDeclinedAlert] = useState(false);
  const [loadingProfile, setLoadingProfile] = useState(true);

  const [impersonatedUid, setImpersonatedUid] = useState<string | null>(() => {
    if (typeof window !== "undefined")
      return sessionStorage.getItem("impersonatedUid");
    return null;
  });
  const [viewingPartnerUid, setViewingPartnerUid] = useState<string | null>(
    null,
  );
  const partnerViewPaused = useRef(
    typeof window !== "undefined" &&
      localStorage.getItem("partnerViewPaused") === "1",
  );
  const uid = viewingPartnerUid ?? impersonatedUid ?? user?.uid;

  const impersonate = useCallback((targetUid: string) => {
    sessionStorage.setItem("impersonatedUid", targetUid);
    setImpersonatedUid(targetUid);
  }, []);
  const stopImpersonating = useCallback(() => {
    sessionStorage.removeItem("impersonatedUid");
    setImpersonatedUid(null);
  }, []);
  const isImpersonating = impersonatedUid !== null;

  // ── Partnership ───────────────────────────────────────────────────────────
  const [partnership, setPartnership] = useState<Partnership | null>(null);
  const [pendingInvite, setPendingInvite] = useState<Partnership | null>(null);
  const isViewingPartner = viewingPartnerUid !== null;

  const refreshPartnership = useCallback(
    async (currentUser: { uid: string; email: string | null }) => {
      // Check if we are the inviter
      const asInviter = await getPartnershipForInviter(currentUser.uid);
      if (asInviter) {
        setPartnership(asInviter);
        if (
          asInviter.status === "active" &&
          asInviter.inviteeUid &&
          !partnerViewPaused.current
        ) {
          setViewingPartnerUid(asInviter.inviteeUid);
        }
        return;
      }
      // Check if we are the invitee
      if (currentUser.email) {
        const asInvitee = await getPartnershipForInvitee(currentUser.email);
        if (asInvitee) {
          if (asInvitee.status === "pending") {
            setPendingInvite(asInvitee);
          } else if (asInvitee.status === "active") {
            setPartnership(asInvitee);
            if (!partnerViewPaused.current)
              setViewingPartnerUid(asInvitee.inviterUid);
          }
        }
      }
    },
    [],
  );

  const invitePartner = useCallback(
    async (inviteeEmail: string) => {
      if (!user) throw new Error("Not authenticated");
      const p = await sendPartnerInvite(
        user.uid,
        user.email ?? "",
        userProfile?.displayName ?? user.displayName,
        inviteeEmail,
      );
      setPartnership(p);
      void logActivity(
        user.uid,
        "partner_invite",
        `Invited partner ${inviteeEmail}`,
      );
    },
    [user, userProfile],
  );

  const acceptInvite = useCallback(async () => {
    if (!user || !pendingInvite) return;
    const inviteeName =
      userProfile?.displayName ?? user.displayName ?? undefined;
    await acceptPartnership(pendingInvite.id, user.uid, inviteeName);
    const updated = {
      ...pendingInvite,
      status: "active" as const,
      inviteeUid: user.uid,
      inviteeName,
    };
    setPartnership(updated);
    setPendingInvite(null);
    setViewingPartnerUid(pendingInvite.inviterUid);
    void logActivity(
      user.uid,
      "partner_accept",
      `Accepted partner invite from ${pendingInvite.inviterEmail}`,
    );
  }, [user, userProfile, pendingInvite]);

  const declineInvite = useCallback(async () => {
    if (!pendingInvite || !user) return;
    await declinePartnership(pendingInvite.id);
    setPendingInvite(null);
    void logActivity(
      user.uid,
      "partner_decline",
      `Declined partner invite from ${pendingInvite.inviterEmail}`,
    );
  }, [pendingInvite, user]);

  const pausePartnerView = useCallback(() => {
    partnerViewPaused.current = true;
    localStorage.setItem("partnerViewPaused", "1");
    setViewingPartnerUid(null);
  }, []);

  const resumePartnerView = useCallback(() => {
    if (!partnership) return;
    const partnerUid =
      partnership.inviterUid === user?.uid
        ? partnership.inviteeUid
        : partnership.inviterUid;
    if (partnerUid) {
      partnerViewPaused.current = false;
      localStorage.removeItem("partnerViewPaused");
      setViewingPartnerUid(partnerUid);
    }
  }, [partnership, user]);

  const terminatePartnership = useCallback(async () => {
    if (!partnership || !user) return;
    await stopPartnership(partnership.id, user.uid);
    partnerViewPaused.current = false;
    localStorage.removeItem("partnerViewPaused");
    setPartnership(null);
    setViewingPartnerUid(null);
    const partnerEmail =
      partnership.inviterUid === user.uid
        ? partnership.inviteeEmail
        : partnership.inviterEmail;
    void logActivity(
      user.uid,
      "partner_disconnect",
      `Disconnected from partner ${partnerEmail}`,
    );
  }, [partnership, user]);

  const cancelInvite = useCallback(async () => {
    if (!partnership || !user) return;
    await stopPartnership(partnership.id, user.uid);
    void logActivity(
      user.uid,
      "partner_cancel",
      `Cancelled partner invite to ${partnership.inviteeEmail}`,
    );
    setPartnership(null);
  }, [partnership, user]);

  const refreshProfile = useCallback(async () => {
    if (!uid) return;
    setLoadingProfile(true);
    try {
      const profile = await withDeadline(getUserProfile(uid), "your profile");
      if (profile) {
        setUserProfile(profile);
        if (!impersonatedUid && !viewingPartnerUid) setOwnProfile(profile);
        // Update lastLogin and photoURL for the real user only (not when viewing as someone else)
        if (!impersonatedUid && !viewingPartnerUid) {
          getPartnerDeclinedNotification(uid).then((declined) => {
            if (declined) {
              setPartnerDeclinedAlert(true);
              clearPartnerDeclinedFlag(uid);
            }
          });
          updateUserProfile(uid, {
            lastLogin: Timestamp.now(),
            photoURL: user?.photoURL ?? null,
            lastAppVersion: process.env.NEXT_PUBLIC_APP_VERSION ?? undefined,
          });
          // Re-seed if a previous seeding attempt was incomplete or never flagged as done
          if (!profile.categoriesSeeded) {
            await ensureDefaultCategories(uid);
            await updateUserProfile(uid, {
              categoriesSeeded: true,
              categoriesSeedVersion: 3,
            });
            const seeded = await getCategories(uid);
            setCategories(seeded);
          } else {
            const seedVersion = profile.categoriesSeedVersion ?? 1;
            let needsRefresh = false;
            if (seedVersion < 2) {
              await applySeedV2(uid);
              needsRefresh = true;
            }
            if (seedVersion < 3) {
              await applySeedV3(uid);
              needsRefresh = true;
            }
            if (needsRefresh) {
              await updateUserProfile(uid, { categoriesSeedVersion: 3 });
              const refreshed = await getCategories(uid);
              setCategories(refreshed);
            }
          }
        }
      } else if (!impersonatedUid && !viewingPartnerUid) {
        // Bootstrap profile only for the real user, not impersonated targets
        const bootstrapped: UserProfile = {
          uid,
          email: user?.email ?? null,
          displayName: user?.displayName ?? null,
          photoURL: user?.photoURL ?? null,
          salaryDay: null,
          createdAt: Timestamp.now(),
          lastLogin: Timestamp.now(),
        };
        await updateUserProfile(uid, bootstrapped);
        // The one event everyone gets. Without it, someone who signs up and
        // stops leaves nothing in the log, and the admin funnel cannot tell
        // them apart from someone whose last action simply fell outside the
        // scan window.
        logActivity(uid, "signup", "Signed up").catch(noteFirestoreError);
        setUserProfile(bootstrapped);
        setOwnProfile(bootstrapped);
        await ensureDefaultCategories(uid);
        await updateUserProfile(uid, {
          categoriesSeeded: true,
          categoriesSeedVersion: 3,
        });
        const seeded = await getCategories(uid);
        setCategories(seeded);
      }
      setLoadError((e) => ({ ...e, profile: false }));
    } catch (err) {
      console.error("Failed to load profile", err);
      noteFirestoreError(err);
      setLoadError((e) => ({ ...e, profile: true }));
    } finally {
      setLoadingProfile(false);
    }
  }, [uid, user, impersonatedUid, viewingPartnerUid]);

  const sortAccounts = (data: Account[]) =>
    [...data].sort(
      (a, b) => (a.sortOrder ?? Infinity) - (b.sortOrder ?? Infinity),
    );

  // A swallowed read failure used to leave state as [] with loading false,
  // so the UI rendered the "you have nothing yet" empty state to a user whose
  // data simply failed to arrive. Track the failure and let pages say so.
  const refreshAccounts = useCallback(async () => {
    if (!uid) return;
    setLoadingAccounts(true);
    try {
      const data = await withDeadline(getAccounts(uid), "accounts");
      setAccounts(sortAccounts(data));
      setLoadError((e) => ({ ...e, accounts: false }));
    } catch (err) {
      console.error("Failed to load accounts", err);
      noteFirestoreError(err);
      setLoadError((e) => ({ ...e, accounts: true }));
    } finally {
      setLoadingAccounts(false);
    }
  }, [uid]);

  const refreshCategories = useCallback(async () => {
    if (!uid) return;
    setLoadingCategories(true);
    try {
      const data = await withDeadline(getCategories(uid), "categories");
      setCategories(data);
      setLoadError((e) => ({ ...e, categories: false }));
    } catch (err) {
      console.error("Failed to load categories", err);
      noteFirestoreError(err);
      setLoadError((e) => ({ ...e, categories: true }));
    } finally {
      setLoadingCategories(false);
    }
  }, [uid]);

  const refreshTransactions = useCallback(async () => {
    if (!uid) return;
    setLoadingTransactions(true);
    try {
      const data = await withDeadline(getTransactions(uid), "transactions");
      setTransactions(sortTransactions(data));
      setLoadError((e) => ({ ...e, transactions: false }));
    } catch (err) {
      console.error("Failed to load transactions", err);
      noteFirestoreError(err);
      setLoadError((e) => ({ ...e, transactions: true }));
    } finally {
      setLoadingTransactions(false);
    }
  }, [uid]);

  const refreshDebts = useCallback(async () => {
    if (!uid) return;
    setLoadingDebts(true);
    try {
      const data = await withDeadline(getDebts(uid), "debts");
      setDebts(data);
      setLoadError((e) => ({ ...e, debts: false }));
    } catch (err) {
      console.error("Failed to load debts", err);
      noteFirestoreError(err);
      setLoadError((e) => ({ ...e, debts: true }));
    } finally {
      setLoadingDebts(false);
    }
  }, [uid]);

  const refreshAll = useCallback(async () => {
    if (!uid) return;
    await Promise.all([
      refreshProfile(),
      refreshAccounts(),
      refreshCategories(),
      refreshTransactions(),
      refreshDebts(),
    ]);
  }, [
    uid,
    refreshProfile,
    refreshAccounts,
    refreshCategories,
    refreshTransactions,
    refreshDebts,
  ]);

  // iOS suspends a backgrounded PWA and drops the Firestore connection without
  // telling the client, so the first read after returning would hang until the
  // deadline. Refetching on resume gets ahead of that — and recovers the case
  // where data changed on another device while this one was asleep.
  const hiddenSince = useRef<number | null>(null);
  useEffect(() => {
    if (!uid) return;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenSince.current = Date.now();
        return;
      }
      // Every refresh is five Firestore reads, so a two-second app switch must
      // not trigger one. Only a background long enough for iOS to have actually
      // suspended the page is worth refetching for.
      const away = hiddenSince.current
        ? Date.now() - hiddenSince.current
        : Infinity;
      hiddenSince.current = null;
      if (away > 30_000) refreshAll();
    };
    // Reconnecting is always worth a refetch — that is the case where the
    // in-flight reads were the ones that stalled.
    const onOnline = () => refreshAll();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
    };
  }, [uid, refreshAll]);

  useEffect(() => {
    if (uid) {
      refreshProfile();
      refreshAccounts();
      refreshCategories();
      refreshTransactions();
      refreshDebts();
      if (user && !impersonatedUid) {
        refreshPartnership({ uid: user.uid, email: user.email });
      } else if (impersonatedUid) {
        setPartnership(null);
        setPendingInvite(null);
      }
    } else if (!authLoading) {
      setAccounts([]);
      setCategories([]);
      setTransactions([]);
      setDebts([]);
      setUserProfile(null);
      setPartnership(null);
      setPendingInvite(null);
      setViewingPartnerUid(null);
      setLoadingAccounts(false);
      setLoadingCategories(false);
      setLoadingTransactions(false);
      setLoadingDebts(false);
      setLoadingProfile(false);
    }
  }, [
    uid,
    authLoading,
    refreshProfile,
    refreshAccounts,
    refreshCategories,
    refreshTransactions,
    refreshDebts,
    refreshPartnership,
    user,
    impersonatedUid,
  ]);

  // Give brand-new users a starter"Cash" account so they aren't stopped at the
  //"add an account" setup wall — the single biggest onboarding drop-off. Runs
  // once per user (flagged on the profile) and never re-seeds after deletion.
  const seededDefaultAccountRef = useRef(false);
  useEffect(() => {
    if (impersonatedUid || viewingPartnerUid) return; // real user only
    if (!uid || !userProfile) return;
    if (loadingProfile || loadingAccounts) return; // wait for both to settle
    if (userProfile.defaultAccountSeeded) return; // already handled once

    const markSeeded = () => {
      updateUserProfile(uid, { defaultAccountSeeded: true });
      setUserProfile((p) => (p ? { ...p, defaultAccountSeeded: true } : p));
      setOwnProfile((p) => (p ? { ...p, defaultAccountSeeded: true } : p));
    };

    // Existing users who already have accounts: just flag, never seed
    if (accounts.length > 0) {
      markSeeded();
      return;
    }

    if (seededDefaultAccountRef.current) return;
    seededDefaultAccountRef.current = true;
    (async () => {
      try {
        // Atomically claim the one-time seed — only one session/tab wins, so
        // reloads or multiple tabs can't create duplicate Cash accounts.
        const won = await claimDefaultAccountSeed(uid);
        setUserProfile((p) => (p ? { ...p, defaultAccountSeeded: true } : p));
        setOwnProfile((p) => (p ? { ...p, defaultAccountSeeded: true } : p));

        // Re-check the server; only create if the user genuinely has no accounts
        // (another session may have already seeded, or local state was stale).
        const existing = await getAccounts(uid);
        if (!won || existing.length > 0) {
          setAccounts(sortAccounts(existing));
          return;
        }
        const account = await addAccount(uid, {
          name: "Cash",
          type: "cash",
          balance: 0,
          sortOrder: 0,
        });
        setAccounts((prev) => (prev.length ? prev : [account]));
      } catch {
        seededDefaultAccountRef.current = false; // allow a retry next load
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    uid,
    userProfile,
    accounts.length,
    loadingProfile,
    loadingAccounts,
    impersonatedUid,
    viewingPartnerUid,
  ]);

  useEffect(() => {
    if (!impersonatedUid || !userProfile) return;
    getPartnershipForInviter(impersonatedUid).then((asInviter) => {
      if (asInviter) {
        setPartnership(asInviter);
        return;
      }
      if (userProfile.email) {
        getPartnershipForInvitee(userProfile.email).then((asInvitee) => {
          if (asInvitee) setPartnership(asInvitee);
        });
      }
    });
  }, [impersonatedUid, userProfile]);

  // Returns"L1 > L2 > L3" for a given categoryId, or"" if not found
  const categoryPath = useCallback(
    (categoryId: string | undefined, cats: Category[]): string => {
      if (!categoryId) return "";
      const cat = cats.find((c) => c.id === categoryId);
      if (!cat) return "";
      if (cat.level === 1) return cat.name;
      const parent = cats.find((c) => c.id === cat.parentId);
      if (!parent) return cat.name;
      if (parent.level === 1) return `${parent.name} > ${cat.name}`;
      const grandparent = cats.find((c) => c.id === parent.parentId);
      return grandparent
        ? `${grandparent.name} > ${parent.name} > ${cat.name}`
        : `${parent.name} > ${cat.name}`;
    },
    [],
  );

  // ── Account CRUD ──────────────────────────────────────────────────────────

  // `accounts` stays the full list so a transaction pointing at an archived
  // account still resolves its name; everything user-facing uses this instead.
  const activeAccounts = useMemo(
    () => accounts.filter((a) => !a.archived),
    [accounts],
  );

  const createAccount = useCallback(
    async (data: Omit<Account, "id" | "userId" | "createdAt">) => {
      if (!uid) throw new Error("Not authenticated");
      const account = await addAccount(uid, data);
      setAccounts((prev) => [...prev, account]);
      void logActivity(uid, "account_add", `Added account"${data.name}"`);
      return account;
    },
    [uid],
  );

  const editAccount = useCallback(
    async (
      id: string,
      data: Partial<Omit<Account, "id" | "userId" | "createdAt">>,
    ) => {
      await updateAccount(id, data);
      setAccounts((prev) =>
        prev.map((a) => (a.id === id ? { ...a, ...data } : a)),
      );
    },
    [],
  );

  const removeAccount = useCallback(
    async (id: string) => {
      const acc = accounts.find((a) => a.id === id);
      await deleteAccount(id);
      setAccounts((prev) => prev.filter((a) => a.id !== id));
      if (acc && uid)
        void logActivity(uid, "account_delete", `Deleted account"${acc.name}"`);
    },
    [accounts, uid],
  );

  const setAccountArchived = useCallback(
    async (id: string, archived: boolean) => {
      const acc = accounts.find((a) => a.id === id);
      await updateAccount(id, { archived });
      setAccounts((prev) =>
        prev.map((a) => (a.id === id ? { ...a, archived } : a)),
      );
      if (acc && uid)
        void logActivity(
          uid,
          "account_archive",
          `${archived ? "Archived" : "Unarchived"} account "${acc.name}"`,
        );
    },
    [accounts, uid],
  );

  const reorderAccountItems = useCallback(async (ids: string[]) => {
    setAccounts((prev) => {
      const updated = prev.map((a) => {
        const idx = ids.indexOf(a.id);
        return idx !== -1 ? { ...a, sortOrder: idx } : a;
      });
      return [...updated].sort(
        (a, b) => (a.sortOrder ?? Infinity) - (b.sortOrder ?? Infinity),
      );
    });
    await reorderAccounts(ids);
  }, []);

  // ── Category CRUD ─────────────────────────────────────────────────────────

  /**
   * Archiving a level-2 group hides its level-3 items too. The items keep
   * their own flag, so unarchiving the group restores exactly the mix that
   * was there rather than waking up everything underneath it.
   */
  const activeCategories = useMemo(() => {
    const archivedParents = new Set(
      categories.filter((c) => c.archived).map((c) => c.id),
    );
    return categories.filter(
      (c) => !c.archived && !(c.parentId && archivedParents.has(c.parentId)),
    );
  }, [categories]);

  const setCategoryArchived = useCallback(
    async (id: string, archived: boolean) => {
      const cat = categories.find((c) => c.id === id);
      await updateCategory(id, { archived });
      setCategories((prev) =>
        prev.map((c) => (c.id === id ? { ...c, archived } : c)),
      );
      if (cat && uid)
        void logActivity(
          uid,
          "category_archive",
          `${archived ? "Archived" : "Unarchived"} category "${cat.name}"`,
        );
    },
    [categories, uid],
  );

  const createCategory = useCallback(
    async (data: Omit<Category, "id" | "userId">) => {
      if (!uid) throw new Error("Not authenticated");
      const cat = await addCategory(uid, data);
      setCategories((prev) => [...prev, cat]);
      return cat;
    },
    [uid],
  );

  const editCategory = useCallback(
    async (id: string, data: Partial<Omit<Category, "id" | "userId">>) => {
      await updateCategory(id, data);
      setCategories((prev) =>
        prev.map((c) => (c.id === id ? { ...c, ...data } : c)),
      );
    },
    [],
  );

  const removeCategory = useCallback(async (id: string) => {
    await deleteCategory(id);
    setCategories((prev) => prev.filter((c) => c.id !== id));
  }, []);

  const reorderCategoryItems = useCallback(async (ids: string[]) => {
    setCategories((prev) =>
      prev.map((c) => {
        const idx = ids.indexOf(c.id);
        return idx !== -1 ? { ...c, sortOrder: idx } : c;
      }),
    );
    await reorderCategories(ids);
  }, []);

  // ── Transaction CRUD ──────────────────────────────────────────────────────

  const createTransaction = useCallback(
    async (data: Omit<Transaction, "id" | "userId" | "createdAt">) => {
      if (!uid) throw new Error("Not authenticated");

      // Overdraws are allowed (tracked balances are often behind reality); the
      // confirm dialog already warns before this point. Balance may go negative.
      const tx = await addTransaction(uid, data);
      setTransactions((prev) => sortTransactions([tx, ...prev]));
      const path = categoryPath(data.categoryId, categories);
      void logActivity(
        uid,
        "transaction_add",
        `Added ${data.type} RM ${data.amount.toFixed(2)}${path ? ` · ${path}` : ""}`,
      );

      // Update account balance(s)
      setAccounts((prev) =>
        prev.map((acc) => {
          if (data.type === "expense" && acc.id === data.accountId)
            return { ...acc, balance: acc.balance - data.amount };
          if (data.type === "income" && acc.id === data.accountId)
            return { ...acc, balance: acc.balance + data.amount };
          if (data.type === "transfer") {
            if (acc.id === data.accountId)
              return { ...acc, balance: acc.balance - data.amount };
            if (acc.id === data.toAccountId)
              return { ...acc, balance: acc.balance + data.amount };
          }
          return acc;
        }),
      );

      // Persist balance changes to Firestore
      if (data.type === "expense" || data.type === "income") {
        const acc = accounts.find((a) => a.id === data.accountId);
        if (acc) {
          const newBalance = round2(
            data.type === "income"
              ? acc.balance + data.amount
              : acc.balance - data.amount,
          );
          await updateAccount(data.accountId, { balance: newBalance });
        }
      } else if (data.type === "transfer") {
        const from = accounts.find((a) => a.id === data.accountId);
        const to = accounts.find((a) => a.id === data.toAccountId);
        if (from)
          await updateAccount(data.accountId, {
            balance: round2(from.balance - data.amount),
          });
        if (to && data.toAccountId)
          await updateAccount(data.toAccountId, {
            balance: round2(to.balance + data.amount),
          });
      }

      return tx;
    },
    [uid, accounts, categories, categoryPath],
  );

  const editTransaction = useCallback(
    async (
      id: string,
      data: Partial<Omit<Transaction, "id" | "userId" | "createdAt">>,
    ) => {
      const old = transactions.find((t) => t.id === id);

      // Overdraws are allowed — the confirm dialog warns before saving; no hard block.
      await updateTransaction(id, data);
      setTransactions((prev) =>
        sortTransactions(
          prev.map((t) => (t.id === id ? { ...t, ...data } : t)),
        ),
      );

      if (!old) return;
      const updated = { ...old, ...data };

      // Revert old balance effect then apply new
      const balanceChanges: Record<string, number> = {};

      const revert = (tx: Transaction, factor: 1 | -1) => {
        if (tx.type === "expense")
          balanceChanges[tx.accountId] =
            (balanceChanges[tx.accountId] ?? 0) + factor * tx.amount;
        if (tx.type === "income")
          balanceChanges[tx.accountId] =
            (balanceChanges[tx.accountId] ?? 0) - factor * tx.amount;
        if (tx.type === "transfer") {
          balanceChanges[tx.accountId] =
            (balanceChanges[tx.accountId] ?? 0) + factor * tx.amount;
          if (tx.toAccountId)
            balanceChanges[tx.toAccountId] =
              (balanceChanges[tx.toAccountId] ?? 0) - factor * tx.amount;
        }
      };

      revert(old, 1); // undo old
      revert(updated, -1); // apply new

      setAccounts((prev) =>
        prev.map((acc) =>
          balanceChanges[acc.id] !== undefined
            ? { ...acc, balance: acc.balance + balanceChanges[acc.id] }
            : acc,
        ),
      );

      for (const [accId, delta] of Object.entries(balanceChanges)) {
        if (delta === 0) continue;
        const acc = accounts.find((a) => a.id === accId);
        if (acc)
          await updateAccount(accId, { balance: round2(acc.balance + delta) });
      }

      if (uid) {
        const path = categoryPath(updated.categoryId, categories);
        const amountChanged =
          old.amount !== updated.amount
            ? ` RM ${old.amount.toFixed(2)} → RM ${updated.amount.toFixed(2)}`
            : ` RM ${updated.amount.toFixed(2)}`;
        void logActivity(
          uid,
          "transaction_edit",
          `Edited ${updated.type}${amountChanged}${path ? ` · ${path}` : ""}`,
        );
      }
    },
    [transactions, accounts, uid, categories, categoryPath],
  );

  const removeTransaction = useCallback(
    async (id: string) => {
      const tx = transactions.find((t) => t.id === id);
      await deleteTransaction(id);
      setTransactions((prev) => prev.filter((t) => t.id !== id));
      if (tx && uid) {
        const path = categoryPath(tx.categoryId, categories);
        void logActivity(
          uid,
          "transaction_delete",
          `Deleted ${tx.type} RM ${tx.amount.toFixed(2)}${path ? ` · ${path}` : ""}`,
        );
      }

      if (!tx) return;

      // Revert account balance(s)
      setAccounts((prev) =>
        prev.map((acc) => {
          if (tx.type === "expense" && acc.id === tx.accountId)
            return { ...acc, balance: acc.balance + tx.amount };
          if (tx.type === "income" && acc.id === tx.accountId)
            return { ...acc, balance: acc.balance - tx.amount };
          if (tx.type === "transfer") {
            if (acc.id === tx.accountId)
              return { ...acc, balance: acc.balance + tx.amount };
            if (acc.id === tx.toAccountId)
              return { ...acc, balance: acc.balance - tx.amount };
          }
          return acc;
        }),
      );

      // Persist to Firestore
      if (tx.type === "expense" || tx.type === "income") {
        const acc = accounts.find((a) => a.id === tx.accountId);
        if (acc) {
          const newBalance = round2(
            tx.type === "expense"
              ? acc.balance + tx.amount
              : acc.balance - tx.amount,
          );
          await updateAccount(tx.accountId, { balance: newBalance });
        }
      } else if (tx.type === "transfer") {
        const from = accounts.find((a) => a.id === tx.accountId);
        const to = accounts.find((a) => a.id === tx.toAccountId);
        if (from)
          await updateAccount(tx.accountId, {
            balance: round2(from.balance + tx.amount),
          });
        if (to && tx.toAccountId)
          await updateAccount(tx.toAccountId, {
            balance: round2(to.balance - tx.amount),
          });
      }
    },
    [transactions, accounts, uid, categories, categoryPath],
  );

  // ── Debt CRUD ─────────────────────────────────────────────────────────────

  const createDebt = useCallback(
    async (data: Omit<Debt, "id" | "userId" | "createdAt">) => {
      if (!uid) throw new Error("Not authenticated");
      const debt = await addDebt(uid, data);
      setDebts((prev) => [debt, ...prev]);
      void logActivity(
        uid,
        "debt_add",
        `Added debt with ${data.personName} RM ${data.amount.toFixed(2)}`,
      );
      return debt;
    },
    [uid],
  );

  const editDebt = useCallback(
    async (
      id: string,
      data: Partial<Omit<Debt, "id" | "userId" | "createdAt">>,
    ) => {
      await updateDebt(id, data);
      setDebts((prev) =>
        prev.map((d) => (d.id === id ? { ...d, ...data } : d)),
      );
      if (data.settled === true && uid) {
        const debt = debts.find((d) => d.id === id);
        if (debt)
          void logActivity(
            uid,
            "debt_settle",
            `Settled debt with ${debt.personName} RM ${debt.amount.toFixed(2)}`,
          );
      }
    },
    [uid, debts],
  );

  const removeDebt = useCallback(
    async (id: string) => {
      const debt = debts.find((d) => d.id === id);
      await deleteDebt(id);
      setDebts((prev) => prev.filter((d) => d.id !== id));
      if (debt && uid)
        void logActivity(
          uid,
          "debt_delete",
          `Deleted debt with ${debt.personName}`,
        );
    },
    [debts, uid],
  );

  // ── Profile ───────────────────────────────────────────────────────────────

  const saveUserProfile = useCallback(
    async (data: Partial<UserProfile>) => {
      if (!uid) throw new Error("Not authenticated");
      await updateUserProfile(uid, data);
      setUserProfile((prev) => (prev ? { ...prev, ...data } : prev));
      if (!viewingPartnerUid && !impersonatedUid) {
        setOwnProfile((prev) => (prev ? { ...prev, ...data } : prev));
      }
      if (data.displayName && partnership?.id) {
        const role = partnership.inviterUid === uid ? "inviter" : "invitee";
        await updatePartnershipName(partnership.id, role, data.displayName);
        setPartnership((prev) =>
          prev
            ? {
                ...prev,
                ...(role === "inviter"
                  ? { inviterName: data.displayName! }
                  : { inviteeName: data.displayName }),
              }
            : prev,
        );
      }
    },
    [uid, partnership],
  );

  return (
    <AppContext.Provider
      value={{
        accounts,
        activeAccounts,
        activeCategories,
        categories,
        transactions,
        userProfile,
        ownProfile,
        loadingAccounts,
        loadingCategories,
        loadingTransactions,
        loadingProfile,
        loadError,
        refreshAccounts,
        createAccount,
        editAccount,
        removeAccount,
        setAccountArchived,
        setCategoryArchived,
        reorderAccounts: reorderAccountItems,
        refreshCategories,
        createCategory,
        editCategory,
        removeCategory,
        reorderCategoryItems,
        refreshTransactions,
        createTransaction,
        editTransaction,
        removeTransaction,
        debts,
        loadingDebts,
        refreshDebts,
        createDebt,
        editDebt,
        removeDebt,
        refreshProfile,
        saveUserProfile,
        refreshAll,
        isImpersonating,
        impersonate,
        stopImpersonating,
        partnership,
        pendingInvite,
        isViewingPartner,
        invitePartner,
        acceptInvite,
        declineInvite,
        pausePartnerView,
        resumePartnerView,
        terminatePartnership,
        cancelInvite,
        partnerDeclinedAlert,
        clearPartnerDeclinedAlert: () => setPartnerDeclinedAlert(false),
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used within AppProvider");
  return ctx;
}
