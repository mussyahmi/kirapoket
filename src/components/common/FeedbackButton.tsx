"use client";

import { useState } from "react";
import { ExternalLinkIcon, MessageSquareIcon } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

interface FeedbackButtonProps {
  className?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  dialogOnly?: boolean;
}

export default function FeedbackButton({
  className,
  open: controlledOpen,
  onOpenChange,
  dialogOnly,
}: FeedbackButtonProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);

  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = onOpenChange ?? setUncontrolledOpen;

  function openFeedbackBoard() {
    setOpen(false);
    setTimeout(() => {
      window.open("https://insigh.to/b/kirapoket", "_blank");
    }, 150);
  }

  return (
    <>
      {!dialogOnly && (
        <button
          onClick={() => setOpen(true)}
          title="Give feedback"
          className={className}
        >
          <MessageSquareIcon className="size-4 shrink-0" />
          Give Feedback
        </button>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        {/* MariSolat's layout (MaklumBalas.tsx): centred on a phone, and two
            full-width pills stacked, as the iOS and Android apps do it. */}
        <DialogContent className="max-w-sm">
          <DialogHeader className="text-center sm:text-left">
            <DialogTitle className="text-2xl font-bold leading-tight">
              Give feedback
            </DialogTitle>
            <DialogDescription className="leading-relaxed">
              Help us improve KiraPoket. Share your thoughts, report issues, or
              suggest new features on our feedback board.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Button onClick={openFeedbackBoard} className="h-11 w-full rounded-full">
              Open feedback board
              <ExternalLinkIcon aria-hidden />
            </Button>
            <Button
              variant="outline"
              onClick={() => setOpen(false)}
              className="h-11 w-full rounded-full border-ring dark:border-ring"
            >
              Cancel
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
