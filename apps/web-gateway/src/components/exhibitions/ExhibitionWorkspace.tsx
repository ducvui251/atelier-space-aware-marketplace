"use client";
import { ExhibitionEditor } from "@/components/exhibition-editor/ExhibitionEditor";
import type { Exhibition } from "@atelier/contracts";
import { exhibitionEditHref } from "@/lib/private-group-ui";
import { useAuth, useApiResource } from "@/lib/client/hooks";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export function ExhibitionWorkspace({ id }: { id: string }) {
  const { currentUser, ready } = useAuth();
  const router = useRouter();
  const participant = currentUser?.role === "artist";
  const { data: exhibition, loading } = useApiResource<Exhibition>(participant ? `/api/exhibitions/${id}` : null);
  // Artists adding to a group room use the contribution page; the host of a private room stays in the editor.
  const contributing = !!(participant && exhibition && exhibitionEditHref(exhibition, { role: "artist", artistId: currentUser?.artistId }).startsWith("/exhibitions/contribute/"));
  useEffect(() => {
    if (contributing) router.replace(`/exhibitions/contribute/${encodeURIComponent(id)}`);
  }, [contributing, id, router]);
  if (!ready || (participant && loading)) return <p>Loading exhibition…</p>;
  if (participant && !exhibition) return <p role="alert">This exhibition is unavailable to your account.</p>;
  if (contributing) return <p>Opening contribution editor…</p>;
  return <ExhibitionEditor id={id} />;
}
