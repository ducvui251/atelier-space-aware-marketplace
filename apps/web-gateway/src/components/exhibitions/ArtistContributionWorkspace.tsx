"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { isGroupExhibition, type Exhibition } from "@atelier/contracts";
import { useAuth, useApiResource } from "@/lib/client/hooks";
import { ArtistContributionEditor } from "../exhibition-editor/ArtistContributionEditor";
import { ExhibitionLoading } from "../spatial/exhibition/ExhibitionLoading";

export function ArtistContributionWorkspace({ id }: { id: string }) {
  const { currentUser, ready } = useAuth();
  const router = useRouter();
  const { data: exhibition, loading, error } = useApiResource<Exhibition>(currentUser?.role === "artist" ? `/api/exhibitions/${id}` : null);
  useEffect(() => {
    if (currentUser?.role === "admin") router.replace(`/exhibitions/manage/${encodeURIComponent(id)}`);
  }, [currentUser?.role, id, router]);
  if (!ready || loading || currentUser?.role === "admin") return <ExhibitionLoading title="Artist workspace" complete={false} onExit={() => router.push("/exhibitions/manage")} />;
  if (error || !exhibition || !isGroupExhibition(exhibition.type)) return <p role="alert">This group exhibition is unavailable to your account, or you are not part of the group.</p>;
  return <ArtistContributionEditor key={id} exhibition={exhibition} />;
}
