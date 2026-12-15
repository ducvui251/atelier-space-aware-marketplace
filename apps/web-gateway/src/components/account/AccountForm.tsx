"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ChevronDown, Info } from "lucide-react";
import { AdminPageTitle } from "@/components/admin/AdminPageTitle";
import { ArtistAvatarUpload } from "./ArtistAvatarUpload";
import { useAuth } from "@/lib/client/hooks";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Field } from "@/components/ui/field";
import { cn, ROUND_FIELDS } from "@/lib/utils";

const accountSchema = z.object({
  fullName: z.string().trim().min(1, "Full name is required"),
  phone: z.string().trim().optional(),
  bio: z.string().trim().optional(),
  portfolioUrl: z
    .string()
    .trim()
    .url("Invalid URL")
    .optional()
    .or(z.literal("")),
  originPostalCode: z.string().trim().optional(),
  originCountry: z.string().trim().max(2).optional(),
  originPhone: z.string().trim().optional(),
  originEmail: z.string().trim().email("Invalid email").optional().or(z.literal("")),
  originState: z.string().trim().optional(),
});

type AccountFormValues = z.infer<typeof accountSchema>;

/** A frosted card, so each column reads as one block over the page's blurred backdrop. */
const PANEL = "rounded-2xl border border-border bg-surface p-6 shadow-lg backdrop-blur-xl sm:p-8";

/** Up to two initials for the round badge beside the name ("Vu Duck vui" → "VV"). */
function initials(name: string) {
  const words = name.trim().split(/[\s@.]+/).filter(Boolean);
  const picked = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return picked.map((word) => word[0]!.toUpperCase()).join("") || "?";
}

/**
 * `passwordPanel` (the change-password form) is behind a "Change password" button next to Save changes and drops down under the
 * buttons; an admin does not get it. `aside` (the delivery addresses) goes in the right-hand column beside the profile for a buyer.
 * An artist's profile form is long and the avatar already takes the right column, so there it goes full width under both:
 * beside a form that tall it would float half way down, away from both.
 */
export function AccountForm({ aside, passwordPanel }: { aside?: React.ReactNode; passwordPanel?: React.ReactNode } = {}) {
  const { currentUser, currentArtist, updateProfile, refreshUser } = useAuth();
  const [savedMessage, setSavedMessage] = React.useState<string | null>(null);
  const [formError, setFormError] = React.useState<string | null>(null);
  // Where the Change password panel floats (fixed to the viewport, so opening it never lengthens the page); null = closed.
  const [passwordAt, setPasswordAt] = React.useState<React.CSSProperties | null>(null);
  const passwordOpen = passwordAt !== null;

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<AccountFormValues>({
    resolver: zodResolver(accountSchema),
    defaultValues: {
      fullName: currentUser?.fullName ?? "",
      phone: currentUser?.phone ?? "",
      bio: currentArtist?.bio ?? "",
      portfolioUrl: currentArtist?.portfolioUrl ?? "",
      originPostalCode: currentArtist?.originPostalCode ?? "",
      originCountry: currentArtist?.originCountry ?? "",
      originPhone: currentArtist?.originPhone ?? "",
      originEmail: currentArtist?.originEmail ?? "",
      originState: currentArtist?.originState ?? "",
    },
  });

  // Opens under the button (or above it when there is more room there), never taller than the space it has.
  function togglePassword(button: HTMLElement) {
    if (passwordOpen) return setPasswordAt(null);
    const r = button.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - 24;
    const left = Math.max(16, Math.min(r.left, window.innerWidth - 512 - 16));
    setPasswordAt(below >= 380 || below >= r.top - 24 ? { left, top: r.bottom + 12, maxHeight: below } : { left, bottom: window.innerHeight - r.top + 12, maxHeight: r.top - 24 });
  }

  // Escape, a press anywhere outside the panel and its button, or scrolling/resizing the page closes it (a fixed panel would drift off its button).
  React.useEffect(() => {
    if (!passwordOpen) return;
    const close = () => setPasswordAt(null);
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && close();
    const onPress = (event: PointerEvent) => {
      if (!(event.target as Element).closest("#change-password-panel, [aria-controls='change-password-panel']")) close();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPress);
    window.addEventListener("scroll", close);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPress);
      window.removeEventListener("scroll", close);
      window.removeEventListener("resize", close);
    };
  }, [passwordOpen]);

  if (!currentUser) return null;
  // Change password is for people with an ordinary account; an admin does not get it here.
  const password = currentUser.role === "admin" ? null : passwordPanel;

  async function onSubmit(values: AccountFormValues) {
    setSavedMessage(null);
    setFormError(null);
    const result = await updateProfile({
      fullName: values.fullName,
      phone: values.phone,
      bio: values.bio,
      portfolioUrl: values.portfolioUrl,
      originPostalCode: values.originPostalCode,
      originCountry: values.originCountry,
      originPhone: values.originPhone,
      originEmail: values.originEmail,
      originState: values.originState,
    });
    if ("error" in result) {
      setFormError(result.error);
      return;
    }
    setSavedMessage("Profile changes saved.");
  }

  const avatar = currentArtist ? (
    <div className="order-first lg:order-none">
      <ArtistAvatarUpload
        currentImageUrl={currentArtist.imageUrl}
        onUploaded={() => void refreshUser()}
      />
    </div>
  ) : null;

  // The frosted card, initials and dividers belong to the buyer's and admin's page. An artist's profile sits in the
  // workspace and keeps its plain layout there.
  const card = !currentArtist;

  return (
    <>
    <div className={cn("grid gap-10", card && "items-start gap-8 lg:gap-10", (avatar || aside) && "lg:grid-cols-2")}>
      <div className={card ? PANEL : undefined}>
        {card ? (
          <>
            <div className="flex items-center gap-4">
              <span
                aria-hidden
                className="grid size-16 shrink-0 place-items-center rounded-full border border-border bg-primary/80 font-display text-h3 text-primary-foreground shadow-md"
              >
                {initials(currentUser.fullName || currentUser.email)}
              </span>
              <div className="min-w-0">
                <p className="eyebrow text-muted-foreground">Profile</p>
                <AdminPageTitle inlineClassName="mt-1 truncate font-display text-h3 text-foreground">Your account</AdminPageTitle>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="capitalize">
                    {currentUser.role}
                  </Badge>
                  <span className="truncate text-body-sm text-muted-foreground">{currentUser.email}</span>
                </div>
              </div>
            </div>
            <div className="my-6 h-px bg-border" aria-hidden />
          </>
        ) : (
          <>
            {/* in the artist workspace this goes up into the header */}
            <AdminPageTitle inlineClassName="font-display text-h2 text-foreground">Your account</AdminPageTitle>
            <div className="mt-3 flex items-center gap-2">
              <Badge variant="outline" className="capitalize">
                {currentUser.role}
              </Badge>
              <span className="text-body-sm text-muted-foreground">{currentUser.email}</span>
            </div>
          </>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className={cn("flex flex-col gap-4", card ? cn("[&_button]:rounded-full", ROUND_FIELDS) : "mt-8 max-w-lg")}>
          {formError ? (
            <p
              role="alert"
              className="rounded-md border border-destructive bg-destructive-soft px-3 py-2 text-body-sm text-destructive-foreground"
            >
              {formError}
            </p>
          ) : null}
          {savedMessage ? (
            <p
              role="status"
              className="rounded-md border border-success bg-success-soft px-3 py-2 text-body-sm text-success-foreground"
            >
              {savedMessage}
            </p>
          ) : null}

          <Field label="Full name" error={errors.fullName?.message}>
            <Input {...register("fullName")} className={cn(errors.fullName && "border-destructive")} />
          </Field>

          <Field label="Phone number" error={errors.phone?.message}>
            <Input {...register("phone")} />
          </Field>

          {currentArtist ? (
            <>
              <Field label="Bio" error={errors.bio?.message}>
                <textarea
                  {...register("bio")}
                  rows={4}
                  className="focus-ring w-full rounded-md border border-border bg-surface px-4 py-2.5 text-body text-foreground"
                />
              </Field>
              <Field label="Portfolio URL" error={errors.portfolioUrl?.message}>
                <Input
                  {...register("portfolioUrl")}
                  placeholder="https://…"
                  className={cn(errors.portfolioUrl && "border-destructive")}
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Shipping origin postal code" error={errors.originPostalCode?.message}>
                  <Input
                    {...register("originPostalCode")}
                    placeholder="e.g. 100000"
                    className={cn(errors.originPostalCode && "border-destructive")}
                  />
                </Field>
                <Field label="Shipping origin country" error={errors.originCountry?.message}>
                  <Input
                    {...register("originCountry")}
                    placeholder="2-letter code, e.g. US"
                    maxLength={2}
                    className={cn(errors.originCountry && "border-destructive")}
                  />
                </Field>
                <Field label="Shipping origin state/province (if applicable)" error={errors.originState?.message}>
                  <Input
                    {...register("originState")}
                    placeholder="e.g. CA"
                    className={cn(errors.originState && "border-destructive")}
                  />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Shipping origin phone" error={errors.originPhone?.message}>
                  <Input
                    {...register("originPhone")}
                    placeholder="+1 415 555 0100"
                    className={cn(errors.originPhone && "border-destructive")}
                  />
                </Field>
                <Field label="Shipping origin email" error={errors.originEmail?.message}>
                  <Input
                    {...register("originEmail")}
                    placeholder="you@example.com"
                    className={cn(errors.originEmail && "border-destructive")}
                  />
                </Field>
              </div>
              {!watch("originPhone") || !watch("originEmail") ? (
                <div className="-mt-2 flex items-start gap-2 rounded-md border border-warning-soft bg-warning-soft/50 px-3 py-2.5 text-caption text-warning-foreground">
                  <Info className="mt-0.5 size-3.5 shrink-0" />
                  <p>
                    Add a shipping origin phone and email — some carriers (e.g. USPS) require both to calculate real rates and purchase a label.
                  </p>
                </div>
              ) : null}
            </>
          ) : null}

          <div className={card ? "mt-4 flex flex-wrap items-center gap-3 border-t border-border pt-6" : "mt-2 grid gap-4 sm:grid-cols-2"}>
            <Button type="submit">Save changes</Button>
            {password ? (
              <Button type="button" variant="outline" aria-expanded={passwordOpen} aria-controls="change-password-panel" onClick={(event) => togglePassword(event.currentTarget)}>
                Change password
                <ChevronDown className={cn("size-4 transition-transform duration-150", passwordOpen && "rotate-180")} aria-hidden />
              </Button>
            ) : null}
          </div>
        </form>
      </div>

      {avatar}
      {avatar || !aside ? null : <div className={cn(PANEL, "empty:hidden")}>{aside}</div>}
    </div>
    {avatar && aside ? <div className={cn(PANEL, "mt-10 empty:hidden")}>{aside}</div> : null}
    {/* Fixed to the viewport, so it floats over what is below instead of pushing it: opening it never lengthens the page (no scrollbar appears, nothing jumps). It sits outside the frosted card on purpose: a backdrop-filter ancestor would make "fixed" count from the card and drop the panel far below its button. */}
    {password && passwordAt ? (
      <div
        id="change-password-panel"
        role="dialog"
        aria-label="Change password"
        style={passwordAt}
        className="fixed z-50 w-[min(32rem,calc(100vw-2rem))] overflow-y-auto rounded-lg border border-border bg-surface p-5 shadow-lg backdrop-blur-xl animate-in fade-in-0 duration-200"
      >
        {password}
      </div>
    ) : null}
    </>
  );
}
