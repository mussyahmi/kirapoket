"use client";

import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { PlusIcon } from "lucide-react";

/** Where the phone's top bar keeps a page's own action, left of the account button. */
export const HEADER_ACTION_ID = "header-action";

const noop = () => () => {};

/**
 * A page's Add, in the phone's top bar beside the account button, as an
 * iOS navigation bar keeps it: always in reach however long the list, and
 * never a second solid orange button next to the + circle. The top bar is
 * phone only, so the page keeps its own Add for the desktop.
 */
export function HeaderAdd({ label, onClick }: { label: string; onClick: () => void }) {
  const target = useSyncExternalStore(
    noop,
    () => document.getElementById(HEADER_ACTION_ID),
    () => null,
  );
  if (!target) return null;
  return createPortal(
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="relative flex size-11 items-center justify-center rounded-full border border-black/[0.06] bg-white/20 text-primary shadow-[var(--shadow-e4),var(--shadow-lit)] backdrop-blur-sm backdrop-saturate-[2.2] active:scale-95 dark:border-white/[0.06] dark:bg-white/[0.04]"
    >
      <PlusIcon className="size-6" />
    </button>,
    target,
  );
}
