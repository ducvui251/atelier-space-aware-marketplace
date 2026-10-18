import type { Metadata } from "next";
import Link from "next/link";
import { PageContainer } from "@/components/layout/PageContainer";
import { SignupForm } from "@/components/auth/SignupForm";
import { safeNextPath } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Create account",
  description: "Create an Atelier account to buy or sell original art.",
};

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  // Same rule as the login page: come back to the page that sent the visitor here, same-site paths only.
  const { next } = await searchParams;
  const redirectTo = safeNextPath(typeof next === "string" ? next : null) ?? undefined;
  return (
    <PageContainer className="py-16">
      <div className="mx-auto w-full max-w-md">
        <h1 className="font-display text-h2 text-foreground">Create account</h1>
        <p className="mt-3 text-body text-muted-foreground">
          Discover art for your space, or open your studio to buyers.
        </p>
        <div className="mt-8">
          <SignupForm redirectTo={redirectTo} />
        </div>
        <p className="mt-6 text-body-sm text-muted-foreground">
          Already have an account?{" "}
          <Link href="/login" className="font-medium text-foreground underline underline-offset-4">
            Sign in
          </Link>
        </p>
      </div>
    </PageContainer>
  );
}
