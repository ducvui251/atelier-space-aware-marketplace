"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import Link from "next/link";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { apiFetch, requestError } from "@/lib/client/api";
import { cn } from "@/lib/utils";

// The server (ChangePasswordRequestSchema) has the last word; this only saves a round trip for the obvious mistakes.
const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: z.string().min(8, "New password must be at least 8 characters").max(72, "New password must be at most 72 characters"),
    confirmPassword: z.string(),
  })
  .refine((value) => value.newPassword !== value.currentPassword, { path: ["newPassword"], message: "New password must be different from the current one" })
  .refine((value) => value.confirmPassword === value.newPassword, { path: ["confirmPassword"], message: "The two new passwords do not match" });

type PasswordValues = z.infer<typeof passwordSchema>;

export function ChangePasswordForm() {
  const [done, setDone] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PasswordValues>({ resolver: zodResolver(passwordSchema), defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" } });

  async function onSubmit({ currentPassword, newPassword }: PasswordValues) {
    setDone(false);
    setFormError(null);
    const error = await requestError(
      apiFetch("/api/auth/password", { method: "POST", body: JSON.stringify({ currentPassword, newPassword }) }),
      "Couldn't change the password. Please try again.",
    );
    if (error) {
      setFormError(error);
      return;
    }
    reset();
    setDone(true);
  }

  return (
    <section aria-labelledby="password-title">
      <h2 id="password-title" className="font-display text-h2 text-foreground">Change password</h2>
      <p className="mt-1 text-body-sm text-muted-foreground">Other devices where you are signed in will be signed out.</p>
      <form onSubmit={handleSubmit(onSubmit)} className="mt-6 flex max-w-lg flex-col gap-4">
        {formError ? (
          <p role="alert" className="rounded-md border border-destructive bg-destructive-soft px-3 py-2 text-body-sm text-destructive-foreground">
            {formError}
          </p>
        ) : null}
        {done ? (
          <p role="status" className="rounded-md border border-success bg-success-soft px-3 py-2 text-body-sm text-success-foreground">
            Your password has been changed.
          </p>
        ) : null}

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="current-password" className="text-label text-foreground">Current password</label>
            <Link href="/forgot-password" className="focus-ring rounded-sm text-caption text-muted-foreground underline underline-offset-4 hover:text-foreground">
              Forgot password?
            </Link>
          </div>
          <Input id="current-password" type="password" autoComplete="current-password" {...register("currentPassword")} className={cn(errors.currentPassword && "border-destructive")} />
          {errors.currentPassword ? (
            <p role="alert" className="text-caption text-destructive">
              {errors.currentPassword.message}
            </p>
          ) : null}
        </div>
        <Field label="New password" error={errors.newPassword?.message}>
          <Input type="password" autoComplete="new-password" {...register("newPassword")} className={cn(errors.newPassword && "border-destructive")} />
        </Field>
        <Field label="Confirm new password" error={errors.confirmPassword?.message}>
          <Input type="password" autoComplete="new-password" {...register("confirmPassword")} className={cn(errors.confirmPassword && "border-destructive")} />
        </Field>

        <Button type="submit" disabled={isSubmitting} className="mt-2 w-fit">
          Change password
        </Button>
      </form>
    </section>
  );
}
