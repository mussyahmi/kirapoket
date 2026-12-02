import {
  collection,
  doc,
  getDocs,
  getDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  query,
  where,
  orderBy,
  limit,
  setDoc,
  deleteField,
  getCountFromServer,
  runTransaction,
  Timestamp,
} from "firebase/firestore";
import { db } from "./firebase";
import type {
  Account,
  Activity,
  ActivityType,
  Category,
  Transaction,
  UserProfile,
  Debt,
  Feedback,
  Conversation,
  StoredChatMessage,
} from "./types";
import {
  format,
  startOfDay,
  endOfDay,
  parseISO,
  isWithinInterval,
  addDays,
  subMonths,
  setDate,
  differenceInCalendarDays,
} from "date-fns";

// ─── Default category seed ───────────────────────────────────────────────────

const DEFAULT_CATEGORIES: {
  name: string;
  type: "needs" | "wants" | "savings";
  children: { name: string; items?: string[] }[];
}[] = [
  {
    name: "Needs",
    type: "needs",
    children: [
      {
        name: "Food & Drinks",
        items: ["Groceries", "Restaurant", "Cafe", "Food Delivery"],
      },
      {
        name: "Transport",
        items: ["Fuel", "Public Transport", "Parking & Toll"],
      },
      {
        name: "Utilities",
        items: ["Electricity", "Water", "Internet", "Phone"],
      },
      { name: "Housing", items: ["Rent", "Maintenance"] },
      { name: "Health", items: ["Medicine", "Doctor", "Dental"] },
      {
        name: "Insurance & Takaful",
        items: ["Life", "Medical", "Car Insurance"],
      },
      { name: "Education", items: ["Tuition", "School Fees", "Books"] },
      { name: "Personal Care", items: ["Haircut", "Toiletries", "Laundry"] },
      {
        name: "Baby & Kids",
        items: ["Diapers & Formula", "Childcare", "School Supplies"],
      },
      {
        name: "Zakat & Sedekah",
        items: ["Zakat Pendapatan", "Zakat Fitrah", "Zakat Harta", "Sedekah"],
      },
      {
        name: "Debt Repayment",
        items: [
          "Personal",
          "Bank Loan",
          "PTPTN",
          "Hire Purchase",
          "Credit Card",
        ],
      },
    ],
  },
  {
    name: "Wants",
    type: "wants",
    children: [
      { name: "Entertainment", items: ["Movies", "Games", "Concerts"] },
      { name: "Subscriptions", items: ["Streaming", "Music", "Apps", "News"] },
      { name: "Shopping", items: ["Clothes", "Electronics", "Home Decor"] },
      { name: "Beauty", items: ["Salon", "Spa", "Skincare"] },
      { name: "Sports & Fitness", items: ["Gym", "Sports Gear"] },
      { name: "Gifts", items: ["Birthday", "Wedding", "Donations"] },
      { name: "Holidays", items: ["Flights", "Hotel", "Activities"] },
      { name: "Pet Care", items: ["Pet Food", "Vet", "Grooming"] },
    ],
  },
  {
    name: "Savings",
    type: "savings",
    children: [
      { name: "Emergency Fund", items: ["Contribution", "Top Up"] },
      { name: "Investments", items: ["ASB", "Unit Trust", "Stocks"] },
      {
        name: "Goals",
        items: ["House", "Car", "Travel", "Education", "Wedding"],
      },
      { name: "Money Lent", items: [] },
    ],
  },
];

export async function seedDefaultCategories(uid: string): Promise<void> {
  for (const l1Def of DEFAULT_CATEGORIES) {
    const l1 = await addDoc(collection(db, "categories"), {
      name: l1Def.name,
      level: 1,
      parentId: null,
      type: l1Def.type,
      userId: uid,
    });

    for (let l2i = 0; l2i < l1Def.children.length; l2i++) {
      const l2Def = l1Def.children[l2i];
      const l2 = await addDoc(collection(db, "categories"), {
        name: l2Def.name,
        level: 2,
        parentId: l1.id,
        type: l1Def.type,
        userId: uid,
        sortOrder: l2i,
      });

      for (let l3i = 0; l3i < (l2Def.items ?? []).length; l3i++) {
        await addDoc(collection(db, "categories"), {
          name: l2Def.items![l3i],
          level: 3,
          parentId: l2.id,
          type: l1Def.type,
          userId: uid,
          sortOrder: l3i,
        });
      }
    }
  }
}

// Idempotent version — only adds what's missing. Safe to call on every login.
export async function ensureDefaultCategories(uid: string): Promise<void> {
  const existing = await getCategories(uid);

  for (const l1Def of DEFAULT_CATEGORIES) {
    let l1 = existing.find((c) => c.level === 1 && c.type === l1Def.type);

    if (!l1) {
      const ref = await addDoc(collection(db, "categories"), {
        name: l1Def.name,
        level: 1,
        parentId: null,
        type: l1Def.type,
        userId: uid,
      });
      l1 = {
        id: ref.id,
        userId: uid,
        name: l1Def.name,
        level: 1,
        parentId: null,
        type: l1Def.type,
      };
      existing.push(l1);
    }

    for (let l2i = 0; l2i < l1Def.children.length; l2i++) {
      const l2Def = l1Def.children[l2i];
      let l2 = existing.find(
        (c) => c.level === 2 && c.parentId === l1!.id && c.name === l2Def.name,
      );

      if (!l2) {
        const ref = await addDoc(collection(db, "categories"), {
          name: l2Def.name,
          level: 2,
          parentId: l1.id,
          type: l1Def.type,
          userId: uid,
          sortOrder: l2i,
        });
        l2 = {
          id: ref.id,
          userId: uid,
          name: l2Def.name,
          level: 2,
          parentId: l1.id,
          type: l1Def.type,
          sortOrder: l2i,
        };
        existing.push(l2);
      }

      const existingL3Names = existing
        .filter((c) => c.level === 3 && c.parentId === l2!.id)
        .map((c) => c.name);

      for (let l3i = 0; l3i < (l2Def.items ?? []).length; l3i++) {
        const itemName = l2Def.items![l3i];
        if (!existingL3Names.includes(itemName)) {
          const ref = await addDoc(collection(db, "categories"), {
            name: itemName,
            level: 3,
            parentId: l2.id,
            type: l1Def.type,
            userId: uid,
            sortOrder: l3i,
          });
          existing.push({
            id: ref.id,
            userId: uid,
            name: itemName,
            level: 3,
            parentId: l2.id,
            type: l1Def.type,
            sortOrder: l3i,
          });
        }
      }
    }
  }
}

// Targeted one-time migration — only adds "Debt Repayment" under Needs if absent.
// Never re-adds anything the user already deleted.
export async function applySeedV2(uid: string): Promise<void> {
  const existing = await getCategories(uid);
  const needsL1 = existing.find((c) => c.level === 1 && c.type === "needs");
  if (!needsL1) return;

  const hasDebtRepayment = existing.some(
    (c) =>
      c.level === 2 && c.parentId === needsL1.id && c.name === "Debt Repayment",
  );
  if (hasDebtRepayment) return;

  const l2Ref = await addDoc(collection(db, "categories"), {
    name: "Debt Repayment",
    level: 2,
    parentId: needsL1.id,
    type: "needs",
    userId: uid,
    sortOrder: 99,
  });
  const items = [
    "Personal",
    "Bank Loan",
    "PTPTN",
    "Hire Purchase",
    "Credit Card",
  ];
  for (let i = 0; i < items.length; i++) {
    await addDoc(collection(db, "categories"), {
      name: items[i],
      level: 3,
      parentId: l2Ref.id,
      type: "needs",
      userId: uid,
      sortOrder: i,
    });
  }
}

// Targeted one-time migration — only adds "Money Lent" under Savings if absent.
export async function applySeedV3(uid: string): Promise<void> {
  const existing = await getCategories(uid);
  const savingsL1 = existing.find((c) => c.level === 1 && c.type === "savings");
  if (!savingsL1) return;

  const hasMoneyLent = existing.some(
    (c) =>
      c.level === 2 && c.parentId === savingsL1.id && c.name === "Money Lent",
  );
  if (hasMoneyLent) return;

  await addDoc(collection(db, "categories"), {
    name: "Money Lent",
    level: 2,
    parentId: savingsL1.id,
    type: "savings",
    userId: uid,
    sortOrder: 99,
  });
}

// ─── User Profile ────────────────────────────────────────────────────────────

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const docRef = doc(db, "users", uid);
  const snap = await getDoc(docRef);
  if (!snap.exists()) return null;
  return snap.data() as UserProfile;
}

export async function updateUserProfile(
  uid: string,
  data: Partial<UserProfile>,
): Promise<void> {
  const docRef = doc(db, "users", uid);
  await setDoc(docRef, { uid, ...data }, { merge: true });
}

/**
 * Atomically claims the one-time default-account seed. Returns true only for the
 * caller that flips `defaultAccountSeeded` from unset → true; any concurrent
 * tab/session gets false. Prevents duplicate starter accounts under races.
 */
export async function claimDefaultAccountSeed(uid: string): Promise<boolean> {
  const ref = doc(db, "users", uid);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists() && snap.data().defaultAccountSeeded) return false;
    tx.set(ref, { defaultAccountSeeded: true }, { merge: true });
    return true;
  });
}

/**
 * Records, once ever, that this user opened the add-transaction form.
 *
 * Deliberately two plain writes in this order, not a transaction. The order
 * is the whole safety property: if the activity fails to write, the marker is
 * never set, so the next open tries again. Marking first and logging after
 * was the original shape, and a failed log burned the marker and lost the
 * event for good.
 *
 * A transaction was the second attempt and was worse: it added an RPC that
 * turned out to fail where plain writes did not, and the atomicity bought
 * nothing. The worst a race between two tabs can do here is write the row
 * twice, which is a far cheaper mistake than losing it.
 */
export async function markFirstTransactionForm(uid: string): Promise<void> {
  await logActivity(uid, "transaction_start", "Opened the add transaction form");
  await updateUserProfile(uid, { transactionFormSeen: true });
}

export async function deleteCycleStart(
  uid: string,
  cycleKey: string,
): Promise<void> {
  const docRef = doc(db, "users", uid);
  await updateDoc(docRef, { [`cycleStarts.${cycleKey}`]: deleteField() });
}

export async function getAllUsers(): Promise<UserProfile[]> {
  const snap = await getDocs(collection(db, "users"));
  return snap.docs.map((d) => d.data() as UserProfile);
}

/**
 * Assistant usage per user, keyed by uid. Admin-only (see firestore.rules).
 * Counters only, never a question or an answer: enough to see whether someone
 * is actually using the assistant without reading what they asked it.
 */
export interface AiUsageDoc {
  uid: string;
  /** Day the count belongs to, YYYY-MM-DD. Absent until first use. */
  date?: string;
  count?: number;
  tokensToday?: number;
  month?: string;
  tokensMonth?: number;
}

export async function getAllAiUsage(): Promise<Record<string, AiUsageDoc>> {
  const snap = await getDocs(collection(db, "aiUsage"));
  const out: Record<string, AiUsageDoc> = {};
  for (const d of snap.docs) {
    // The project-wide counter shares this collection but belongs to no user.
    if (d.id.startsWith("_")) continue;
    out[d.id] = { uid: d.id, ...d.data() } as AiUsageDoc;
  }
  return out;
}

// ─── Accounts ────────────────────────────────────────────────────────────────

export async function getAccounts(userId: string): Promise<Account[]> {
  const q = query(
    collection(db, "accounts"),
    where("userId", "==", userId),
    orderBy("createdAt", "asc"),
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Account);
}

export async function addAccount(
  userId: string,
  data: Omit<Account, "id" | "userId" | "createdAt">,
): Promise<Account> {
  const payload = {
    ...data,
    balance: Math.round(data.balance * 100) / 100,
    userId,
    createdAt: Timestamp.now(),
  };
  const ref = await addDoc(collection(db, "accounts"), payload);
  return { id: ref.id, ...payload } as Account;
}

export async function updateAccount(
  id: string,
  data: Partial<Omit<Account, "id" | "userId" | "createdAt">>,
): Promise<void> {
  const payload =
    data.balance !== undefined
      ? { ...data, balance: Math.round(data.balance * 100) / 100 }
      : data;
  await updateDoc(doc(db, "accounts", id), payload);
}

export async function deleteAccount(id: string): Promise<void> {
  await deleteDoc(doc(db, "accounts", id));
}

export async function reorderAccounts(ids: string[]): Promise<void> {
  await Promise.all(
    ids.map((id, index) =>
      updateDoc(doc(db, "accounts", id), { sortOrder: index }),
    ),
  );
}

// ─── Categories ──────────────────────────────────────────────────────────────

export async function getCategories(userId: string): Promise<Category[]> {
  const q = query(collection(db, "categories"), where("userId", "==", userId));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Category);
}

export async function addCategory(
  userId: string,
  data: Omit<Category, "id" | "userId">,
): Promise<Category> {
  // Strip undefined optional fields — Firestore rejects them
  const payload: Record<string, unknown> = { userId };
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined) payload[k] = v;
  }
  const ref = await addDoc(collection(db, "categories"), payload);
  return { id: ref.id, ...payload } as Category;
}

export async function updateCategory(
  id: string,
  data: Partial<Omit<Category, "id" | "userId">>,
): Promise<void> {
  // Firestore rejects undefined outright, so an optional field the caller
  // cleared has to be sent as deleteField(). Derived from the payload rather
  // than a hand-written field list: the list fell behind when dueDay was added
  // and every edit that left Due day empty failed. To leave a field untouched,
  // omit the key instead of passing undefined.
  const payload: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    payload[k] = v === undefined ? deleteField() : v;
  }
  await updateDoc(doc(db, "categories", id), payload);
}

export async function deleteCategory(id: string): Promise<void> {
  await deleteDoc(doc(db, "categories", id));
}

// ─── Transactions ─────────────────────────────────────────────────────────────

export async function getTransactions(
  userId: string,
  maxDocs = 500,
): Promise<Transaction[]> {
  const q = query(
    collection(db, "transactions"),
    where("userId", "==", userId),
    orderBy("date", "desc"),
    orderBy("createdAt", "desc"),
    limit(maxDocs),
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Transaction);
}

export async function addTransaction(
  userId: string,
  data: Omit<Transaction, "id" | "userId" | "createdAt">,
): Promise<Transaction> {
  const payload: Record<string, unknown> = {
    userId,
    createdAt: Timestamp.now(),
  };
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined) payload[k] = v;
  }
  const ref = await addDoc(collection(db, "transactions"), payload);
  return { id: ref.id, ...payload } as Transaction;
}

export async function updateTransaction(
  id: string,
  data: Partial<Omit<Transaction, "id" | "userId" | "createdAt">>,
): Promise<void> {
  const payload: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    payload[k] = v === undefined ? deleteField() : v;
  }
  await updateDoc(doc(db, "transactions", id), payload);
}

// ─── Assistant conversations ──────────────────────────────────────────────────

/** Trimmed to a scannable length; the full question is still the first message. */
function conversationTitle(messages: StoredChatMessage[]): string {
  const first = messages.find((m) => m.role === "user")?.text.trim();
  if (!first) return "New chat";
  return first.length > 60 ? `${first.slice(0, 60)}\u2026` : first;
}

/** Firestore rejects undefined, and optional fields are often absent. */
function cleanMessage(m: StoredChatMessage): Record<string, unknown> {
  const out: Record<string, unknown> = { role: m.role, text: m.text };
  if (m.suggestedNote) out.suggestedNote = m.suggestedNote;
  if (m.noteState) out.noteState = m.noteState;
  return out;
}

export async function createConversation(
  userId: string,
  messages: StoredChatMessage[],
): Promise<string> {
  const now = Timestamp.now();
  const ref = await addDoc(collection(db, "conversations"), {
    userId,
    title: conversationTitle(messages),
    messages: messages.map(cleanMessage),
    createdAt: now,
    updatedAt: now,
  });
  return ref.id;
}

export async function updateConversation(
  id: string,
  messages: StoredChatMessage[],
): Promise<void> {
  await updateDoc(doc(db, "conversations", id), {
    title: conversationTitle(messages),
    messages: messages.map(cleanMessage),
    updatedAt: Timestamp.now(),
  });
}

export async function getConversations(
  userId: string,
  max = 30,
): Promise<Conversation[]> {
  const q = query(
    collection(db, "conversations"),
    where("userId", "==", userId),
    orderBy("updatedAt", "desc"),
    limit(max),
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Conversation);
}

export async function deleteConversation(id: string): Promise<void> {
  await deleteDoc(doc(db, "conversations", id));
}

/**
 * Every saved chat, in one batch. Capped at the same 30 the history list
 * shows, so clearing what you can see never silently leaves older threads
 * behind: it returns how many went, and the caller can run it again.
 */
export async function deleteAllConversations(userId: string): Promise<number> {
  const snap = await getDocs(
    query(
      collection(db, "conversations"),
      where("userId", "==", userId),
      limit(30),
    ),
  );
  if (snap.empty) return 0;
  const batch = writeBatch(db);
  snap.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
  return snap.size;
}

export async function deleteTransaction(id: string): Promise<void> {
  await deleteDoc(doc(db, "transactions", id));
}

/**
 * Server-side count of transactions linked to an account (as source OR
 * destination), across the WHOLE collection — not the client's capped in-memory
 * list. Uses aggregation counts so it never reads the docs themselves.
 */
export async function countAccountTransactions(
  userId: string,
  accountId: string,
): Promise<number> {
  const base = collection(db, "transactions");
  const [fromSnap, toSnap] = await Promise.all([
    getCountFromServer(
      query(
        base,
        where("userId", "==", userId),
        where("accountId", "==", accountId),
      ),
    ),
    getCountFromServer(
      query(
        base,
        where("userId", "==", userId),
        where("toAccountId", "==", accountId),
      ),
    ),
  ]);
  return fromSnap.data().count + toSnap.data().count;
}

export async function reorderCategories(ids: string[]): Promise<void> {
  await Promise.all(
    ids.map((id, index) =>
      updateDoc(doc(db, "categories", id), { sortOrder: index }),
    ),
  );
}

// ─── Debts ────────────────────────────────────────────────────────────────────

export async function getDebts(userId: string): Promise<Debt[]> {
  const q = query(
    collection(db, "debts"),
    where("userId", "==", userId),
    orderBy("createdAt", "desc"),
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Debt);
}

export async function addDebt(
  userId: string,
  data: Omit<Debt, "id" | "userId" | "createdAt">,
): Promise<Debt> {
  const payload: Record<string, unknown> = {
    userId,
    createdAt: Timestamp.now(),
  };
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined) payload[k] = v;
  }
  const ref = await addDoc(collection(db, "debts"), payload);
  return { id: ref.id, ...payload } as Debt;
}

export async function updateDebt(
  id: string,
  data: Partial<Omit<Debt, "id" | "userId" | "createdAt">>,
): Promise<void> {
  const payload: Record<string, unknown> = { ...data };
  for (const key of [
    "note",
    "dueDate",
    "settledDate",
    "accountId",
    "transactionLinked",
  ] as const) {
    if (key in data && payload[key] === undefined) payload[key] = deleteField();
  }
  await updateDoc(doc(db, "debts", id), payload);
}

export async function deleteDebt(id: string): Promise<void> {
  await deleteDoc(doc(db, "debts", id));
}

// ─── Activities ───────────────────────────────────────────────────────────────

export async function logActivity(
  userId: string,
  type: ActivityType,
  description: string,
): Promise<void> {
  await addDoc(collection(db, "activities"), {
    userId,
    type,
    description,
    timestamp: Timestamp.now(),
  });
}

/** Latest 50 activities across all users — for admin global feed. */
export async function getRecentActivities(n = 50): Promise<Activity[]> {
  const q = query(
    collection(db, "activities"),
    orderBy("timestamp", "desc"),
    limit(n),
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Activity);
}

/**
 * One pass over the recent activity log, for the admin funnel.
 *
 * Login-based MAU counts anyone whose browser still had a session: it is a
 * measure of the app opening, not of the app being used. A user who signs in
 * every morning and has logged nothing since August is not active, and
 * counting them overstates the only number the whole growth plan rests on.
 * Activity here means the user did something that changed their data.
 *
 * `everLogged` is "within the window scanned", not literally ever. At a few
 * thousand activities and a handful of users those are the same thing; they
 * stop being the same thing long before this app has a scale problem, and
 * `capped` says when that line has been crossed. A per-user counter on the
 * profile would be the answer then, and it would need a backfill, which is
 * why this reads the log instead of adding a field nobody can populate for
 * the users who already exist.
 */
export type EngagementStats = {
  everLogged: Set<string>;
  active: Set<string>;
  lastAction: Record<string, ActivityType>;
  scanned: number;
  capped: boolean;
};

/**
 * The scan is the single most expensive read in the app: up to 3000 documents,
 * every time the admin page mounts. Fifteen visits spends a whole day of the
 * Spark free tier's 50,000 reads, which is exactly how the app went down on
 * 1 Dec 2026 — screenshots for a conversation, not users using anything.
 *
 * So the result is held for the session and reused. Engagement over thirty
 * days does not change minute to minute, and the admin page can ask for a
 * fresh one explicitly when it matters.
 */
let engagementCache: { at: number; value: EngagementStats } | null = null;
const ENGAGEMENT_TTL_MS = 10 * 60 * 1000;

export async function getEngagementStats(
  activeSince: Date,
  max = 3000,
): Promise<EngagementStats> {
  if (engagementCache && Date.now() - engagementCache.at < ENGAGEMENT_TTL_MS) {
    return engagementCache.value;
  }
  const q = query(
    collection(db, "activities"),
    orderBy("timestamp", "desc"),
    limit(max),
  );
  const snap = await getDocs(q);
  const everLogged = new Set<string>();
  const active = new Set<string>();
  const lastAction: Record<string, ActivityType> = {};
  const cutoff = activeSince.getTime();

  snap.docs.forEach((d) => {
    const a = d.data() as Omit<Activity, "id">;
    if (!a.userId) return;
    lastAction[a.userId] ??= a.type;
    if (a.type === "transaction_add") everLogged.add(a.userId);
    let ms = 0;
    try {
      ms = a.timestamp.toDate().getTime();
    } catch {
      return;
    }
    if (ms >= cutoff) active.add(a.userId);
  });

  const value: EngagementStats = {
    everLogged,
    active,
    /**
     * Each user's most recent action type. The scan is already ordered newest
     * first, so the first row seen for a uid is their last one: "where did
     * this person stop" falls out of the same documents, at no extra read.
     * Users whose last action predates the window are simply absent.
     */
    lastAction,
    scanned: snap.size,
    capped: snap.size >= max,
  };
  engagementCache = { at: Date.now(), value };
  return value;
}

/** Records a feedback pulse response. Message is omitted when empty. */
export async function submitFeedback(
  data: Omit<Feedback, "id" | "createdAt" | "message"> & { message?: string },
): Promise<void> {
  const payload: Record<string, unknown> = {
    userId: data.userId,
    email: data.email,
    displayName: data.displayName,
    sentiment: data.sentiment,
    createdAt: Timestamp.now(),
  };
  if (data.appVersion) payload.appVersion = data.appVersion;
  const msg = data.message?.trim();
  if (msg) payload.message = msg;
  await addDoc(collection(db, "feedback"), payload);
}

/** Latest feedback across all users — for the admin panel. */
export async function getRecentFeedback(n = 100): Promise<Feedback[]> {
  const q = query(
    collection(db, "feedback"),
    orderBy("createdAt", "desc"),
    limit(n),
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Feedback);
}

export interface UserStats {
  transactions: number;
  accounts: number;
  /** Earliest signup signal (earliest account, else earliest transaction date). null if none. */
  memberSince: Date | null;
  /** Distinct salary cycles that have at least one transaction. null if salaryDay unset. */
  activeCycles: number | null;
  /** Salary cycles elapsed from first activity to now, inclusive. null if salaryDay unset. */
  totalCycles: number | null;
  /**
   * Assistant usage: counts only, never the questions. A log of what someone
   * asked their money assistant is a liability to hold; the volume is all the
   * operational picture needs.
   */
  aiMessagesToday: number;
  aiTokensMonth: number;
}

/** Monotonic index of the salary cycle a date falls into, for counting distinct cycles. */
function cycleIndex(date: Date, salaryDay: number): number {
  const day = date.getDate();
  const y = date.getFullYear();
  const m = date.getMonth();
  // Cycle start month: this month if on/after salaryDay, else previous month.
  const startAbsMonth = day >= salaryDay ? y * 12 + m : y * 12 + m - 1;
  return startAbsMonth;
}

export async function getUserStats(
  userId: string,
  salaryDay?: number | null,
): Promise<UserStats> {
  const [txSnap, accSnap, aiSnap] = await Promise.all([
    getDocs(
      query(collection(db, "transactions"), where("userId", "==", userId)),
    ),
    getDocs(query(collection(db, "accounts"), where("userId", "==", userId))),
    // Tolerated separately: aiUsage is admin-read-only, and a rules change or
    // a non-admin caller must not take the rest of the stats down with it.
    getDoc(doc(db, "aiUsage", userId)).catch(() => null),
  ]);

  // Counters are stamped with the day or month they belong to; a stale stamp
  // means the period rolled over and the figure reads as zero.
  const ai = aiSnap?.exists()
    ? (aiSnap!.data() as {
        date?: string;
        count?: number;
        month?: string;
        tokensMonth?: number;
      })
    : undefined;
  const nowMy = new Date(Date.now() + 8 * 60 * 60 * 1000);
  const todayMy = nowMy.toISOString().slice(0, 10);
  const aiMessagesToday = ai?.date === todayMy ? (ai?.count ?? 0) : 0;
  const aiTokensMonth =
    ai?.month === todayMy.slice(0, 7) ? (ai?.tokensMonth ?? 0) : 0;

  const toDate = (v: Timestamp | string | undefined): Date | null => {
    if (!v) return null;
    if (typeof v === "string") {
      const d = new Date(v);
      return isNaN(d.getTime()) ? null : d;
    }
    try {
      return v.toDate();
    } catch {
      return null;
    }
  };

  // Member since — earliest account createdAt (signup proxy), else earliest tx date.
  let memberSince: Date | null = null;
  for (const d of accSnap.docs) {
    const c = toDate((d.data() as Account).createdAt);
    if (c && (!memberSince || c < memberSince)) memberSince = c;
  }

  // Cycle engagement.
  let activeCycles: number | null = null;
  let totalCycles: number | null = null;
  if (salaryDay != null) {
    const cycles = new Set<number>();
    let firstIdx = Infinity;
    for (const d of txSnap.docs) {
      const dateStr = (d.data() as Transaction).date;
      if (!dateStr) continue;
      const dt = new Date(dateStr);
      if (isNaN(dt.getTime())) continue;
      const idx = cycleIndex(dt, salaryDay);
      cycles.add(idx);
      if (idx < firstIdx) firstIdx = idx;
      if (!memberSince || dt < memberSince) memberSince = dt;
    }
    if (cycles.size > 0) {
      activeCycles = cycles.size;
      const nowIdx = cycleIndex(new Date(), salaryDay);
      totalCycles = Math.max(nowIdx - firstIdx + 1, activeCycles);
    } else {
      activeCycles = 0;
      totalCycles = 0;
    }
  }

  return {
    transactions: txSnap.size,
    accounts: accSnap.size,
    memberSince,
    activeCycles,
    totalCycles,
    aiMessagesToday,
    aiTokensMonth,
  };
}

/** Latest activities for a single user — for admin per-user drill-down. */
export async function getUserActivities(
  userId: string,
  n = 20,
): Promise<Activity[]> {
  const q = query(
    collection(db, "activities"),
    where("userId", "==", userId),
    orderBy("timestamp", "desc"),
    limit(n),
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Activity);
}

export async function deleteAllUserData(uid: string): Promise<void> {
  const collections = [
    "accounts",
    "categories",
    "transactions",
    "debts",
    "insights",
    "activities",
    // Assistant chats are the user's own words about their money. Leaving
    // them behind would make "all your data is deleted" untrue.
    "conversations",
  ] as const;
  for (const col of collections) {
    const q = query(collection(db, col), where("userId", "==", uid));
    const snap = await getDocs(q);
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
  }
  await deleteDoc(doc(db, "users", uid));
}

/**
 * Returns transactions within the current salary cycle.
 * If salaryDay = 25 and today is March 25, cycle is 25 Mar – 24 Apr.
 * If today is March 10, cycle is 25 Feb – 24 Mar.
 */
export function getSalaryCycleRange(
  salaryDay: number,
  referenceDate: Date = new Date(),
  options: { cycleStarts?: Record<string, string> } = {},
): { start: Date; end: Date } {
  const { cycleStarts } = options;
  const today = referenceDate;
  const day = today.getDate();
  const month = today.getMonth();
  const year = today.getFullYear();

  const stepMonth = (d: Date, by: number) =>
    new Date(d.getFullYear(), d.getMonth() + by, salaryDay);

  /**
   * What a cycle actually starts on: the manual date if one is recorded and
   * sits within a week of the automatic boundary, otherwise the boundary
   * itself. A value further out than that is ignored rather than trusted,
   * so a typo cannot drag a cycle into another month.
   */
  const effectiveStart = (autoStart: Date): Date => {
    const manual = cycleStarts?.[format(autoStart, "yyyy-MM-dd")];
    if (!manual) return autoStart;
    const manualDate = parseISO(manual);
    return isWithinInterval(manualDate, {
      start: addDays(autoStart, -7),
      end: addDays(autoStart, 7),
    })
      ? manualDate
      : autoStart;
  };

  let autoCycleStart: Date =
    day >= salaryDay
      ? new Date(year, month, salaryDay)
      : new Date(year, month - 1, salaryDay);

  /**
   * A manual start moves a boundary across the reference date, and the cycle
   * it belongs to moves with it. Salary landing on the 27th when payday is
   * the 28th starts the new cycle on the 27th, so the 27th is the new
   * cycle's first day, not the old cycle's last. Picking the boundary purely
   * from the calendar left that day in neither cycle: the old one ended on
   * the 26th and the new one had not begun. The same correction runs the
   * other way for a salary that arrives late.
   */
  if (effectiveStart(stepMonth(autoCycleStart, 1)) <= startOfDay(today)) {
    autoCycleStart = stepMonth(autoCycleStart, 1);
  } else if (effectiveStart(autoCycleStart) > startOfDay(today)) {
    autoCycleStart = stepMonth(autoCycleStart, -1);
  }

  const cycleStart = effectiveStart(autoCycleStart);
  // Cycle ends the day before the next cycle's actual start
  const cycleEnd = addDays(effectiveStart(stepMonth(autoCycleStart, 1)), -1);

  return { start: startOfDay(cycleStart), end: endOfDay(cycleEnd) };
}

export async function getSalaryCycleTransactions(
  userId: string,
  salaryDay: number,
  referenceDate: Date = new Date(),
  options: { cycleStarts?: Record<string, string> } = {},
): Promise<Transaction[]> {
  const { start, end } = getSalaryCycleRange(salaryDay, referenceDate, options);
  const startStr = format(start, "yyyy-MM-dd");
  const endStr = format(end, "yyyy-MM-dd");

  const q = query(
    collection(db, "transactions"),
    where("userId", "==", userId),
    where("date", ">=", startStr),
    where("date", "<=", endStr),
    orderBy("date", "desc"),
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Transaction);
}

// ─── Insights ─────────────────────────────────────────────────────────────────

export interface StoredInsight {
  userId: string;
  hash: string;
  summary: string;
  dos: string[];
  donts: string[];
  generatedAt: Timestamp;
}

export async function getInsight(uid: string): Promise<StoredInsight | null> {
  const ref = doc(db, "insights", uid);
  const snap = await getDoc(ref);
  if (!snap.exists()) return null;
  return snap.data() as StoredInsight;
}

export async function saveInsight(
  uid: string,
  hash: string,
  summary: string,
  dos: string[],
  donts: string[],
): Promise<void> {
  const ref = doc(db, "insights", uid);
  await setDoc(ref, {
    userId: uid,
    hash,
    summary,
    dos,
    donts,
    generatedAt: Timestamp.now(),
  });
}

// ─── Partnerships ─────────────────────────────────────────────────────────────

import type { Partnership } from "./types";

export async function sendPartnerInvite(
  inviterUid: string,
  inviterEmail: string,
  inviterName: string | null,
  inviteeEmail: string,
): Promise<Partnership> {
  const data = {
    inviterUid,
    inviterEmail,
    inviterName,
    inviteeEmail: inviteeEmail.trim().toLowerCase(),
    status: "pending" as const,
    createdAt: Timestamp.now(),
  };
  const ref = await addDoc(collection(db, "partnerships"), data);
  await setDoc(
    doc(db, "users", inviterUid),
    { partnershipId: ref.id },
    { merge: true },
  );
  return { id: ref.id, ...data };
}

export async function getPartnershipForInviter(
  uid: string,
): Promise<Partnership | null> {
  const q = query(
    collection(db, "partnerships"),
    where("inviterUid", "==", uid),
    where("status", "in", ["pending", "active"]),
  );
  const snap = await getDocs(q);
  if (snap.empty) return null;
  const d = snap.docs[0];
  return { id: d.id, ...d.data() } as Partnership;
}

export async function getPartnershipForInvitee(
  email: string,
): Promise<Partnership | null> {
  const q = query(
    collection(db, "partnerships"),
    where("inviteeEmail", "==", email.trim().toLowerCase()),
    where("status", "in", ["pending", "active"]),
  );
  const snap = await getDocs(q);
  if (snap.empty) return null;
  const d = snap.docs[0];
  return { id: d.id, ...d.data() } as Partnership;
}

export async function acceptPartnership(
  partnershipId: string,
  inviteeUid: string,
  inviteeName?: string | null,
): Promise<void> {
  const update: Record<string, unknown> = {
    inviteeUid,
    status: "active",
    acceptedAt: Timestamp.now(),
  };
  if (inviteeName) update.inviteeName = inviteeName;
  await updateDoc(doc(db, "partnerships", partnershipId), update);
  await setDoc(
    doc(db, "users", inviteeUid),
    { partnershipId },
    { merge: true },
  );
}

export async function declinePartnership(partnershipId: string): Promise<void> {
  const ref = doc(db, "partnerships", partnershipId);
  const snap = await getDoc(ref);
  const data = snap.data();
  await deleteDoc(ref);
  if (data?.inviterUid) {
    await setDoc(
      doc(db, "notifications", data.inviterUid),
      { partnerDeclined: true },
      { merge: true },
    );
  }
}

export async function stopPartnership(
  partnershipId: string,
  callerUid: string,
): Promise<void> {
  const ref = doc(db, "partnerships", partnershipId);
  await deleteDoc(ref);
  await setDoc(
    doc(db, "users", callerUid),
    { partnershipId: deleteField() },
    { merge: true },
  );
}

export async function getPartnerDeclinedNotification(
  uid: string,
): Promise<boolean> {
  const snap = await getDoc(doc(db, "notifications", uid));
  return snap.exists() && snap.data()?.partnerDeclined === true;
}

export async function clearPartnerDeclinedFlag(uid: string): Promise<void> {
  await deleteDoc(doc(db, "notifications", uid));
}

export async function updatePartnershipName(
  partnershipId: string,
  role: "inviter" | "invitee",
  name: string,
): Promise<void> {
  const field = role === "inviter" ? "inviterName" : "inviteeName";
  await updateDoc(doc(db, "partnerships", partnershipId), { [field]: name });
}

// ─── Demo seed ────────────────────────────────────────────────────────────────

export const DEMO_UID = process.env.NEXT_PUBLIC_DEMO_UID ?? "";

// The fixtures below were written against two fixed cycles. Seeding maps them
// onto real cycles around today, so the demo account always looks like a month
// in progress rather than data from the month the fixtures were written.
const FIXTURE_PREV_START = "2026-03-25";
const FIXTURE_CUR_START = "2026-04-25";
// The current cycle fixtures run from day 0 to day 18; stretching them over a
// whole cycle means the elapsed part reads as a month partly spent.
const FIXTURE_CUR_SPAN = 18;
const CYCLE_DAYS = 30;
// How far into the cycle "today" should sit when the demo data is seeded.
const ELAPSED_DAYS = 18;

export async function clearAndSeedDemoData(): Promise<void> {
  const uid = DEMO_UID;

  // Clear all collections except user profile
  const cols = [
    "accounts",
    "categories",
    "transactions",
    "debts",
    "insights",
    "activities",
  ] as const;
  for (const col of cols) {
    const snap = await getDocs(
      query(collection(db, col), where("userId", "==", uid)),
    );
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
  }

  // Pick the pay day that leaves today partway through the cycle, so budgets
  // show progress instead of a finished or an empty month. Only plausible pay
  // days are considered, so the demo account still reads like a real one.
  const today = startOfDay(new Date());
  const startFor = (day: number) => {
    const candidate = setDate(today, day);
    return differenceInCalendarDays(candidate, today) > 0
      ? subMonths(candidate, 1)
      : candidate;
  };
  const salaryDay = [1, 5, 10, 15, 20, 25]
    .map((day) => ({
      day,
      distance: Math.abs(
        differenceInCalendarDays(today, startFor(day)) / CYCLE_DAYS -
          ELAPSED_DAYS / CYCLE_DAYS,
      ),
    }))
    .sort((a, b) => a.distance - b.distance)[0].day;
  const curStart = startFor(salaryDay);
  const prevStart = subMonths(curStart, 1);

  // Update user profile with salary day
  await setDoc(
    doc(db, "users", uid),
    {
      salaryDay,
      categoriesSeeded: true,
      categoriesSeedVersion: 3,
      // Record both cycle starts, so the home screen shows "Started on ..."
      // rather than prompting the demo account to set a date.
      cycleStarts: {
        [format(prevStart, "yyyy-MM-dd")]: format(prevStart, "yyyy-MM-dd"),
        [format(curStart, "yyyy-MM-dd")]: format(curStart, "yyyy-MM-dd"),
      },
      // Put the feedback pulse on cooldown so it stays out of the way.
      feedbackPrompt: {
        lastGivenAt: new Date().toISOString(),
        lastShownAt: new Date().toISOString(),
        dismissals: 0,
      },
    },
    { merge: true },
  );

  // Accounts — balances are written at the end, from the transactions that
  // actually landed, so they always match what the app adds up.
  //
  // Three rather than one: a single account makes the Accounts card a row
  // whose total equals itself, and the page nothing worth looking at. Day to
  // day money, an e-wallet for small spends, and a savings account the
  // monthly transfer lands in is the shape most people here actually have.
  const mkAccount = async (
    name: string,
    type: Account["type"],
    sortOrder: number,
  ) =>
    (
      await addDoc(collection(db, "accounts"), {
        userId: uid,
        name,
        type,
        balance: 0,
        createdAt: Timestamp.now(),
        sortOrder,
      })
    ).id;

  const accId = await mkAccount("Maybank", "bank", 0);
  const tngId = await mkAccount("Touch 'n Go", "ewallet", 1);
  const asbId = await mkAccount("Tabung ASB", "savings", 2);

  // ── Categories ────────────────────────────────────────────────────────────

  // L1: Needs
  const needsRef = await addDoc(collection(db, "categories"), {
    userId: uid,
    name: "Needs",
    level: 1,
    parentId: null,
    type: "needs",
  });
  // Budgets live on L3 — the budget page derives L2 totals by summing L3 children
  const foodRef = await addDoc(collection(db, "categories"), {
    userId: uid,
    name: "Food & Drinks",
    level: 2,
    parentId: needsRef.id,
    type: "needs",
    sortOrder: 0,
  });
  const transportRef = await addDoc(collection(db, "categories"), {
    userId: uid,
    name: "Transport",
    level: 2,
    parentId: needsRef.id,
    type: "needs",
    sortOrder: 1,
  });
  const housingRef = await addDoc(collection(db, "categories"), {
    userId: uid,
    name: "Housing",
    level: 2,
    parentId: needsRef.id,
    type: "needs",
    sortOrder: 2,
  });
  const healthRef = await addDoc(collection(db, "categories"), {
    userId: uid,
    name: "Health",
    level: 2,
    parentId: needsRef.id,
    type: "needs",
    sortOrder: 3,
  });
  // L3 — Food (budget 600 total: 350+150+100)
  const groceriesRef = await addDoc(collection(db, "categories"), {
    userId: uid,
    name: "Groceries",
    level: 3,
    parentId: foodRef.id,
    type: "needs",
    budget: 350,
    budgetType: "cycle",
    sortOrder: 0,
  });
  const restaurantRef = await addDoc(collection(db, "categories"), {
    userId: uid,
    name: "Restaurant",
    level: 3,
    parentId: foodRef.id,
    type: "needs",
    budget: 150,
    budgetType: "cycle",
    sortOrder: 1,
  });
  const deliveryRef = await addDoc(collection(db, "categories"), {
    userId: uid,
    name: "Food Delivery",
    level: 3,
    parentId: foodRef.id,
    type: "needs",
    budget: 100,
    budgetType: "cycle",
    sortOrder: 2,
  });
  // L3 — Transport (budget 300 total: 250+50)
  const fuelRef = await addDoc(collection(db, "categories"), {
    userId: uid,
    name: "Fuel",
    level: 3,
    parentId: transportRef.id,
    type: "needs",
    budget: 250,
    budgetType: "cycle",
    sortOrder: 0,
  });
  const publicTransportRef = await addDoc(collection(db, "categories"), {
    userId: uid,
    name: "Public Transport",
    level: 3,
    parentId: transportRef.id,
    type: "needs",
    budget: 50,
    budgetType: "cycle",
    sortOrder: 1,
  });
  // L3 — Housing (budget 1500 total: 1200+300)
  const rentRef = await addDoc(collection(db, "categories"), {
    userId: uid,
    name: "Rent",
    level: 3,
    parentId: housingRef.id,
    type: "needs",
    budget: 1200,
    budgetType: "cycle",
    sortOrder: 0,
  });
  const utilitiesRef = await addDoc(collection(db, "categories"), {
    userId: uid,
    name: "Utilities",
    level: 3,
    parentId: housingRef.id,
    type: "needs",
    budget: 300,
    budgetType: "cycle",
    sortOrder: 1,
  });
  // L3 — Health (budget 200 total: 80+120)
  const medicineRef = await addDoc(collection(db, "categories"), {
    userId: uid,
    name: "Medicine",
    level: 3,
    parentId: healthRef.id,
    type: "needs",
    budget: 80,
    budgetType: "cycle",
    sortOrder: 0,
  });
  const doctorRef = await addDoc(collection(db, "categories"), {
    userId: uid,
    name: "Doctor",
    level: 3,
    parentId: healthRef.id,
    type: "needs",
    budget: 120,
    budgetType: "cycle",
    sortOrder: 1,
  });

  // L1: Wants
  const wantsRef = await addDoc(collection(db, "categories"), {
    userId: uid,
    name: "Wants",
    level: 1,
    parentId: null,
    type: "wants",
  });
  const entertainRef = await addDoc(collection(db, "categories"), {
    userId: uid,
    name: "Entertainment",
    level: 2,
    parentId: wantsRef.id,
    type: "wants",
    sortOrder: 0,
  });
  const shoppingRef = await addDoc(collection(db, "categories"), {
    userId: uid,
    name: "Shopping",
    level: 2,
    parentId: wantsRef.id,
    type: "wants",
    sortOrder: 1,
  });
  const subsRef = await addDoc(collection(db, "categories"), {
    userId: uid,
    name: "Subscriptions",
    level: 2,
    parentId: wantsRef.id,
    type: "wants",
    sortOrder: 2,
  });
  // L3 — Entertainment (budget 200 total: 100+100)
  const moviesRef = await addDoc(collection(db, "categories"), {
    userId: uid,
    name: "Movies",
    level: 3,
    parentId: entertainRef.id,
    type: "wants",
    budget: 100,
    budgetType: "cycle",
    sortOrder: 0,
  });
  const gamesRef = await addDoc(collection(db, "categories"), {
    userId: uid,
    name: "Games",
    level: 3,
    parentId: entertainRef.id,
    type: "wants",
    budget: 100,
    budgetType: "cycle",
    sortOrder: 1,
  });
  // L3 — Shopping (budget 500; Electronics has no budget → unbudgeted spending showcase)
  const clothesRef = await addDoc(collection(db, "categories"), {
    userId: uid,
    name: "Clothes",
    level: 3,
    parentId: shoppingRef.id,
    type: "wants",
    budget: 500,
    budgetType: "cycle",
    sortOrder: 0,
  });
  const electronicsRef = await addDoc(collection(db, "categories"), {
    userId: uid,
    name: "Electronics",
    level: 3,
    parentId: shoppingRef.id,
    type: "wants",
    sortOrder: 1,
  });
  // L3 — Subscriptions (budget 100 total: 60+40)
  const streamingRef = await addDoc(collection(db, "categories"), {
    userId: uid,
    name: "Streaming",
    level: 3,
    parentId: subsRef.id,
    type: "wants",
    budget: 60,
    budgetType: "cycle",
    sortOrder: 0,
  });
  const musicRef = await addDoc(collection(db, "categories"), {
    userId: uid,
    name: "Music",
    level: 3,
    parentId: subsRef.id,
    type: "wants",
    budget: 40,
    budgetType: "cycle",
    sortOrder: 1,
  });

  // L1: Savings
  const savingsL1Ref = await addDoc(collection(db, "categories"), {
    userId: uid,
    name: "Savings",
    level: 1,
    parentId: null,
    type: "savings",
  });
  const emergencyL2Ref = await addDoc(collection(db, "categories"), {
    userId: uid,
    name: "Emergency Fund",
    level: 2,
    parentId: savingsL1Ref.id,
    type: "savings",
    sortOrder: 0,
  });
  const emergencyRef = await addDoc(collection(db, "categories"), {
    userId: uid,
    name: "Contribution",
    level: 3,
    parentId: emergencyL2Ref.id,
    type: "savings",
    budget: 500,
    budgetType: "cycle",
    sortOrder: 0,
  });
  const investL2Ref = await addDoc(collection(db, "categories"), {
    userId: uid,
    name: "Investments",
    level: 2,
    parentId: savingsL1Ref.id,
    type: "savings",
    sortOrder: 1,
  });
  const investRef = await addDoc(collection(db, "categories"), {
    userId: uid,
    name: "ASB",
    level: 3,
    parentId: investL2Ref.id,
    type: "savings",
    budget: 361.18,
    budgetType: "cycle",
    sortOrder: 0,
  });

  // ── Transactions (two cycles) ──────────────────────────────────────────────

  // Maps a fixture date onto the matching real cycle. Returns null for anything
  // that would fall after today, which is what leaves the current cycle partly
  // spent.
  const realDate = (fixture: string): Date | null => {
    const parsed = parseISO(fixture);
    const isCurrent =
      differenceInCalendarDays(parsed, parseISO(FIXTURE_CUR_START)) >= 0;
    const anchor = parseISO(isCurrent ? FIXTURE_CUR_START : FIXTURE_PREV_START);
    const offset = differenceInCalendarDays(parsed, anchor);
    const spread = isCurrent
      ? Math.round((offset * CYCLE_DAYS) / FIXTURE_CUR_SPAN)
      : offset;
    const mapped = addDays(isCurrent ? curStart : prevStart, spread);
    if (isCurrent && differenceInCalendarDays(mapped, today) > 0) return null;
    return mapped;
  };

  const balances: Record<string, number> = {
    [accId]: 0,
    [tngId]: 0,
    [asbId]: 0,
  };

  const tx = async (
    type: string,
    amount: number,
    date: string,
    categoryId: string | null,
    note?: string,
    /** Defaults to the bank account; pass one to spread the money about. */
    account: string = accId,
  ) => {
    const mapped = realDate(date);
    if (!mapped) return;
    balances[account] += type === "income" ? amount : -amount;
    await addDoc(collection(db, "transactions"), {
      userId: uid,
      type,
      amount,
      date: format(mapped, "yyyy-MM-dd"),
      accountId: account,
      ...(categoryId ? { categoryId } : {}),
      ...(note ? { note } : {}),
      createdAt: Timestamp.now(),
    });
  };

  // ── PREVIOUS CYCLE (Mar 25 – Apr 24, 2026) ─────────────────────────────────
  // Designed to produce meaningful cycle-over-cycle deltas vs the current cycle below

  await tx("income", 6200.0, "2026-03-25", null, "Salary");

  // Food & Drinks — prev 850 (current 762.50 → delta ↓ RM 87.50 green)
  await tx("expense", 200.0, "2026-03-27", groceriesRef.id, "Mydin");
  await tx("expense", 100.0, "2026-03-30", restaurantRef.id, "Family lunch");
  await tx("expense", 50.0, "2026-04-02", deliveryRef.id, "GrabFood", tngId);
  await tx("expense", 180.0, "2026-04-05", groceriesRef.id, "Aeon");
  await tx("expense", 120.0, "2026-04-10", restaurantRef.id, "Dinner");
  await tx("expense", 40.0, "2026-04-14", deliveryRef.id, "Foodpanda", tngId);
  await tx("expense", 90.0, "2026-04-18", groceriesRef.id, "Top-up");
  await tx("expense", 70.0, "2026-04-22", restaurantRef.id, "Lunch");

  // Transport — prev 220 (current 260 → delta ↑ RM 40 red)
  await tx("expense", 100.0, "2026-03-28", fuelRef.id, "Shell");
  await tx("expense", 120.0, "2026-04-12", fuelRef.id, "Petronas");

  // Housing — prev 1345, same as current (no delta)
  await tx("expense", 1200.0, "2026-03-25", rentRef.id, "March rent");
  await tx("expense", 145.0, "2026-04-01", utilitiesRef.id, "TNB + Unifi");

  // Health — prev 100 (current 285 → delta ↑ RM 185 red)
  await tx("expense", 50.0, "2026-04-06", medicineRef.id, "Guardian");
  await tx("expense", 50.0, "2026-04-15", doctorRef.id, "Klinik panel");

  // Entertainment — prev 180 (current 95 → delta ↓ RM 85 green)
  await tx("expense", 120.0, "2026-04-04", moviesRef.id, "GSC weekend");
  await tx("expense", 60.0, "2026-04-16", gamesRef.id, "Steam");

  // Shopping — prev 600 (current 1049 → delta ↑ RM 449 red)
  await tx("expense", 250.0, "2026-03-30", clothesRef.id, "H&M");
  await tx("expense", 180.0, "2026-04-08", clothesRef.id, "Uniqlo");
  await tx(
    "expense",
    170.0,
    "2026-04-18",
    electronicsRef.id,
    "Cable + adapter",
  );

  // Subscriptions — prev 72.90, same as current (no delta)
  await tx("expense", 55.0, "2026-03-26", streamingRef.id, "Netflix");
  await tx("expense", 17.9, "2026-04-01", musicRef.id, "Spotify");

  // Savings & Investments — same as current (no delta)
  await tx("expense", 500.0, "2026-03-25", emergencyRef.id, "Monthly savings");
  await tx("expense", 361.18, "2026-04-01", investRef.id, "ASB top-up");

  // ── CURRENT CYCLE (Apr 25 – May 24, 2026) ──────────────────────────────────

  // Income
  await tx("income", 6200.0, "2026-04-25", null, "Salary");

  // Food & Drinks — budget 600, spend 762.50 → over by 162.50
  await tx("expense", 180.0, "2026-04-26", groceriesRef.id, "Mydin");
  await tx("expense", 95.0, "2026-04-30", restaurantRef.id, "Family dinner");
  await tx("expense", 45.0, "2026-05-02", deliveryRef.id, "GrabFood");
  await tx(
    "expense",
    165.0,
    "2026-05-04",
    groceriesRef.id,
    "Monthly groceries",
  );
  await tx("expense", 68.0, "2026-05-07", restaurantRef.id, "Lunch");
  await tx("expense", 32.0, "2026-05-09", deliveryRef.id, "Foodpanda");
  await tx("expense", 90.0, "2026-05-12", groceriesRef.id, "Aeon top-up");
  await tx("expense", 87.5, "2026-05-13", restaurantRef.id, "Dinner");

  // Transport — budget 300, spend 260.00 → under
  await tx("expense", 120.0, "2026-04-27", fuelRef.id, "Shell");
  await tx("expense", 45.0, "2026-05-03", fuelRef.id, "RapidKL");
  await tx("expense", 95.0, "2026-05-08", fuelRef.id, "Petronas");

  // Housing — budget 1500, spend 1345.00 → under
  await tx("expense", 1200.0, "2026-04-25", rentRef.id, "April rent");
  await tx("expense", 145.0, "2026-05-01", utilitiesRef.id, "TNB + Unifi");

  // Health — budget 200, spend 285.00 → over by 85
  await tx("expense", 85.0, "2026-05-04", medicineRef.id, "Guardian pharmacy");
  await tx("expense", 200.0, "2026-05-02", doctorRef.id, "Klinik panel");

  // Entertainment — budget 200, spend 95.00 → under
  await tx("expense", 60.0, "2026-04-28", moviesRef.id, "GSC TGV");
  await tx("expense", 35.0, "2026-05-06", gamesRef.id, "Steam sale");

  // Shopping — budget 500, spend 530.00 → over by 30
  await tx("expense", 320.0, "2026-05-01", clothesRef.id, "Uniqlo");
  await tx("expense", 210.0, "2026-05-11", clothesRef.id, "Zara sale");

  // Subscriptions — budget 100, spend 72.90 → under
  await tx("expense", 55.0, "2026-04-26", streamingRef.id, "Netflix");
  await tx("expense", 17.9, "2026-05-01", musicRef.id, "Spotify");

  // Savings — budget 500, spend 500 → exactly met
  await tx("expense", 500.0, "2026-04-25", emergencyRef.id, "Monthly savings", asbId);

  // Investments — budget 361.18, spend 361.18 → exactly met
  await tx("expense", 361.18, "2026-05-01", investRef.id, "ASB top-up", asbId);

  // Unbudgeted — Electronics has no budget so these show as "Unbudgeted spending"
  await tx("expense", 120.0, "2026-04-29", electronicsRef.id, "Car charger");
  await tx("expense", 200.0, "2026-05-05", electronicsRef.id, "Keyboard");
  await tx(
    "expense",
    199.0,
    "2026-05-10",
    electronicsRef.id,
    "Phone case + accessories",
  );

  await Promise.all(
    Object.entries(balances).map(([id, bal]) =>
      updateDoc(doc(db, "accounts", id), { balance: Number(bal.toFixed(2)) }),
    ),
  );

  // ── Debts ─────────────────────────────────────────────────────────────────
  // The page was filming an empty state: the clear above wipes the debts
  // collection and nothing ever wrote any back. Both directions, one part
  // paid on instalments so the "3 left" line has something to derive from,
  // and two settled so the toggle at the foot has something behind it.
  const iso = (d: Date) => format(d, "yyyy-MM-dd");
  const ago = (days: number) => iso(addDays(today, -days));

  const debt = (d: Partial<Debt> & { personName: string; amount: number }) =>
    addDoc(collection(db, "debts"), {
      userId: uid,
      direction: "i_owe",
      settled: false,
      createdAt: Timestamp.now(),
      ...d,
    });

  await Promise.all([
    debt({
      personName: "Aiman",
      amount: 900,
      originalAmount: 1200,
      note: "Car insurance, paid it for me",
      direction: "i_owe",
      date: ago(81),
      dueDate: iso(addDays(today, 9)),
      installmentAmount: 300,
      accountId: accId,
    }),
    debt({
      personName: "Hafiz",
      amount: 180,
      note: "Concert tickets",
      direction: "they_owe",
      date: ago(29),
    }),
    debt({
      personName: "Sofea",
      amount: 60,
      note: "Lunch, split bill",
      direction: "they_owe",
      date: ago(14),
    }),
    debt({
      personName: "Zaki",
      amount: 250,
      note: "Badminton court booking",
      direction: "they_owe",
      date: ago(119),
      settled: true,
      settledDate: ago(91),
    }),
    debt({
      personName: "Aiman",
      amount: 400,
      note: "Flight ticket",
      direction: "i_owe",
      date: ago(141),
      settled: true,
      settledDate: ago(127),
    }),
  ]);
}
