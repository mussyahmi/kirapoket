"use client";

import { BACK_HOME, PageTitle } from "@/components/layout/PageTitle";
import { saveFailed } from "@/lib/saveError";
import Link from "next/link";
import Image from "next/image";
import { useState, useEffect, useRef, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import {
  LogOutIcon,
  SunIcon,
  MoonIcon,
  TrashIcon,
  HeartHandshakeIcon,
  SendIcon,
  XCircleIcon,
  StopCircleIcon,
  CheckCircle2Icon,
  ClockIcon,
  PencilIcon,
  ClipboardCheckIcon,
  CameraIcon,
  Loader2Icon,
  ExternalLinkIcon,
  GiftIcon,
  ChevronRightIcon,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useApp } from "@/contexts/AppContext";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { Textarea } from "@/components/ui/textarea";
import { uploadAvatar, removeAvatar } from "@/lib/avatar";
import { InstallAppCard } from "@/components/common/InstallAppCard";
import { OnboardingNextModal } from "@/components/common/OnboardingNextModal";

type ThemeOption = "light" | "dark";

const THEME_OPTIONS: {
  value: ThemeOption;
  label: string;
  icon: React.ElementType;
}[] = [
  { value: "light", label: "Light", icon: SunIcon },
  { value: "dark", label: "Dark", icon: MoonIcon },
];

function SettingsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, signOut, deleteUserAccount } = useAuth();
  const {
    userProfile,
    ownProfile,
    saveUserProfile,
    loadingProfile,
    partnership,
    isViewingPartner,
    isImpersonating,
    invitePartner,
    cancelInvite,
    pausePartnerView,
    resumePartnerView,
    terminatePartnership,
  } = useApp();
  const { resolvedTheme, setTheme } = useTheme();

  const [salaryDay, setSalaryDay] = useState<number | null>(null);
  const [confirmBeforeSaving, setConfirmBeforeSaving] = useState(true);
  const [assistantNotes, setAssistantNotes] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [savingName, setSavingName] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarLightbox, setAvatarLightbox] = useState(false);
  const isReadOnly = mounted && (isViewingPartner || isImpersonating);
  const [signOutDialogOpen, setSignOutDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviting, setInviting] = useState(false);
  const [removePartnerDialogOpen, setRemovePartnerDialogOpen] = useState(false);
  const [onboardingModalOpen, setOnboardingModalOpen] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (userProfile) {
      setSalaryDay(userProfile.salaryDay ?? null);
      setConfirmBeforeSaving(userProfile.confirmBeforeSaving ?? true);
      setAssistantNotes(userProfile.assistantNotes ?? "");
    }
  }, [userProfile]);

  const handleSelectDay = async (day: number) => {
    setSalaryDay(day);
    try {
      await saveUserProfile({ salaryDay: day });
      if (searchParams.get("from") === "onboarding") {
        setOnboardingModalOpen(true);
      }
    } catch (err) {
      toast.error(saveFailed(err, "Couldn't save your salary day."));
    }
  };

  const handleToggleConfirm = async () => {
    const next = !confirmBeforeSaving;
    setConfirmBeforeSaving(next);
    try {
      await saveUserProfile({ confirmBeforeSaving: next });
    } catch (err) {
      toast.error(saveFailed(err, "Couldn't save that setting."));
    }
  };

  const handleSaveNotes = async () => {
    setSavingNotes(true);
    try {
      await saveUserProfile({ assistantNotes: assistantNotes.trim() });
      toast.success("Saved. The assistant will use this from now on.");
    } catch (err) {
      toast.error(
        saveFailed(err, "Couldn't save your notes. Nothing was changed."),
      );
    } finally {
      setSavingNotes(false);
    }
  };

  // Resolved avatar for the signed-in user: uploaded photo wins over Google's
  const avatarSrc = ownProfile?.customPhotoURL ?? user?.photoURL ?? undefined;

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-picking the same file later
    if (!file || !user) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please choose an image file.");
      return;
    }
    setUploadingAvatar(true);
    try {
      const url = await uploadAvatar(user.uid, file);
      await saveUserProfile({ customPhotoURL: url });
      toast.success("Photo updated.");
    } catch {
      toast.error("Couldn't update photo. Please try again.");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (!user) return;
    setUploadingAvatar(true);
    try {
      await removeAvatar(user.uid);
      await saveUserProfile({ customPhotoURL: null });
      toast.success("Photo removed.");
    } catch {
      toast.error("Couldn't remove photo. Please try again.");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const openEditProfile = () => {
    if (isReadOnly) return;
    setNameInput(ownProfile?.displayName ?? user?.displayName ?? "");
    setEditProfileOpen(true);
  };

  const handleSaveName = async () => {
    const trimmed = nameInput.trim();
    if (!trimmed) {
      toast.error("Name can't be empty.");
      return;
    }
    setSavingName(true);
    try {
      await saveUserProfile({ displayName: trimmed });
      setEditProfileOpen(false);
      toast.success("Name updated.");
    } catch (err) {
      toast.error(
        saveFailed(err, "Couldn't update your name. Nothing was changed."),
      );
    } finally {
      setSavingName(false);
    }
  };

  const handleInvitePartner = async () => {
    const email = inviteEmail.trim();
    if (!email) return;
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      toast.error("Please enter a valid email address.");
      return;
    }
    if (email.toLowerCase() === user?.email?.toLowerCase()) {
      toast.error("You can't invite yourself.");
      return;
    }
    setInviting(true);
    try {
      await invitePartner(email);
      setInviteEmail("");
      toast.success(
        "Invite sent. They'll see it when they next open KiraPoket.",
      );
    } catch (err) {
      toast.error(saveFailed(err, "Couldn't send the invite."));
    } finally {
      setInviting(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut();
      toast.success("Signed out.");
    } catch {
      toast.error("Couldn't sign you out. Try again.");
    }
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    try {
      await deleteUserAccount();
    } catch {
      toast.error(
        "Couldn't delete your account. Sign out, sign in again, then try again.",
      );
      setDeleting(false);
      setDeleteDialogOpen(false);
    }
  };

  const getInitials = (name: string | null | undefined) => {
    if (!name) return "?";
    return name
      .split("")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  };

  const partnerName = partnership
    ? partnership.inviterUid === user?.uid
      ? partnership.inviteeEmail
      : (partnership.inviterName ?? partnership.inviterEmail)
    : null;

  return (
    <div className="p-4 md:p-6 max-w-content mx-auto space-y-4 pb-12">
      <PageTitle title="Settings" back={BACK_HOME} />
      {/* Profile */}
      <Card className="bg-gradient-to-br from-primary/10 via-primary/5 to-transparent">
        <CardContent className="flex items-center gap-4 py-6">
          {loadingProfile ? (
            <div className="size-16 shrink-0 rounded-full bg-muted animate-pulse" />
          ) : (
            <button
              type="button"
              onClick={() => avatarSrc && setAvatarLightbox(true)}
              disabled={!avatarSrc}
              aria-label="View photo"
              className="size-16 shrink-0 rounded-full disabled:cursor-default"
            >
              <Avatar className="size-full shadow-e1">
                {avatarSrc ? (
                  <AvatarImage
                    src={avatarSrc}
                    alt={ownProfile?.displayName ?? user?.displayName ?? "User"}
                  />
                ) : null}
                <AvatarFallback
                  className="text-lg font-semibold"
                  delay={avatarSrc ? 600 : undefined}
                >
                  {getInitials(ownProfile?.displayName ?? user?.displayName)}
                </AvatarFallback>
              </Avatar>
            </button>
          )}
          <div className="min-w-0 flex-1">
            {loadingProfile ? (
              <div className="space-y-2">
                <div className="h-4 w-32 rounded-full bg-muted animate-pulse" />
                <div className="h-3 w-44 rounded-full bg-muted animate-pulse" />
              </div>
            ) : (
              <>
                <p className="font-semibold truncate leading-tight">
                  {ownProfile?.displayName ?? user?.displayName ?? "User"}
                </p>
                <p className="text-xs text-muted-foreground truncate">
                  {user?.email}
                </p>
                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={openEditProfile}
                    className="tap-target mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary hover:link-underline"
                  >
                    <PencilIcon className="size-3" /> Edit profile
                  </button>
                )}
              </>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSignOutDialogOpen(true)}
            title="Sign out"
            className="shrink-0 rounded-full p-2 text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors"
          >
            <LogOutIcon className="size-4" />
          </button>
        </CardContent>
      </Card>

      {/* Salary Cycle */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle>Salary cycle</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Select the day your salary arrives each month.
          </p>
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => (
              <button
                key={day}
                type="button"
                onClick={() => {
                  if (isReadOnly) {
                    toast.info("You can't change your partner's salary date.");
                    return;
                  }
                  handleSelectDay(day);
                }}
                className={cn(
                  "h-9 pointer-coarse:h-11 rounded-field text-sm font-medium transition-all",
                  salaryDay === day
                    ? "bg-primary text-primary-foreground shadow-e1 scale-105"
                    : isReadOnly
                      ? "bg-muted text-muted-foreground cursor-not-allowed"
                      : "bg-muted text-foreground hover:bg-muted/70",
                )}
              >
                {day}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {salaryDay ? (
              <>
                Cycle resets on day <strong>{salaryDay}</strong> each month.
                Days 29–31 fall back to the last day of shorter months.
              </>
            ) : (
              "Pick your salary day to start tracking cycles."
            )}
          </p>
        </CardContent>
      </Card>

      {/* Appearance */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle>Appearance</CardTitle>
        </CardHeader>
        <CardContent>
          {mounted ? (
            <div className="grid grid-cols-2 gap-2">
              {THEME_OPTIONS.map(({ value, label, icon: Icon }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setTheme(value)}
                  className={cn(
                    "relative overflow-hidden rounded-field border-2 p-3 text-left transition-all",
                    resolvedTheme === value
                      ? "border-primary"
                      : "border-border hover:border-border/80 hover:bg-muted/40",
                  )}
                >
                  <div
                    className={cn(
                      "mb-2 h-10 rounded-field border",
                      value === "light"
                        ? "bg-white border-zinc-200"
                        : "bg-zinc-900 border-zinc-700",
                    )}
                  >
                    <div
                      className={cn(
                        "m-2 h-2 w-1/2 rounded-full",
                        value === "light" ? "bg-zinc-200" : "bg-zinc-700",
                      )}
                    />
                    <div
                      className={cn(
                        "mx-2 h-1.5 w-3/4 rounded-full",
                        value === "light" ? "bg-zinc-100" : "bg-zinc-800",
                      )}
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <Icon className="size-3.5 text-muted-foreground" />
                    <span className="text-xs font-medium">{label}</span>
                  </div>
                  {resolvedTheme === value && (
                    <div className="absolute top-1.5 right-1.5 size-2 rounded-full bg-primary" />
                  )}
                </button>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {THEME_OPTIONS.map(({ label }) => (
                <div
                  key={label}
                  className="h-20 rounded-field border-2 border-border bg-muted animate-pulse"
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Transactions */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle>Transactions</CardTitle>
        </CardHeader>
        <CardContent>
          <button
            type="button"
            role="switch"
            aria-checked={confirmBeforeSaving}
            onClick={handleToggleConfirm}
            disabled={isReadOnly}
            className="w-full flex items-center justify-between rounded-field border border-border bg-muted/30 px-4 py-3 text-left transition-colors hover:bg-muted/50 disabled:opacity-50"
          >
            <div className="flex items-center gap-3">
              <ClipboardCheckIcon
                className={cn(
                  "size-4 shrink-0",
                  confirmBeforeSaving
                    ? "text-primary"
                    : "text-muted-foreground",
                )}
              />
              <div>
                <p className="text-sm font-medium">Confirm before saving</p>
                <p className="text-xs text-muted-foreground">
                  {confirmBeforeSaving
                    ? "Review a summary and balance changes before saving"
                    : "Save transactions immediately"}
                </p>
              </div>
            </div>
            <div
              className={cn(
                "relative inline-flex h-6 w-11 items-center rounded-full transition-colors shrink-0",
                confirmBeforeSaving ? "bg-primary" : "bg-muted",
              )}
            >
              <span
                className={cn(
                  "inline-block size-4 rounded-full bg-white shadow-e1 transition-transform",
                  confirmBeforeSaving ? "translate-x-6" : "translate-x-1",
                )}
              />
            </div>
          </button>
        </CardContent>
      </Card>

      {/* What the assistant should know, the facts transactions can't show:
          a card reload logged as parking, a spouse who earns separately, a
          commitment that lives outside the app. Without these an assistant
          fills the gaps by guessing. */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle>What the assistant should know</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Things your transactions can&apos;t tell it. How you commute, who
            else earns in your household, anything you pay outside the app, or a
            category that doesn&apos;t mean what its name suggests.
          </p>
          <Textarea
            value={assistantNotes}
            onChange={(e) => setAssistantNotes(e.target.value)}
            aria-label="What the assistant should know"
            disabled={isReadOnly}
            rows={5}
            maxLength={1500}
            placeholder={
              "My RM10 parking entries are card reloads, the real charge is RM4.30 a day.\nMy wife earns separately, so her spending isn't here.\nI'm saving for an emergency fund before investing."
            }
          />
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">
              {assistantNotes.length}/1500
            </p>
            <Button
              size="sm"
              onClick={handleSaveNotes}
              disabled={
                isReadOnly ||
                savingNotes ||
                assistantNotes.trim() === (userProfile?.assistantNotes ?? "")
              }
            >
              {savingNotes ? "Saving..." : "Save"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Partner Access */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle>Partner access</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {!partnership && (
            <>
              <p className="text-xs text-muted-foreground">
                Invite your partner to view each other&apos;s finances in
                read-only mode.
              </p>
              <div className="flex gap-2">
                <Input
                  type="email"
                  aria-label="Your partner's email"
                  placeholder="partner@email.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleInvitePartner()}
                  disabled={inviting || isImpersonating}
                  className="flex-1"
                />
                <Button
                  size="sm"
                  onClick={handleInvitePartner}
                  disabled={inviting || !inviteEmail.trim() || isImpersonating}
                >
                  <SendIcon className="mr-2" />
                  {inviting ? "Sending…" : "Invite"}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                They must have a KiraPoket account with that email.
              </p>
            </>
          )}

          {partnership?.status === "pending" && (
            <div className="space-y-3">
              <div className="flex items-center gap-3 rounded-field bg-warning-soft border border-warning/30 px-4 py-3">
                <span className="size-2 rounded-full bg-warning animate-pulse shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-warning-strong">
                    Waiting for acceptance
                  </p>
                  <p className="text-xs text-warning-strong/80 truncate">
                    {partnership.inviteeEmail}
                  </p>
                </div>
              </div>
              <Button
                size="sm"
                variant="ghost"
                className="text-destructive hover:text-destructive hover:bg-destructive/10 w-full border border-destructive/30"
                disabled={isImpersonating}
                onClick={async () => {
                  await cancelInvite();
                  toast.success("Invite cancelled.");
                }}
              >
                <XCircleIcon className="mr-2" />
                Cancel Invite
              </Button>
            </div>
          )}

          {partnership?.status === "active" && (
            <div className="space-y-3">
              <div className="flex items-center gap-3 rounded-field bg-success-soft border border-success/25 px-4 py-3">
                <CheckCircle2Icon className="size-4 text-success shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-success-strong">
                    Connected
                  </p>
                  <p className="text-xs text-success truncate">{partnerName}</p>
                </div>
              </div>
              {isViewingPartner ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full"
                  disabled={isImpersonating}
                  onClick={() => {
                    pausePartnerView();
                    toast.success("Switched back to your data.");
                  }}
                >
                  <StopCircleIcon className="mr-2" />
                  Stop Viewing
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full"
                  disabled={isImpersonating}
                  onClick={() => {
                    resumePartnerView();
                    toast.success("Viewing partner's finances.");
                  }}
                >
                  <HeartHandshakeIcon className="mr-2" />
                  View Partner&apos;s Finances
                </Button>
              )}
              {!isViewingPartner && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-destructive hover:text-destructive hover:bg-destructive/10 w-full border border-destructive/30"
                  disabled={isImpersonating}
                  onClick={() => setRemovePartnerDialogOpen(true)}
                >
                  <StopCircleIcon className="mr-2" />
                  Remove Partner Access
                </Button>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Install App */}
      <InstallAppCard />

      {/* What's new, the same card MariSolat has on Tetapan: one row, the
          running version underneath. The footer link alone was a bare version
          number nobody knew to tap. */}
      <Card className="py-0">
        <Link
          href="/whats-new"
          className="flex items-center gap-3 p-5 transition-colors hover:bg-muted/50"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-field bg-primary/10 text-primary">
            <GiftIcon className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">What&apos;s new</span>
            <span className="block text-xs text-muted-foreground">
              Version {process.env.NEXT_PUBLIC_APP_VERSION}
            </span>
          </span>
          <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
        </Link>
      </Card>

      {/* Other apps, the only place KiraPoket points to another app, mirroring
          MariSolat's "Aplikasi lain" on its Tetapan page. Settings is where
          people come to learn about the app itself; a promo on Home or in the
          transaction flow would get between them and their money. Outside the
          read-only guard so partners see it too. */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle>Other apps</CardTitle>
        </CardHeader>
        <CardContent>
          <a
            href="https://marisolat.web.app"
            target="_blank"
            rel="noopener noreferrer"
            className="group w-full flex items-center justify-between gap-3 rounded-field border border-border bg-muted/30 px-4 py-3 text-left transition-colors hover:bg-muted/50"
          >
            <div className="flex items-center gap-3 min-w-0">
              {/* MariSolat's maskable icon (full-bleed, copied from its
                  public/) rather than the regular one, which has white corners
                  baked in that show against the dark theme. */}
              <Image
                // ?v= busts the service worker's cache-first copy and the
                // browser cache when MariSolat's logo changes. Bump it with
                // the file.
                src="/marisolat-icon.png?v=2"
                alt=""
                width={36}
                height={36}
                className="size-9 shrink-0 rounded-field"
              />
              <div className="min-w-0">
                <p className="text-sm font-medium">MariSolat</p>
                <p className="text-xs text-muted-foreground">
                  Prayer times, Qibla and tasbih in one app
                </p>
              </div>
            </div>
            <ExternalLinkIcon className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground" />
          </a>
        </CardContent>
      </Card>

      {!isReadOnly && (
        <>
          <Separator />

          <Card className="border-destructive/30">
            <CardHeader className="pb-3">
              <CardTitle className="text-destructive text-sm">
                Danger Zone
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-muted-foreground">
                Permanently deletes your account, all transactions, accounts,
                and categories. Cannot be undone.
              </p>
              <Button
                variant="ghost"
                size="sm"
                className="w-full gap-2 border border-destructive/40 text-destructive hover:bg-destructive hover:text-white hover:border-destructive"
                onClick={() => setDeleteDialogOpen(true)}
              >
                <TrashIcon />
                Delete Account
              </Button>
            </CardContent>
          </Card>
        </>
      )}

      <p className="text-center text-xs text-muted-foreground pb-2 space-x-2">
        <span>KiraPoket &copy; {new Date().getFullYear()}</span>
        <span>·</span>
        <Link
          href="/whats-new"
          className="hover:text-muted-foreground transition-colors"
        >
          v{process.env.NEXT_PUBLIC_APP_VERSION}
        </Link>
        <span>·</span>
        <Link
          href="/privacy"
          className="hover:text-muted-foreground transition-colors"
        >
          Privacy Policy
        </Link>
      </p>

      <Dialog open={avatarLightbox} onOpenChange={setAvatarLightbox}>
        <DialogContent className="p-0 border-0 bg-transparent shadow-none max-w-xs">
          {avatarSrc && (
            <div className="relative overflow-hidden rounded-panel">
              <img src={avatarSrc} alt="" className="w-full object-cover" />
              <span
                aria-hidden
                className="pointer-events-none absolute inset-0 rounded-panel shadow-[inset_0_0_0_1px_rgb(0_0_0/0.10)]"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Sheet
        open={editProfileOpen}
        onOpenChange={(o) =>
          !savingName && !uploadingAvatar && setEditProfileOpen(o)
        }
      >
        <SheetContent
          side="bottom"
          className="rounded-t-sheet p-0 sm:mx-auto sm:max-w-md"
        >
          <SheetHeader className="border-b shrink-0">
            <SheetTitle>Edit profile</SheetTitle>
          </SheetHeader>
          <div className="px-4 pt-6 pb-6 space-y-6">
            {/* Photo */}
            <div className="flex flex-col items-center gap-3">
              <button
                type="button"
                onClick={() => avatarSrc && setAvatarLightbox(true)}
                disabled={!avatarSrc}
                aria-label="View photo"
                className="size-28 shrink-0 rounded-full disabled:cursor-default"
              >
                <Avatar className="size-full shadow-e1">
                  {avatarSrc ? (
                    <AvatarImage
                      src={avatarSrc}
                      alt={
                        ownProfile?.displayName ?? user?.displayName ?? "User"
                      }
                    />
                  ) : null}
                  <AvatarFallback
                    className="text-2xl font-semibold"
                    delay={avatarSrc ? 600 : undefined}
                  >
                    {getInitials(ownProfile?.displayName ?? user?.displayName)}
                  </AvatarFallback>
                </Avatar>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleAvatarChange}
              />
              <div className="flex flex-col items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingAvatar}
                >
                  {uploadingAvatar ? (
                    <Loader2Icon className="animate-spin" />
                  ) : (
                    <CameraIcon />
                  )}
                  Change photo
                </Button>
                {ownProfile?.customPhotoURL && (
                  <button
                    type="button"
                    onClick={handleRemoveAvatar}
                    disabled={uploadingAvatar}
                    className="tap-target inline-flex items-center text-xs text-muted-foreground/70 hover:text-destructive transition-colors disabled:opacity-60"
                  >
                    {user?.photoURL ? "Use Google photo" : "Remove photo"}
                  </button>
                )}
              </div>
            </div>

            {/* Name */}
            <div className="space-y-2">
              <Label htmlFor="displayName">Display name</Label>
              <Input
                id="displayName"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSaveName();
                }}
                disabled={savingName}
                placeholder="Your name"
              />
            </div>

            <Button
              className="w-full"
              onClick={handleSaveName}
              disabled={savingName || !nameInput.trim()}
            >
              {savingName ? "Saving…" : "Save"}
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      <Dialog
        open={removePartnerDialogOpen}
        onOpenChange={setRemovePartnerDialogOpen}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove partner access?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            You and your partner will no longer be able to view each
            other&apos;s finances. This cannot be undone.
          </p>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setRemovePartnerDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive-solid"
              onClick={async () => {
                setRemovePartnerDialogOpen(false);
                await terminatePartnership();
                toast.success("Partner access removed.");
              }}
            >
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={signOutDialogOpen} onOpenChange={setSignOutDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Sign out?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            You&apos;ll need to sign in again to access your data.
          </p>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setSignOutDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button onClick={handleSignOut}>Sign out</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={deleteDialogOpen}
        onOpenChange={(o) => !deleting && setDeleteDialogOpen(o)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete account?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            All your data will be permanently deleted. This action{" "}
            <strong>cannot be undone</strong>.
          </p>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDeleteDialogOpen(false)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              variant="destructive-solid"
              onClick={handleDeleteAccount}
              disabled={deleting}
            >
              {deleting ? "Deleting..." : "Yes, delete everything"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <OnboardingNextModal
        open={onboardingModalOpen}
        onClose={() => setOnboardingModalOpen(false)}
        completedStep="Salary day set"
        nextStep="Add your first account"
        nextDescription="Track your cash, bank, and e-wallet balances."
        ctaLabel="Add account"
        ctaHref="/accounts?from=onboarding"
      />
    </div>
  );
}

export default function SettingsPageWrapper() {
  return (
    <Suspense>
      <SettingsPage />
    </Suspense>
  );
}
