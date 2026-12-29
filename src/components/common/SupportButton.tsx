"use client";

import Image from "next/image";

import { useState } from "react";
import { CoffeeIcon, ChevronLeftIcon, ChevronRightIcon, ExternalLinkIcon } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

interface SupportButtonProps {
  className?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  dialogOnly?: boolean;
}

const QR_ITEMS = [
  {
    label: "DuitNow QR",
    src: "/duitnow-qr.png",
    alt: "DuitNow QR",
    caption: <span>Any banking app</span>,
  },
  {
    label: "Buy Me a Coffee",
    src: "/buymeacoffee-qr.png",
    alt: "Buy Me a Coffee QR",
    // MariSolat's caption (Footer.tsx): the link itself, not "click here".
    caption: (
      <a
        href="https://buymeacoffee.com/mustafasyahmi"
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center gap-1.5 text-primary transition-opacity hover:opacity-80"
      >
        Open link
        <ExternalLinkIcon className="size-3.5" aria-hidden />
      </a>
    ),
  },
];

export default function SupportButton({
  className,
  open: controlledOpen,
  onOpenChange,
  dialogOnly,
}: SupportButtonProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = onOpenChange ?? setUncontrolledOpen;

  const active = QR_ITEMS[activeIndex];

  return (
    <>
      {!dialogOnly && (
        <button onClick={() => setOpen(true)} className={className}>
          <CoffeeIcon className="size-4 shrink-0" />
          Buy Me a Coffee
        </button>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        {/* MariSolat's layout (Footer.tsx): centred on a phone, the code
            straight on the dialog with no box around it. */}
        <DialogContent className="max-w-sm sm:!max-w-2xl">
          <DialogHeader className="text-center sm:text-left">
            <DialogTitle className="text-2xl font-bold leading-tight">
              Buy me a coffee
            </DialogTitle>
            <DialogDescription className="leading-relaxed">
              KiraPoket is free and has no ads. If it&apos;s useful to you, scan
              either code below.
            </DialogDescription>
          </DialogHeader>

          {/* Phone: one code at a time, so it is big enough to scan */}
          <div className="sm:hidden flex flex-col items-center gap-4 pt-2">
            <div className="w-full text-center">
              <p className="text-sm font-semibold text-muted-foreground">{active.label}</p>
              <Image
                src={active.src}
                alt={active.alt}
                width={320}
                height={320}
                sizes="(max-width: 640px) 80vw, 320px"
                className="mx-auto mt-2 h-auto w-full max-w-[17rem] rounded-field"
                draggable={false}
              />
              <p className="mt-3 text-sm text-muted-foreground">{active.caption}</p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                disabled={activeIndex === 0}
                aria-label="Previous code"
                className="grid size-11 place-items-center rounded-full disabled:opacity-30"
              >
                <span aria-hidden className="grid size-7 place-items-center rounded-full bg-muted">
                  <ChevronLeftIcon className="size-4" />
                </span>
              </button>
              <div className="flex gap-2">
                {QR_ITEMS.map((_, i) => (
                  <button
                    key={i}
                    onClick={() => setActiveIndex(i)}
                    aria-label={`Show QR ${i + 1}`}
                    className="grid place-items-center p-2 pointer-coarse:p-3"
                  >
                    {/* the dot stays small; the hit area around it does not */}
                    <span
                      aria-hidden
                      className={`size-2 rounded-full transition-colors ${i === activeIndex ? "bg-primary" : "bg-muted-foreground/30"}`}
                    />
                  </button>
                ))}
              </div>
              <button
                onClick={() =>
                  setActiveIndex((i) => Math.min(QR_ITEMS.length - 1, i + 1))
                }
                disabled={activeIndex === QR_ITEMS.length - 1}
                aria-label="Next code"
                className="grid size-11 place-items-center rounded-full disabled:opacity-30"
              >
                <span aria-hidden className="grid size-7 place-items-center rounded-full bg-muted">
                  <ChevronRightIcon className="size-4" />
                </span>
              </button>
            </div>
          </div>

          {/* sm+: 2-col grid */}
          <div className="hidden sm:grid grid-cols-2 gap-8 pt-2">
            {QR_ITEMS.map((item) => (
              <div key={item.label} className="text-center">
                <p className="text-sm font-semibold text-muted-foreground">{item.label}</p>
                <Image
                  src={item.src}
                  alt={item.alt}
                  width={320}
                  height={320}
                  sizes="(max-width: 640px) 80vw, 320px"
                  className="mt-2 h-auto w-full rounded-field"
                  draggable={false}
                />
                <p className="mt-3 text-sm text-muted-foreground">{item.caption}</p>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
