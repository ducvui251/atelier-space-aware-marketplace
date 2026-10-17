"use client";
import { ExhibitionEditor } from "@/components/exhibition-editor/ExhibitionEditor";
import type { Exhibition } from "@atelier/contracts";
import { useAuth, useApiResource } from "@/lib/client/hooks";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export function ExhibitionWorkspace({ id }: { id: string }) {
  const { currentUser, ready } = useAuth();
  const router = useRouter();
  const participant = currentUser?.role === "artist";
  const { data: exhibition, loading } = useApiResource<Exhibition>(participant ? `/api/exhibitions/${id}` : null);
  useEffect(() => {
    if (participant && exhibition?.type === "public") router.replace(`/exhibitions/contribute/${encodeURIComponent(id)}`);
  }, [participant, exhibition?.type, id, router]);
  if (!ready || (participant && loading)) return <p>Loading exhibition…</p>;
  if (participant && !exhibition) return <p role="alert">This exhibition is unavailable to your account.</p>;
  if (participant && exhibition?.type === "public") return <p>Opening contribution editor…</p>;
  return <ExhibitionEditor id={id} />;
}
