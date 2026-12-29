"use client";

import { useRouter } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import PullToRefresh from "@/components/common/PullToRefresh";
import { HEADER_GLASS, HEADER_PLAIN, useScrolled } from "@/hooks/useScrolled";
import { cn } from "@/lib/utils";

/**
 * A standalone page outside the app (What's new, Privacy): a Back button and
 * the theme toggle in a header that stays put, plain at the top and glass
 * once content scrolls under it, the same as the app's own header.
 */
export default function BackPageLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const scrolled = useScrolled();

  return (
    <div className="min-h-screen flex flex-col">
      <header
        className={cn(
          "sticky top-0 z-40 flex items-center justify-between px-4 py-3 border-b",
          "transition-[background-color,border-color,backdrop-filter] duration-300 motion-reduce:transition-none",
          scrolled ? HEADER_GLASS : HEADER_PLAIN,
        )}
      >
        <button
          type="button"
          onClick={() =>
            window.history.length > 1 ? router.back() : router.push("/")
          }
          className="flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeftIcon className="size-4" />
          Back
        </button>
        <ThemeToggle />
      </header>
      <main className="flex-1">
        <PullToRefresh
          onRefresh={async () => {
            await new Promise((r) => setTimeout(r, 300));
            window.location.reload();
          }}
        >
          {children}
        </PullToRefresh>
      </main>
    </div>
  );
}
