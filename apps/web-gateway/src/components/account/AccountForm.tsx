"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Info } from "lucide-react";
import { ArtistAvatarUpload } from "./ArtistAvatarUpload";
import { useAuth } from "@/lib/client/hooks";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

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

/** `aside` goes in the right-hand column (under the artist's avatar when there is one), beside the profile. */
export function AccountForm({ aside }: { aside?: React.ReactNode } = {}) {
  const { currentUser, currentArtist, updateProfile, refreshUser } = useAuth();
  const [savedMessage, setSavedMessage] = React.useState<string | null>(null);
  const [formError, setFormError] = React.useState<string | null>(null);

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

  if (!currentUser) return null;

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

  return (
    <div className={cn("grid gap-10", (avatar || aside) && "lg:grid-cols-2")}>
      <div className={cn(avatar && aside && "lg:row-span-2")}>
        <h1 className="font-display text-h2 text-foreground">Your account</h1>
        <div className="mt-3 flex items-center gap-2">
          <Badge variant="outline" className="capitalize">
            {currentUser.role}
          </Badge>
          <span className="text-body-sm text-muted-foreground">{currentUser.email}</span>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="mt-8 flex max-w-lg flex-col gap-4">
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

          <Button type="submit" className="mt-2 w-fit">
            Save changes
          </Button>
        </form>
      </div>

      {avatar}
      {aside}
    </div>
  );
}

export function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      {/* the label wraps its control, so it names it */}
      <label className="flex flex-col gap-1.5">
        <span className="text-label text-foreground">{label}</span>
        {children}
      </label>
      {error ? (
        <p role="alert" className="text-caption text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
