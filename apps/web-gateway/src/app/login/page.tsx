import type { Metadata } from "next";
import Link from "next/link";
import { PageContainer } from "@/components/layout/PageContainer";
import { LoginForm } from "@/components/auth/LoginForm";
import { safeNextPath } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to your Atelier account.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  // Come back to the page that sent the visitor here (e.g. to follow an artist). Same-site paths only.
  const { next } = await searchParams;
  const redirectTo = safeNextPath(typeof next === "string" ? next : null) ?? undefined;
  return (
    <PageContainer className="py-16">
      <div className="mx-auto w-full max-w-md">
        <h1 className="font-display text-h2 text-foreground">Sign in</h1>
        <p className="mt-3 text-body text-muted-foreground">
          Enter your email and password to continue.
        </p>
        <div className="mt-8">
          <LoginForm redirectTo={redirectTo} />
        </div>
        <p className="mt-6 text-body-sm text-muted-foreground">
          New to Atelier?{" "}
          <Link href={redirectTo ? `/signup?next=${encodeURIComponent(redirectTo)}` : "/signup"}className="font-medium text-foreground underline underline-offset-4">
            Create an account
          </Link>
        </p>
      </div>
    </PageContainer>
  );
}
