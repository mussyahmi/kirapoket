"use client";

import { useState, useEffect } from "react";
import { DownloadIcon, ShareIcon, PlusSquareIcon } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function InstallAppCard() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isIos, setIsIos] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    // Already installed as PWA
    if (window.matchMedia("(display-mode: standalone)").matches) {
      setIsInstalled(true);
      return;
    }

    // Detect iOS Safari
    const ua = navigator.userAgent;
    const ios = /iphone|ipad|ipod/i.test(ua);
    // navigator.standalone is an Apple extension; undefined on non-iOS
    const standalone = (navigator as Navigator & { standalone?: boolean })
      .standalone;
    if (ios && !standalone) {
      setIsIos(true);
    }

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const visible = !isInstalled && (!!deferredPrompt || isIos);

  /**
   * Scroll here when arrived at by `#install`.
   *
   * The browser and the router both look for the anchor as soon as the route
   * renders, and at that moment this card is still null: whether to show it
   * depends on checks that only finish after mount. By the time the element
   * exists, the scroll has already been attempted and abandoned. So the card
   * does it itself, once, at the point it knows it is on screen.
   */
  useEffect(() => {
    if (!visible) return;
    if (window.location.hash !== "#install") return;
    const el = document.getElementById("install");
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [visible]);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    setInstalling(true);
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") setIsInstalled(true);
    setDeferredPrompt(null);
    setInstalling(false);
  };

  // Nothing to show
  if (!visible) return null;

  return (
    // Anchored so a nudge elsewhere can link straight here. `scroll-mt` keeps
    // the heading clear of the sticky header on arrival.
    <Card id="install" className="scroll-mt-24">
      <CardHeader>
        <CardTitle>Install App</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {deferredPrompt ? (
          <>
            <p className="text-sm text-muted-foreground">
              Install KiraPoket on your device for quick access, no browser bar,
              works offline.
            </p>
            <Button
              className="w-full gap-2"
              onClick={handleInstall}
              disabled={installing}
            >
              <DownloadIcon />
              {installing ? "Installing…" : "Add to Home Screen"}
            </Button>
          </>
        ) : isIos ? (
          <>
            <p className="text-sm text-muted-foreground">
              Install KiraPoket on your iPhone for quick access, no browser bar,
              works offline.
            </p>
            <ol className="space-y-2 text-sm">
              <li className="flex items-center gap-3">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary text-xs font-semibold">
                  1
                </span>
                {/* The icon sits inside the quotes, as one inline-flex unit,
                    so it centres on the text and matches step 2. */}
                <span>
                  Tap the{" "}
                  <strong className="inline-flex items-center align-bottom">
                    &ldquo;
                    <ShareIcon className="mr-1 size-3.5 shrink-0" />
                    Share&rdquo;
                  </strong>
                  {" button"} in Safari&apos;s toolbar
                </span>
              </li>
              <li className="flex items-center gap-3">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary text-xs font-semibold">
                  2
                </span>
                <span>
                  Scroll and tap{" "}
                  <strong className="inline-flex items-center align-bottom">
                    &ldquo;
                    <PlusSquareIcon className="mr-1 size-3.5 shrink-0" />
                    Add to Home Screen&rdquo;
                  </strong>
                </span>
              </li>
              <li className="flex items-center gap-3">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary text-xs font-semibold">
                  3
                </span>
                <span>
                  Tap <strong>&ldquo;Add&rdquo;</strong> to confirm
                </span>
              </li>
            </ol>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
