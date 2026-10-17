import { ArtistContributionWorkspace } from "@/components/exhibitions/ArtistContributionWorkspace";
import { RequireRole } from "@/components/auth/RequireRole";
import { RequireVerifiedArtist } from "@/components/auth/RequireVerifiedArtist";
import { ContributionLoading } from "@/components/exhibitions/ContributionLoading";

export default async function ExhibitionContributionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <div className="relative h-svh overflow-hidden bg-surface">
    <RequireRole role={["artist", "admin"]} loadingFallback={<ContributionLoading />}><RequireVerifiedArtist>
      <ArtistContributionWorkspace id={id} />
    </RequireVerifiedArtist></RequireRole>
  </div>;
}
