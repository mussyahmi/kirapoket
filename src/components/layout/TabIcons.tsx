import type { ReactElement } from "react";

/*
 * Solid tab icons for the phone bottom bar, as MariSolat draws its own
 * (BarBawah.tsx): filled like SF Symbols on an iOS tab bar. lucide has no
 * filled set, so they are drawn here. The desktop sidebar keeps lucide's
 * outline icons.
 */
export type TabIcon = (p: { className?: string }) => ReactElement;

export const TabHome: TabIcon = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
    <path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z" />
  </svg>
);

// Two opposite arrows: money in and out.
export const TabTransactions: TabIcon = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
    <path d="M3 6h11V2.5L21 8l-7 5.5V10H3z" />
    <path d="M21 14H10v-3.5L3 16l7 5.5V18h11z" />
  </svg>
);

// A hand holding a coin, the solid twin of lucide's HandCoins.
export const TabDebts: TabIcon = ({ className }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
    <path d="M1 11h4v11H1z" />
    <path d="M20 17h-7l-2.09-.73.33-.94L13 16h2.82c.65 0 1.18-.53 1.18-1.18 0-.49-.31-.93-.77-1.11L8.97 11H7v9.02L14 22l8-3c-.01-1.1-.89-2-2-2z" />
    <path
      fillRule="evenodd"
      d="M16 2a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zm0 1.3a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4zm0 1.1a2.1 2.1 0 1 1 0 4.2 2.1 2.1 0 0 1 0-4.2z"
    />
  </svg>
);
