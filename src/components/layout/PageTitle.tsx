import Link from "next/link";
import { ChevronLeftIcon, PlusIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A page's own heading, as MariSolat's `TajukHalaman`: the phone's top bar
 * carries only the logo, the theme switch and the account photo, so each
 * page except Home names itself here, big and left-aligned, and scrolls away
 * with the content. Inner pages (not one of the bottom tabs) get a
 * "‹ Home" link above it, as MariSolat's `PautanKembali`; the browser's own
 * back still works.
 *
 * On desktop the sidebar is the way back, so the link is phone only and the
 * title keeps the desktop heading size.
 */
export function PageTitle({
  title,
  back,
  action,
  desktopAction,
  className,
}: {
  title: string;
  /** Where the "‹" link goes and what it says; inner pages only. */
  back?: { href: string; label: string };
  /** Phone only: the page's own action, in line on the right of the title. */
  action?: React.ReactNode;
  /** Desktop only: the page's own action, on the right of the heading. */
  desktopAction?: React.ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("space-y-1", className)}>
      {back && (
        <Link
          href={back.href}
          className="-ml-1 inline-flex min-h-9 items-center gap-0.5 pr-2 text-sm font-semibold text-primary pointer-coarse:min-h-11 md:hidden"
        >
          <ChevronLeftIcon className="size-4" aria-hidden />
          {back.label}
        </Link>
      )}
      <div className="flex items-center justify-between gap-3">
        <h1 className="min-w-0 text-3xl font-bold tracking-tight text-foreground md:text-xl md:font-semibold md:tracking-normal">
          {title}
        </h1>
        {action && <div className="shrink-0 md:hidden">{action}</div>}
        {desktopAction && (
          <div className="ml-auto hidden shrink-0 md:block">{desktopAction}</div>
        )}
      </div>
    </header>
  );
}

/** The usual back link of an inner page. */
export const BACK_HOME = { href: "/home", label: "Home" };

/**
 * A page's Add beside its title on a phone: the glass + circle the top bar
 * used to hold, never a second solid orange button next to the bottom bar's
 * + circle.
 */
export function TitleAdd({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="relative flex size-11 items-center justify-center rounded-full border border-black/[0.06] bg-white/20 text-primary shadow-[var(--shadow-e4),var(--shadow-lit)] backdrop-blur-sm backdrop-saturate-[2.2] active:scale-95 dark:border-white/[0.06] dark:bg-white/[0.04]"
    >
      <PlusIcon className="size-6" />
    </button>
  );
}
