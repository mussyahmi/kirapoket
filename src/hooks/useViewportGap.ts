"use client";

import { useEffect } from "react";

/**
 * Keeps bottom-pinned chrome on screen in the iPhone home-screen web app.
 *
 * Coming back to the app (where the update check also runs, so it looked
 * like the "New version" toast did it), iOS can lay the page out taller
 * than what is visible. `position: fixed; bottom` then lands below the
 * screen: the bar showed only its top half. The visual viewport still
 * knows the real visible area, so the difference is published as
 * `--vv-gap` on <html>, for the bar to lift by.
 *
 * The app scrolls an inner element (#app-scroller), never the document, so
 * a document that has scrolled anyway is put back at the top too, except
 * while typing, when the scroll is iOS keeping the field above the keyboard.
 */
export function useViewportGap() {
  useEffect(() => {
    const vv = window.visualViewport;
    const root = document.documentElement;
    let frame = 0;

    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        // Not while a keyboard is up: then the visible area is meant to be
        // shorter, and the bar should stay behind the keyboard. iOS also
        // scrolls the page itself then, to lift the field being typed in
        // above the keyboard; putting that scroll back hid the field under
        // the keyboard (the Note box), so it is left alone while typing.
        const typing = document.activeElement?.matches("input, textarea, [contenteditable=true]");
        if (!typing && window.scrollY !== 0) window.scrollTo(0, 0);
        const gap = vv && !typing ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
        root.style.setProperty("--vv-gap", `${gap}px`);
      });
    };

    measure();
    // iOS settles its size a moment after resuming, so measure again then.
    const resume = () => {
      if (document.visibilityState !== "visible") return;
      measure();
      setTimeout(measure, 300);
      setTimeout(measure, 1000);
    };
    vv?.addEventListener("resize", measure);
    vv?.addEventListener("scroll", measure);
    window.addEventListener("resize", measure);
    window.addEventListener("orientationchange", measure);
    window.addEventListener("pageshow", resume);
    window.addEventListener("focus", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      cancelAnimationFrame(frame);
      vv?.removeEventListener("resize", measure);
      vv?.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
      window.removeEventListener("orientationchange", measure);
      window.removeEventListener("pageshow", resume);
      window.removeEventListener("focus", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, []);
}
