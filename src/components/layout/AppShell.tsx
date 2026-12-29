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
  ChevronRightIcon,
  LogOutIcon,
  MessageSquareIcon,
  GiftIcon,
  ShieldAlertIcon,
  CoffeeIcon,
  PlusIcon,
  SparklesIcon,
} from "lucide-react";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { useApp, ADMIN_UID } from "@/contexts/AppContext";
import { ASSISTANT_ENABLED } from "@/lib/flags";
import { useAuth } from "@/contexts/AuthContext";
import { useAddTransaction } from "@/components/transactions/AddTransactionSheet";
import { HEADER_GLASS, HEADER_PLAIN, useScrolled } from "@/hooks/useScrolled";
import { useViewportGap } from "@/hooks/useViewportGap";
import { TabHome, TabTransactions, TabDebts } from "@/components/layout/TabIcons";
import { cn } from "@/lib/utils";
import { canLens, lensMap, LENS_PULL_PX } from "@/lib/glassLens";
import { LogoMark } from "@/components/common/LogoMark";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { AccountAvatar } from "@/components/common/AccountAvatar";
import { accountProfile } from "@/lib/accountProfile";
import FeedbackButton from "@/components/common/FeedbackButton";
import SupportButton from "@/components/common/SupportButton";
import PullToRefresh from "@/components/common/PullToRefresh";
import { QuotaNotice } from "@/components/common/QuotaNotice";
import pkg from "../../../package.json";

// Bottom nav: the three places visited daily, as on the phone apps. Three
// is what fits beside the add circle on a phone; Budget opens from its card
// on Home instead, as Accounts does.
const bottomNavItems = [
  { href: "/home", label: "Home", icon: HomeIcon, tab: TabHome },
  { href: "/transactions", label: "Transactions", icon: ArrowLeftRightIcon, tab: TabTransactions },
  { href: "/debts", label: "Debts", icon: HandCoinsIcon, tab: TabDebts },
];

// On the desktop sidebar, where there is room, Budget sits with them.
const budgetItem = { href: "/budget", label: "Budget", icon: BarChart3Icon };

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

// The phone's account menu: the less-visited pages, with Budget among the
// money pages. Its Home card is hidden until a budget exists and on past
// cycles, so without this a phone could not reach Budget at all then.
// Two groups, as MariSolat's sheet: your pages first, then the app's own
// rows (Settings before What's new, as MariSolat orders them).
const phonePageItems = [menuItems[0], budgetItem, menuItems[1]];
const phoneAppItems = [menuItems[3], menuItems[2]];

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
    ownProfile,
    activeAccounts,
    debts,
    loadingProfile,
    loadingAccounts,
    isViewingPartner,
    isImpersonating,
    refreshAll,
  } = useApp();
  const isReadOnly = isViewingPartner || isImpersonating;
  const { user, signOut } = useAuth();
  // The signed-in person, even while viewing someone else's data.
  const me = user ? accountProfile(user, ownProfile) : null;
  const { open: addOpen, openAdd } = useAddTransaction();
  const isAdmin = user?.uid === ADMIN_UID;
  const unsettledCount = debts.filter((d) => !d.settled).length;
  const [menuOpen, setMenuOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);

  // The lens slide and squash are decorative, so they are dropped entirely
  // when the user asks for reduced motion.
  const [reducedMotion, setReducedMotion] = useState(false);

  // MariSolat's edge lens on the capsule (Chromium only): a displacement map
  // the size of the bar, rebuilt when the bar's size changes.
  const navRef = useRef<HTMLElement>(null);
  const [lens, setLens] = useState<{ url: string; w: number; h: number } | null>(null);
  useEffect(() => {
    const nav = navRef.current;
    if (!nav || !canLens()) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastKey = "";
    const build = () => {
      const w = Math.round(nav.offsetWidth);
      const h = Math.round(nav.offsetHeight);
      const key = `${w}x${h}`;
      if (key === lastKey || w < 8 || h < 8) return;
      lastKey = key;
      const url = lensMap(w, h);
      if (url) setLens({ url, w, h });
    };
    build();
    const ro = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(build, 120);
    });
    ro.observe(nav);
    return () => {
      clearTimeout(timer);
      ro.disconnect();
    };
  }, []);

  // Logging only needs an account. Every tab stays open regardless: an
  // empty Transactions page says to add an account, as the phones do.
  const setupComplete = activeAccounts.length > 0;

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
    tab: Icon,
  }: (typeof bottomNavItems)[number]) => {
    const active = isActive(href);
    const pillCls = cn(
      // active:scale-95 is the only tap acknowledgement on iOS, where
      // navigator.vibrate does not exist, so the haptic is silently a no-op.
      "relative z-10 flex flex-col items-center justify-center gap-0.5 rounded-full transition-all duration-300 active:scale-95",
      "size-full",
    );
    const labelEl = (
      <span
        className={cn(
          "text-2xs leading-none tracking-tight whitespace-nowrap",
          active ? "font-semibold" : "font-medium",
        )}
      >
        {label}
      </span>
    );
    return (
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
        className="flex h-full flex-1 min-w-0 items-center justify-center"
      >
        <span
          className={cn(pillCls, active ? "text-primary" : "text-foreground")}
        >
          {/* Solid icons, as MariSolat's bar. Active is carried by the
              label's weight as well as colour, so the two states differ for
              a colourblind user or in sunlight. */}
          <span className="relative flex items-center justify-center">
            <Icon className="size-[1.375rem]" />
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
              className="flex w-full items-center gap-3 rounded-full bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground shadow-e1 transition-colors hover:bg-primary/90 active:scale-[0.98]"
            >
              <PlusIcon className="size-4 shrink-0" strokeWidth={2.5} />
              Add Transaction
            </button>
          </div>
        )}
        <nav className="flex-1 px-2 py-3 space-y-0.5">
          {allNavItems.map(({ href, label, icon: Icon }) => {
            return (
              <Link
                key={href}
                href={href}
                className={cn(
                  "flex items-center gap-3 rounded-full px-3 py-2 text-sm font-medium transition-colors",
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
                "flex items-center gap-3 rounded-full px-3 py-2 text-sm font-medium transition-colors",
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
            <FeedbackButton className="flex items-center gap-3 rounded-full px-3 py-2 text-sm font-medium w-full text-muted-foreground hover:bg-muted hover:text-foreground transition-colors" />
            <SupportButton className="flex items-center gap-3 rounded-full px-3 py-2 text-sm font-medium w-full text-muted-foreground hover:bg-muted hover:text-foreground transition-colors" />
          </div>
        </nav>
        <div className="px-4 py-3 border-t border-border">
          <span className="text-xs text-muted-foreground">v{pkg.version}</span>
        </div>
      </aside>

      {/* ── Main Content Area ── */}
      <div
        id={APP_SCROLLER_ID}
        className="relative isolate flex flex-1 flex-col min-w-0 overflow-y-auto overscroll-y-contain"
      >
        {/* MariSolat's wash, in KiraPoket's own colour: a faint warm glow
            behind the top of the page. In the scroll area, so it scrolls
            away with the content and a card never seems to change colour as
            it passes through it. A fixed colour, not MariSolat's time of
            day: KiraPoket has no clock for it to mean. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-screen bg-[image:var(--page-wash)]"
        />
        {/* Mobile Header, as MariSolat's: the logo and wordmark on the
            left (Home), the theme switch and the account photo on the
            right. No screen title: each page names itself under it. */}
        <header
          className={cn(
            "md:hidden flex items-center justify-between px-5 py-3 sticky top-0 z-[60]",
            fullScreenMobile && "hidden",
            "border-b transition-[background-color,border-color,backdrop-filter] duration-300 motion-reduce:transition-none",
            // At the top it is simply the page: no fill of its own, no
            // hairline. Scrolled, it is glass: the content shows through,
            // blurred and saturated, over a hairline.
            scrolled ? HEADER_GLASS : HEADER_PLAIN,
          )}
        >
          <Link
            href="/home"
            aria-label="KiraPoket, Home"
            className="flex min-w-0 items-center gap-2.5"
          >
            <LogoMark className="size-10" />
            <span className="truncate text-xl font-semibold leading-none tracking-tight text-foreground">
              KiraPoket
            </span>
          </Link>
          <div className="flex shrink-0 items-center gap-1.5">
            {/* Asking about your money shouldn't cost two taps and a menu. */}
            {ASSISTANT_ENABLED && (
              <Link
                href="/assistant"
                aria-label="AI Assistant"
                className={cn(
                  "size-9 pointer-coarse:size-11 flex items-center justify-center rounded-full transition-colors",
                  isActive("/assistant")
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-muted",
                )}
              >
                <SparklesIcon className="size-5" />
              </Link>
            )}
            <ThemeToggle className="size-9 rounded-full pointer-coarse:size-11 [&_svg:not([class*='size-'])]:size-5" />
            {/* Header menu button */}
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              className={cn(
                "relative size-11 flex items-center justify-center rounded-full text-primary active:scale-95",
                // MariSolat shows the photo on its own; the glass circle stays
                // for the icon when no one is signed in.
                !me && GLASS,
              )}
              aria-label="Account and more"
              aria-expanded={menuOpen}
            >
              {me ? (
                <AccountAvatar photo={me.photo} initial={me.initial} className="size-8 text-sm" />
              ) : (
                <CircleUserRoundIcon className="size-6" />
              )}
            </button>
            {/* MariSolat's account sheet: who is signed in, the pages in one
                grouped card of rows, then Sign out and the version. */}
            <Dialog open={menuOpen} onOpenChange={setMenuOpen}>
              <DialogContent sheet className="gap-3 sm:max-w-sm">
                <DialogTitle className="sr-only">Your account</DialogTitle>
                <DialogDescription className="sr-only">
                  Your pages, settings and sign out.
                </DialogDescription>
                {me && (
                  // A label, not a button, as MariSolat's.
                  <div className="flex items-center gap-3 rounded-card bg-muted/60 p-3">
                    <AccountAvatar photo={me.photo} initial={me.initial} className="size-10 text-base" />
                    <div className="min-w-0 flex-1">
                      {me.name && (
                        <p className="truncate text-base font-semibold text-foreground">{me.name}</p>
                      )}
                      {user?.email && (
                        <p className="truncate text-sm text-muted-foreground">{user.email}</p>
                      )}
                    </div>
                  </div>
                )}
                <ul className="rounded-card bg-muted/60 p-1">
                  {phonePageItems.map(({ href, label, icon: Icon }) => (
                    <li key={href}>
                      <Link href={href} onClick={() => setMenuOpen(false)} className={cn("flex min-h-11 w-full items-center gap-3 rounded-field p-2 text-left text-base font-semibold text-foreground transition-colors hover:bg-muted active:bg-muted", isActive(href) && "text-primary")}>
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-field bg-primary/10 text-primary">
                          <Icon className="size-[18px]" aria-hidden />
                        </span>
                        <span className="min-w-0 flex-1">{label}</span>
                        <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
                <ul className="rounded-card bg-muted/60 p-1">
                  {phoneAppItems.map(({ href, label, icon: Icon }) => (
                    <li key={href}>
                      <Link href={href} onClick={() => setMenuOpen(false)} className={cn("flex min-h-11 w-full items-center gap-3 rounded-field p-2 text-left text-base font-semibold text-foreground transition-colors hover:bg-muted active:bg-muted", isActive(href) && "text-primary")}>
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-field bg-primary/10 text-primary">
                          <Icon className="size-[18px]" aria-hidden />
                        </span>
                        <span className="min-w-0 flex-1">{label}</span>
                        <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      </Link>
                    </li>
                  ))}
                  {isAdmin && (
                    <li>
                      <Link href="/admin" onClick={() => setMenuOpen(false)} className="flex min-h-11 w-full items-center gap-3 rounded-field p-2 text-left text-base font-semibold text-foreground transition-colors hover:bg-muted active:bg-muted">
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-field bg-warning/15 text-warning-strong">
                          <ShieldAlertIcon className="size-[18px]" aria-hidden />
                        </span>
                        <span className="min-w-0 flex-1">Admin</span>
                        <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      </Link>
                    </li>
                  )}
                  <li>
                    <button type="button" onClick={() => setFeedbackOpen(true)} className="flex min-h-11 w-full items-center gap-3 rounded-field p-2 text-left text-base font-semibold text-foreground transition-colors hover:bg-muted active:bg-muted">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-field bg-primary/10 text-primary">
                        <MessageSquareIcon className="size-[18px]" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">Give feedback</span>
                      <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => setSupportOpen(true)} className="flex min-h-11 w-full items-center gap-3 rounded-field p-2 text-left text-base font-semibold text-foreground transition-colors hover:bg-muted active:bg-muted">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-field bg-primary/10 text-primary">
                        <CoffeeIcon className="size-[18px]" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">Buy me a coffee</span>
                      <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    </button>
                  </li>
                </ul>
                {user && (
                  <button
                    type="button"
                    onClick={() => { setMenuOpen(false); signOut(); }}
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-ring px-5 py-2.5 text-sm font-medium text-primary transition-colors hover:bg-muted"
                  >
                    <LogOutIcon className="size-4" aria-hidden />
                    Sign out
                  </button>
                )}
                <p className="text-center text-xs text-muted-foreground">v{pkg.version}</p>
                {/* Opened on top of the sheet and nested in it, as MariSolat's: a tap
                    inside them is not "outside" the sheet, so it stays behind. */}
                <FeedbackButton dialogOnly open={feedbackOpen} onOpenChange={setFeedbackOpen} />
                <SupportButton dialogOnly open={supportOpen} onOpenChange={setSupportOpen} />
              </DialogContent>
            </Dialog>
          </div>
        </header>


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
            "calc(max(1.25rem, calc(env(safe-area-inset-bottom) + 0.25rem)) + var(--vv-gap, 0px))",
          transition:
            "transform 300ms cubic-bezier(0.34,1.4,0.5,1), opacity 250ms ease",
        }}
        className={cn(
          // MariSolat's margins: 1.25rem from each side (BarBawah.tsx SISI).
          "md:hidden fixed inset-x-5 z-50 flex items-center justify-between gap-3 pointer-events-none",
          fullScreenMobile && "hidden",
          // Slide out of the way while the add-transaction sheet is open
          addOpen && "translate-y-[140%] opacity-0",
        )}
      >
        {lens && (
          <svg aria-hidden width="0" height="0" className="pointer-events-none absolute">
            <filter
              id="bar-lens"
              x="0"
              y="0"
              width={lens.w}
              height={lens.h}
              filterUnits="userSpaceOnUse"
              colorInterpolationFilters="sRGB"
            >
              <feImage href={lens.url} x="0" y="0" width={lens.w} height={lens.h} preserveAspectRatio="none" result="map" />
              <feGaussianBlur in="SourceGraphic" stdDeviation="2.5" result="blur" />
              <feDisplacementMap in="blur" in2="map" scale={LENS_PULL_PX * 2} xChannelSelector="R" yChannelSelector="G" result="bent" />
              <feColorMatrix in="bent" type="saturate" values="1.7" />
            </filter>
          </svg>
        )}
        <nav
          ref={navRef}
          aria-label="Main"
          style={{ backdropFilter: lens ? "url(#bar-lens)" : undefined }}
          className={cn(
            // MariSolat's height, 3.875rem (BarBawah.tsx TINGGI_REM).
            "relative flex h-[3.875rem] flex-1 min-w-0 items-center overflow-hidden rounded-full p-1 pointer-events-auto",
            // MariSolat's glass: the card colour, blurred and saturated. With
            // the lens (Chromium) the fill is thinner, since the filter bends
            // what is behind; with frost only (Safari) it is thicker, so text
            // behind does not compete with the tab labels.
            lens ? "bg-card/60 dark:bg-card/50" : "bg-card/80 dark:bg-card/70",
            "backdrop-blur-[16px] backdrop-saturate-[1.7]",
            "shadow-[var(--glass-shadow),var(--glass-rim)]",
          )}
        >
          {/* Specular sheen: light from the top left across the glass */}
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-full bg-[radial-gradient(120%_90%_at_20%_0%,rgb(255_255_255/0.45),transparent_60%)] dark:bg-[radial-gradient(120%_90%_at_20%_0%,rgb(255_255_255/0.08),transparent_60%)]"
          />
          {/* The lens: clear glass behind the active tab, as iOS draws it.
              Neutral, not tinted; the tab's own icon and label carry the
              colour. */}
          {lensIdx >= 0 && (
            <span
              aria-hidden
              className="pointer-events-none absolute inset-y-1 left-1 z-0"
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
                  "bg-black/[0.07] dark:bg-white/[0.12]",
                  "shadow-[inset_0_1px_0_rgb(255_255_255/0.6)] dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.08)]",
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
