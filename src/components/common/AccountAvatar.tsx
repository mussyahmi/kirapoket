"use client";

import { useState } from "react";
import { UserRoundIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The account's photo, as MariSolat draws it: the initial on the brand
 * colour underneath, and the photo faded in over it once it has loaded. A
 * photo that fails (offline, a stale Google link) leaves the initial.
 */
export function AccountAvatar({
  photo,
  initial,
  className,
}: {
  photo: string | null;
  initial: string | null;
  className?: string;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  const show = !!photo && failed !== photo;
  const ready = show && loaded === photo;
  return (
    <span
      aria-hidden
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold text-primary-foreground",
        // The brand circle is only for the initial. Under a loaded photo it
        // showed as an orange ring round its anti-aliased edge.
        ready ? "bg-transparent" : "bg-primary",
        className,
      )}
    >
      {!ready && (initial ?? <UserRoundIcon className="size-1/2" />)}
      {show && (
        // eslint-disable-next-line @next/next/no-img-element -- a small external photo; next/image does not fit the static export
        <img
          src={photo}
          alt=""
          referrerPolicy="no-referrer"
          onLoad={() => setLoaded(photo)}
          onError={() => setFailed(photo)}
          className={cn(
            "absolute inset-0 size-full object-cover transition-opacity",
            loaded === photo ? "opacity-100" : "opacity-0",
          )}
        />
      )}
    </span>
  );
}
