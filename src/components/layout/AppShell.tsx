"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  HomeIcon,
  ArrowLeftRightIcon,
  WalletIcon,
  TagIcon,
  BarChart3Icon,
  SettingsIcon,
  HandCoinsIcon,
  CircleUserRoundIcon,
  SunIcon,
  MoonIcon,
  MessageSquareIcon,
  GiftIcon,
  ShieldAlertIcon,
  CoffeeIcon,
  PlusIcon,
  SparklesIcon,
  LockIcon,
} from "lucide-react";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { useTheme } from "next-themes";
import { useApp, ADMIN_UID } from "@/contexts/AppContext";
import { ASSISTANT_ENABLED } from "@/lib/flags";
import { useAuth } from "@/contexts/AuthContext";
import { useAddTransaction } from "@/components/transactions/AddTransactionSheet";
import { toast } from "sonner";
import { HEADER_GLASS, HEADER_PLAIN, useScrolled } from "@/hooks/useScrolled";
import { useViewportGap } from "@/hooks/useViewportGap";
import { cn } from "@/lib/utils";
import { LogoMark } from "@/components/common/LogoMark";
import FeedbackButton from "@/components/common/FeedbackButton";
import SupportButton from "@/components/common/SupportButton";
import PullToRefresh from "@/components/common/PullToRefresh";
import { QuotaNotice } from "@/components/common/QuotaNotice";
import pkg from "../../../package.json";

// Bottom nav: the three places visited daily, as on the phone apps. Three
// is what fits beside the add circle on a phone; Budget opens from its card
// on Home instead, as Accounts does.
const bottomNavItems = [
  { href: "/home", label: "Home", icon: HomeIcon, requiresSetup: false },
  {
    href: "/transactions",
    label: "Transactions",
    icon: ArrowLeftRightIcon,
    requiresSetup: true,
  },
  { href: "/debts", label: "Debts", icon: HandCoinsIcon, requiresSetup: false },
];

// On the desktop sidebar, where there is room, Budget sits with them.
const budgetItem = { href: "/budget", label: "Budget", icon: BarChart3Icon, requiresSetup: false };

// Header menu — less-visited pages
const menuItems = [
  { href: "/accounts", label: "Accounts", icon: WalletIcon },
  { href: "/categories", label: "Categories", icon: TagIcon },
  { href: "/whats-new", label: "What's new", icon: GiftIcon },
  { href: "/settings", label: "Settings", icon: SettingsIcon },
];

// The assistant: in the header on mobile, in the sidebar on desktop. It is
// never in the mobile dropdown, because asking about your money shouldn't
// cost two taps and a menu.
const assistantItem = {
  href: "/assistant",
  label: "AI Assistant",
  icon: SparklesIcon,
};

// The phone header names the screen, as iOS's navigation bar does; Home
// carries the app's name. Desktop keeps each page's own heading.
const screenTitles: Record<string, string> = {
  "/home": "KiraPoket",
  "/transactions": "Transactions",
  "/budget": "Budget",
  "/debts": "Debts",
  "/accounts": "Accounts",
  "/categories": "Categories",
  "/settings": "Settings",
  "/assistant": "AI Assistant",
  "/admin": "Admin",
};

function screenTitle(pathname: string): string {
  const hit = Object.keys(screenTitles).find(
    (href) => pathname === href || pathname.startsWith(href + "/"),
  );
  return hit ? screenTitles[hit] : "KiraPoket";
}

// Desktop sidebar — all pages, with the assistant up with the main nav rather
// than buried among the settings-ish links. While the assistant is switched
// off it drops out of the sidebar entirely: a link whose only destination is
// a coming-soon page is a link to nowhere.
const allNavItems = [
  bottomNavItems[0],
  bottomNavItems[1],
  budgetItem,
  bottomNavItems[2],
  ...(ASSISTANT_ENABLED ? [assistantItem] : []),
  ...menuItems,
];

// The bar's glass: barely filled, so it takes on what scrolls behind it, a
// hairline edge, a light blur with strong saturation, and the e4 drop with a
// lit top edge. Shared by the capsule; the add circle is the tinted variant.
/** The element the app scrolls in, in place of the window. */
export const APP_SCROLLER_ID = "app-scroller";

const GLASS = cn(
  "bg-white/20 dark:bg-white/[0.04]",
  "border border-black/[0.06] dark:border-white/[0.06]",
  "backdrop-blur-sm backdrop-saturate-[2.2]",
  "shadow-[var(--shadow-e4),var(--shadow-lit)]",
);

// Light haptic tap on supported devices (Android/Chrome; a no-op on iOS Safari)
function haptic(ms = 8) {
  if (typeof navigator !== "undefined" && "vibrate" in navigator) {
    navigator.vibrate(ms);
  }
}

export function AppShell({
  children,
  banner,
}: {
  children: React.ReactNode;
  banner?: React.ReactNode;
}) {
  const pathname = usePathname();
  useViewportGap();
  // The assistant is a conversation, not a page you scroll. On mobile it takes
  // the whole screen so the input can sit on the keyboard, with its own back
  // button instead of the shell's chrome.
  const fullScreenMobile = pathname === "/assistant";
  const {
    userProfile,
    activeAccounts,
    debts,
    transactions,
    loadingProfile,
    loadingAccounts,
    isViewingPartner,
    isImpersonating,
    refreshAll,
  } = useApp();
  const isReadOnly = isViewingPartner || isImpersonating;
  const { user } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();
  const { open: addOpen, openAdd } = useAddTransaction();
  const isAdmin = user?.uid === ADMIN_UID;
  const unsettledCount = debts.filter((d) => !d.settled).length;
  const [menuOpen, setMenuOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // The lens slide and squash are decorative, so they are dropped entirely
  // when the user asks for reduced motion.
  const [reducedMotion, setReducedMotion] = useState(false);

  // Setup-gated tabs unlock once setup is done — but never re-lock once transactions exist
  // Logging only needs an account now — salary day is optional (defaults to a
  // calendar-ish cycle) so users aren't walled off before seeing any value.
  const setupComplete = activeAccounts.length > 0;
  const setupGated = !setupComplete && transactions.length === 0;

  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(href + "/");

  // The header turns to glass once anything has scrolled under it, and back
  // to plain page at the very top, as iOS 26 draws its navigation bar.
  const scrolled = useScrolled(APP_SCROLLER_ID);

  // The page scrolls inside the content column, so a new page has to be
  // sent back to the top by hand; the window never moves.
  useEffect(() => {
    document.getElementById(APP_SCROLLER_ID)?.scrollTo({ top: 0 });
  }, [pathname]);

  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // Close menu on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    if (menuOpen) document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [menuOpen]);

  // Close menu on route change
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  // The lens sits on the active tab by its index, as MariSolat's bar does:
  // a spring transform that is always on, so it slides the moment the page
  // changes, and a squash toward the new tab each time it moves. Nothing is
  // measured, so no later reflow can cut the slide short.
  const lensIdx = bottomNavItems.findIndex(
    (it) => pathname === it.href || pathname.startsWith(it.href + "/"),
  );
  const [prevLensIdx, setPrevLensIdx] = useState(lensIdx);
  const [squash, setSquash] = useState({ count: 0, toRight: true });
  if (prevLensIdx !== lensIdx) {
    setPrevLensIdx(lensIdx);
    if (prevLensIdx >= 0 && lensIdx >= 0) {
      setSquash((q) => ({ count: q.count + 1, toRight: lensIdx > prevLensIdx }));
    }
  }

  // Central quick-add button: shown unless read-only, and optimistically during
  // load so it doesn't flash out on refresh before profile/accounts arrive
  const showAdd =
    !isReadOnly && (setupComplete || loadingProfile || loadingAccounts);

  // One tab of the iOS 26 tab bar: icon over a small label, the glass lens
  // behind the active one.
  const renderNavItem = ({
    href,
    label,
    icon: Icon,
    requiresSetup,
  }: (typeof bottomNavItems)[number]) => {
    const disabled = requiresSetup && setupGated;
    const active = isActive(href);
    const pillCls = cn(
      // active:scale-95 is the only tap acknowledgement on iOS, where
      // navigator.vibrate does not exist, so the haptic is silently a no-op.
      "relative z-10 flex flex-col items-center justify-center gap-0.5 rounded-full transition-all duration-300 active:scale-95",
      "h-12 w-full",
    );
    const iconSize = "size-6";
    const labelEl = (
      <span className="text-2xs font-medium leading-none tracking-tight whitespace-nowrap">
        {label}
      </span>
    );
    // #17 — a gated tab reads as locked and says why when tapped.
    return disabled ? (
      <button
        key={href}
        type="button"
        aria-label={`${label}, add an account first`}
        onClick={() => {
          toast.info("Add an account first to start logging transactions.", {
            id: "nav-locked",
          });
        }}
        className="flex flex-1 min-w-0 items-center justify-center select-none"
      >
        <span
          className={cn(pillCls, "opacity-40 text-muted-foreground")}
        >
          <span className="relative">
            <Icon className={cn("transition-all duration-300", iconSize)} />
            <span className="absolute -right-1 -bottom-1 flex size-3 items-center justify-center rounded-full bg-muted">
              <LockIcon className="size-2 text-muted-foreground" />
            </span>
          </span>
          {labelEl}
        </span>
      </button>
    ) : (
      <Link
        key={href}
        href={href}
        aria-current={active ? "page" : undefined}
        aria-label={
          href === "/debts" && unsettledCount > 0
            ? `${label}, ${unsettledCount} unsettled`
            : label
        }
        onClick={() => {
          if (active) return;
          haptic();
        }}
        className="flex flex-1 min-w-0 items-center justify-center"
      >
        <span
          className={cn(pillCls, active ? "text-primary" : "text-foreground")}
        >
          {/* Active is carried by weight as well as colour, so the two
              states differ for a colourblind user or in sunlight. */}
          <span className="relative flex items-center justify-center">
            <Icon
              strokeWidth={active ? 2.5 : 2}
              className={cn("transition-all duration-300", iconSize)}
            />
            {href === "/debts" && unsettledCount > 0 && (
              <span
                aria-hidden
                className="absolute -top-0.5 -right-1 size-2 rounded-full bg-danger ring-1 ring-danger/40"
              />
            )}
          </span>
          {labelEl}
        </span>
      </Link>
    );
  };

  return (
    // The window never scrolls: the content column does, and the bottom bar
    // sits outside it. A tap on the bar then never lands on the scroll that
    // is still coasting, so the phone does not spend it on stopping that
    // scroll; the tab opens on the first tap, as MariSolat's bar does.
    <div className="flex h-dvh overflow-hidden">
      {/* ── Desktop Sidebar ── */}
      <aside className="hidden md:flex md:flex-col md:w-56 md:shrink-0 md:border-r md:border-border md:bg-card md:overflow-y-auto">
        <div className="flex items-center justify-between px-4 py-4 border-b border-border">
          <Link href="/" className="flex items-center gap-2">
            <LogoMark className="size-7" />
            <span className="text-base font-bold tracking-tight text-foreground">
              KiraPoket
            </span>
          </Link>
          <ThemeToggle />
        </div>
        {/* Desktop quick-add, the bottom nav's centre button has no desktop
            counterpart, so logging used to mean navigating first */}
        {showAdd && (
          <div className="px-2 pt-3">
            <button
              type="button"
              onClick={openAdd}
              className="flex w-full items-center gap-3 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground shadow-e1 transition-colors hover:bg-primary/90 active:scale-[0.98]"
            >
              <PlusIcon className="size-4 shrink-0" strokeWidth={2.5} />
              Add Transaction
            </button>
          </div>
        )}
        <nav className="flex-1 px-2 py-3 space-y-0.5">
          {allNavItems.map(({ href, label, icon: Icon, ...rest }) => {
            const disabled =
              ("requiresSetup" in rest ? rest.requiresSetup : false) &&
              setupGated;
            return disabled ? (
              <span
                key={href}
                title="Complete setup first"
                className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground cursor-not-allowed select-none opacity-50"
              >
                <Icon className="size-4 shrink-0" />
                {label}
              </span>
            ) : (
              <Link
                key={href}
                href={href}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  // Tinted, not solid: Add Transaction above is the one solid
                  // primary in the sidebar. Dark text stays readable on the
                  // tint; the orange icon carries the colour.
                  isActive(href)
                    ? "bg-primary/10 font-semibold text-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon
                  className={cn(
                    "size-4 shrink-0",
                    isActive(href) && "text-primary",
                  )}
                />
                <span className="flex-1">{label}</span>
                {href === "/debts" && unsettledCount > 0 && (
                  <span className="ml-auto min-w-5 h-5 rounded-full bg-danger text-white text-xs font-semibold flex items-center justify-center px-1">
                    {unsettledCount > 99 ? "99+" : unsettledCount}
                  </span>
                )}
              </Link>
            );
          })}
          {isAdmin && (
            <Link
              href="/admin"
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                isActive("/admin")
                  ? "bg-primary/10 font-semibold text-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <ShieldAlertIcon className="size-4 shrink-0 text-warning-strong" />
              <span className="flex-1">Admin</span>
            </Link>
          )}
          <div className="pt-2 mt-1 border-t border-border space-y-0.5">
            <FeedbackButton className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium w-full text-muted-foreground hover:bg-muted hover:text-foreground transition-colors" />
            <SupportButton className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium w-full text-muted-foreground hover:bg-muted hover:text-foreground transition-colors" />
          </div>
        </nav>
        <div className="px-4 py-3 border-t border-border">
          <span className="text-xs text-muted-foreground">v{pkg.version}</span>
        </div>
      </aside>

      {/* ── Main Content Area ── */}
      <div
        id={APP_SCROLLER_ID}
        className="flex flex-1 flex-col min-w-0 overflow-y-auto overscroll-y-contain"
      >
        {/* Mobile Header, solid, edge-pinned, always visible */}
        <header
          className={cn(
            "md:hidden flex items-center justify-between px-4 py-3 sticky top-0 z-[60]",
            fullScreenMobile && "hidden",
            "border-b transition-[background-color,border-color,backdrop-filter] duration-300",
            // At the top it is simply the page: no fill of its own, no
            // hairline. Scrolled, it is glass: the content shows through,
            // blurred and saturated, over a faint edge.
            scrolled ? HEADER_GLASS : HEADER_PLAIN,
          )}
        >
          {/* As iOS's inline navigation bar: the screen's name centred,
              the account button, a glass circle, on the right. The left
              column only balances the right so the title stays centred. */}
          <div className="flex flex-1 items-center">
            {/* Asking about your money shouldn't cost two taps and a menu. */}
            {ASSISTANT_ENABLED && (
              <Link
                href="/assistant"
                aria-label="AI Assistant"
                className={cn(
                  "size-9 pointer-coarse:size-11 flex items-center justify-center rounded-lg transition-colors",
                  isActive("/assistant")
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-muted",
                )}
              >
                <SparklesIcon className="size-4" />
              </Link>
            )}
          </div>
          <span className="truncate text-base font-semibold text-foreground">
            {screenTitle(pathname)}
          </span>
          <div className="flex flex-1 items-center justify-end">
            {/* Header menu button */}
            <div ref={menuRef} className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className={cn(
                  "relative size-11 flex items-center justify-center rounded-full text-primary active:scale-95",
                  GLASS,
                )}
                aria-label="Account and more"
                aria-expanded={menuOpen}
              >
                <CircleUserRoundIcon className="size-6" />
              </button>
              {menuOpen && (
                <div
                  className={cn(
                    "absolute right-0 top-full mt-2 w-56 rounded-xl overflow-hidden z-[60]",
                    // High opacity — menu sits over live content with no overlay, so readability wins
                    "bg-popover/90",
                    "border border-black/[0.06] dark:border-white/[0.08]",
                    "backdrop-blur-xl backdrop-saturate-[2.2]",
                    "shadow-[var(--shadow-e3),var(--shadow-lit)]",
                  )}
                >
                  {/* Who is signed in, as the phone apps' account menu says. */}
                  {user?.email && (
                    <p className="truncate border-b border-border px-4 py-3 text-xs text-muted-foreground">
                      Signed in as {user.email}
                    </p>
                  )}
                  {menuItems.map(({ href, label, icon: Icon }) => (
                    <Link
                      key={href}
                      href={href}
                      className={cn(
                        "flex items-center gap-3 px-4 py-3 text-sm font-medium transition-colors",
                        isActive(href)
                          ? "bg-primary/10 text-primary"
                          : "text-foreground hover:bg-muted",
                      )}
                    >
                      <Icon className="size-4 shrink-0 text-muted-foreground" />
                      {label}
                    </Link>
                  ))}
                  {isAdmin && (
                    <Link
                      href="/admin"
                      className={cn(
                        "flex items-center gap-3 px-4 py-3 text-sm font-medium transition-colors",
                        isActive("/admin")
                          ? "bg-primary/10 text-primary"
                          : "text-foreground hover:bg-muted",
                      )}
                    >
                      <ShieldAlertIcon className="size-4 shrink-0 text-warning-strong" />
                      Admin
                    </Link>
                  )}
                  <div className="border-t border-border py-1">
                    {/* The theme switch, moved here from the header so the
                        header holds only the title and the account button. */}
                    <button
                      onClick={() =>
                        setTheme(resolvedTheme === "dark" ? "light" : "dark")
                      }
                      className="flex items-center gap-3 px-4 py-3 text-sm font-medium w-full text-foreground hover:bg-muted transition-colors"
                    >
                      {resolvedTheme === "dark" ? (
                        <SunIcon className="size-4 shrink-0" />
                      ) : (
                        <MoonIcon className="size-4 shrink-0" />
                      )}
                      {resolvedTheme === "dark" ? "Light mode" : "Dark mode"}
                    </button>
                    <button
                      onClick={() => {
                        setMenuOpen(false);
                        setFeedbackOpen(true);
                      }}
                      className="flex items-center gap-3 px-4 py-3 text-sm font-medium w-full text-foreground hover:bg-muted transition-colors"
                    >
                      <MessageSquareIcon className="size-4 shrink-0" />
                      Give Feedback
                    </button>
                    <button
                      onClick={() => {
                        setMenuOpen(false);
                        setSupportOpen(true);
                      }}
                      className="flex items-center gap-3 px-4 py-3 text-sm font-medium w-full text-foreground hover:bg-muted transition-colors"
                    >
                      <CoffeeIcon className="size-4 shrink-0" />
                      Buy Me a Coffee
                    </button>
                    <div className="px-4 py-2">
                      <span className="text-xs text-muted-foreground">
                        v{pkg.version}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Dialogs rendered outside menu conditional so they survive menu close */}
        <FeedbackButton
          dialogOnly
          open={feedbackOpen}
          onOpenChange={setFeedbackOpen}
        />
        <SupportButton
          dialogOnly
          open={supportOpen}
          onOpenChange={setSupportOpen}
        />

        {/* Page Content */}
        {banner}
        <main
          className={cn(
            "flex-1 md:pb-0",
            // No floating bottom nav to clear when the page owns the screen
            fullScreenMobile ? "pb-0" : "pb-32",
          )}
        >
          {/* Above the page, not inside it: when reads are refused every
              page is blank, so the explanation cannot live in any one of
              them. */}
          <QuotaNotice />
          <PullToRefresh onRefresh={refreshAll}>{children}</PullToRefresh>
        </main>
      </div>

      {/* ── Mobile bottom bar, iOS 26 Liquid Glass ──
          A glass capsule of tabs, and the add button in its own circle beside
          it: navigation in the capsule, the action outside it and under the
          right thumb. It stays full size while scrolling. */}
      <div
        style={{
          // + --vv-gap: lifted back on screen when iOS lays the page out
          // taller than what is visible (useViewportGap).
          bottom:
            "calc(max(1.25rem, calc(env(safe-area-inset-bottom) + 0.5rem)) + var(--vv-gap, 0px))",
          transition:
            "transform 300ms cubic-bezier(0.34,1.4,0.5,1), opacity 250ms ease",
        }}
        className={cn(
          "md:hidden fixed inset-x-4 z-50 flex items-end justify-between gap-3 pointer-events-none",
          fullScreenMobile && "hidden",
          // Slide out of the way while the add-transaction sheet is open
          addOpen && "translate-y-[140%] opacity-0",
        )}
      >
        <nav
          aria-label="Main"
          className={cn(
            "relative flex h-16 flex-1 min-w-0 items-center rounded-full px-1 pointer-events-auto",
            GLASS,
          )}
        >
          {/* Top-down gloss, the specular sheen across the glass */}
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-b from-white/30 via-transparent to-white/[0.06] dark:from-white/[0.12] dark:to-white/[0.02]"
          />
          {/* The lens: clear glass behind the active tab, as iOS draws it.
              Neutral, not tinted; the tab's own icon and label carry the
              colour. */}
          {lensIdx >= 0 && (
            <span
              aria-hidden
              className="pointer-events-none absolute inset-y-2 left-1 z-0"
              style={{
                width: `calc((100% - 0.5rem) / ${bottomNavItems.length})`,
                transform: `translateX(${lensIdx * 100}%)`,
                transition: reducedMotion
                  ? undefined
                  : "transform 520ms cubic-bezier(0.34,1.45,0.55,1)",
              }}
            >
              <span
                key={squash.count}
                className={cn(
                  "block size-full rounded-full",
                  "bg-black/[0.06] dark:bg-white/[0.12]",
                  "ring-1 ring-black/[0.04] dark:ring-white/[0.08]",
                  "shadow-[var(--shadow-lit)]",
                )}
                style={{
                  transformOrigin: squash.toRight ? "left center" : "right center",
                  animation:
                    squash.count > 0 && !reducedMotion
                      ? "lens-squash 520ms cubic-bezier(0.34,1.45,0.55,1)"
                      : undefined,
                }}
              />
            </span>
          )}
          {bottomNavItems.map(renderNavItem)}
        </nav>
        {showAdd && (
          <button
            type="button"
            aria-label="Add transaction"
            onClick={() => {
              haptic(12);
              openAdd();
            }}
            className={cn(
              "relative shrink-0 flex size-14 items-center justify-center rounded-full pointer-events-auto active:scale-95",
              // The one action, so it is the one solid thing on the glass: the
              // full brand colour with nothing showing through, its glyph in
              // the high-contrast foreground. A see-through + went faint over
              // busy content.
              "bg-primary text-primary-foreground",
              "ring-1 ring-white/25",
              "shadow-[var(--shadow-e4),var(--shadow-lit)]",
            )}
          >
            <span
              aria-hidden
              className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-b from-white/20 via-transparent to-transparent"
            />
            <PlusIcon className="relative size-7" strokeWidth={3} />
          </button>
        )}
      </div>
    </div>
  );
}
