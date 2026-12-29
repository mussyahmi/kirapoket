"use client";

import { useEffect, useState } from "react";

/**
 * Whether anything has scrolled under the top of the page: the switch for a
 * header that is plain page at the top and glass once content is under it,
 * as iOS 26 draws its navigation bar.
 *
 * Watches the window, or the element with [scrollerId] when the page scrolls
 * inside one (the app's shell does: see `APP_SCROLLER_ID`).
 */
export function useScrolled(scrollerId?: string): boolean {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const el = scrollerId ? document.getElementById(scrollerId) : null;
    const target: HTMLElement | Window = el ?? window;
    const handleScroll = () => {
      const top = el ? el.scrollTop : window.scrollY;
      const height = el ? el.scrollHeight : document.documentElement.scrollHeight;
      const view = el ? el.clientHeight : window.innerHeight;
      // iOS rubber-band overscroll reports positions outside the content,
      // negative at the top: clamped, a bounce at the top reads as the top.
      const currentY = Math.min(Math.max(top, 0), Math.max(0, height - view));
      setScrolled(currentY > 0);
    };
    handleScroll();
    target.addEventListener("scroll", handleScroll, { passive: true });
    return () => target.removeEventListener("scroll", handleScroll);
  }, [scrollerId]);

  return scrolled;
}

/** The header's two states, shared by every sticky top bar. */
// At the top there is no bar at all, as MariSolat's: the page and its wash
// show through untouched.
export const HEADER_PLAIN = "bg-transparent border-transparent";
// Scrolled, MariSolat's glass: the page shows through, blurred and
// saturated, over a hairline at border/60 (soft enough not to read as a
// white line in dark mode). Both states keep a 1px border so nothing shifts.
export const HEADER_GLASS =
  "bg-background/60 backdrop-blur-xl backdrop-saturate-[1.8] border-border/60";
