"use client";

import * as React from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Field } from "@/components/account/AccountForm";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { apiFetch, requestError } from "@/lib/client/api";
import { cn } from "@/lib/utils";

// The server (ForgotPasswordRequestSchema / ResetPasswordRequestSchema) has the last word; these only save a round trip.
const emailSchema = z.object({ email: z.string().trim().email("Enter a valid email address") });
const resetSchema = z
  .object({
    code: z.string().trim().regex(/^\d{6,10}$/, "Enter the numeric code from the email"),
    newPassword: z.string().min(8, "New password must be at least 8 characters"),
    confirmPassword: z.string(),
  })
  .refine((value) => value.confirmPassword === value.newPassword, { path: ["confirmPassword"], message: "The two new passwords do not match" });

const SEND_FAILED = "Couldn't send the code. Please try again.";

function Alert({ role, children }: { role: "alert" | "status"; children: React.ReactNode }) {
  const tone = role === "alert" ? "border-destructive bg-destructive-soft text-destructive-foreground" : "border-success bg-success-soft text-success-foreground";
  return (
    <p role={role} className={cn("rounded-md border px-3 py-2 text-body-sm", tone)}>
      {children}
    </p>
  );
}

/** Asks the server to e-mail a code; null when it went out, else the message to show. */
const sendCode = (email: string) => requestError(apiFetch("/api/auth/forgot-password", { method: "POST", body: JSON.stringify({ email }) }), SEND_FAILED);

function EmailStep({ onSent }: { onSent: (email: string) => void }) {
  const [formError, setFormError] = React.useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof emailSchema>>({ resolver: zodResolver(emailSchema), defaultValues: { email: "" } });

  async function onSubmit({ email }: z.infer<typeof emailSchema>) {
    setFormError(null);
    const error = await sendCode(email);
    if (error) setFormError(error);
    else onSent(email);
  }

  return (
    <form noValidate onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
      {formError ? <Alert role="alert">{formError}</Alert> : null}
      <Field label="Email" error={errors.email?.message}>
        <Input type="email" autoComplete="email" placeholder="you@example.com" {...register("email")} className={cn(errors.email && "border-destructive")} />
      </Field>
      <Button type="submit" size="lg" className="mt-2 w-full" disabled={isSubmitting}>
        {isSubmitting ? "Sending…" : "Send code"}
      </Button>
    </form>
  );
}

function CodeStep({ email, onDone, onBack }: { email: string; onDone: () => void; onBack: () => void }) {
  const [formError, setFormError] = React.useState<string | null>(null);
  const [resent, setResent] = React.useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof resetSchema>>({ resolver: zodResolver(resetSchema), defaultValues: { code: "", newPassword: "", confirmPassword: "" } });

  async function onSubmit({ code, newPassword }: z.infer<typeof resetSchema>) {
    setFormError(null);
    setResent(false);
    const error = await requestError(
      apiFetch("/api/auth/reset-password", { method: "POST", body: JSON.stringify({ email, code, newPassword }) }),
      "Couldn't reset the password. Please try again.",
    );
    if (error) setFormError(error);
    else onDone();
  }

  async function resend() {
    setFormError(null);
    const error = await sendCode(email);
    if (error) setFormError(error);
    setResent(!error);
  }

  return (
    <form noValidate onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
      <p className="text-body-sm text-muted-foreground">
        If <span className="font-medium text-foreground">{email}</span> has an account, we have sent it a code. It can take a minute to arrive; check your spam folder too.
      </p>
      {formError ? <Alert role="alert">{formError}</Alert> : null}
      {resent ? <Alert role="status">A new code is on its way.</Alert> : null}
      <Field label="Code from the email" error={errors.code?.message}>
        <Input inputMode="numeric" autoComplete="one-time-code" placeholder="123456" maxLength={10} {...register("code")} className={cn(errors.code && "border-destructive")} />
      </Field>
      <Field label="New password" error={errors.newPassword?.message}>
        <Input type="password" autoComplete="new-password" {...register("newPassword")} className={cn(errors.newPassword && "border-destructive")} />
      </Field>
      <Field label="Confirm new password" error={errors.confirmPassword?.message}>
        <Input type="password" autoComplete="new-password" {...register("confirmPassword")} className={cn(errors.confirmPassword && "border-destructive")} />
      </Field>
      <Button type="submit" size="lg" className="mt-2 w-full" disabled={isSubmitting}>
        {isSubmitting ? "Saving…" : "Reset password"}
      </Button>
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-body-sm">
        <button type="button" onClick={resend} className="focus-ring font-medium text-foreground underline underline-offset-4">
          Send a new code
        </button>
        <button type="button" onClick={onBack} className="focus-ring font-medium text-foreground underline underline-offset-4">
          Use a different email
        </button>
      </div>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [email, setEmail] = React.useState<string | null>(null);
  const [done, setDone] = React.useState(false);

  if (done) {
    return (
      <div className="flex flex-col gap-6">
        <Alert role="status">Your password has been reset. You have been signed out everywhere, so sign in with the new one.</Alert>
        <Button size="lg" asChild>
          <Link href="/login">Sign in</Link>
        </Button>
      </div>
    );
  }
  return email ? <CodeStep email={email} onDone={() => setDone(true)} onBack={() => setEmail(null)} /> : <EmailStep onSent={setEmail} />;
}
