"use client";

import * as React from "react";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { PageContainer } from "@/components/layout/PageContainer";
import { RequireRole } from "@/components/auth/RequireRole";
import { BankTransferView } from "@/components/checkout/BankTransferView";
import { apiFetch } from "@/lib/client/api";
import type { BankSession } from "@/lib/client/bank-transfer";

function BankTransferPage() {
  const sessionId = useSearchParams().get("session_id");
  const [session, setSession] = React.useState<BankSession | null>(null);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    if (!sessionId) return;
    apiFetch<BankSession>(`/api/checkout/bank-session?session_id=${encodeURIComponent(sessionId)}`).then(setSession).catch(() => setFailed(true));
  }, [sessionId]);

  if (!sessionId || failed) return <p className="mx-auto max-w-md rounded-xl border border-border bg-surface p-8 text-center text-body text-muted-foreground backdrop-blur-xl">We could not find this bank transfer. Check your orders.</p>;
  if (!session) return <p className="mx-auto max-w-md rounded-xl border border-border bg-surface p-8 text-center text-body text-muted-foreground backdrop-blur-xl">Loading payment details…</p>;
  return <BankTransferView sessionId={sessionId} session={session} />;
}

export default function CheckoutBankPage() {
  return (
    <PageContainer className="py-10">
      <RequireRole role={["buyer"]}>
        <Suspense fallback={null}>
          <BankTransferPage />
        </Suspense>
      </RequireRole>
    </PageContainer>
  );
}
