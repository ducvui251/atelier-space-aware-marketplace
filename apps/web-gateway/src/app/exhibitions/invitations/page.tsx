import { PageContainer } from "@/components/layout/PageContainer";
import { RequireRole } from "@/components/auth/RequireRole";
import { RequireVerifiedArtist } from "@/components/auth/RequireVerifiedArtist";
import { InvitationList } from "@/components/exhibitions/InvitationList";

export const metadata = { title: "Invitations" };

export default function ExhibitionInvitationsPage() {
  return (
    <PageContainer className="py-10">
      <RequireRole role="artist">
        <RequireVerifiedArtist>
          <h1 className="font-display text-h2 text-foreground">Exhibition invitations</h1>
          <p className="mt-2 max-w-2xl text-body-sm text-muted-foreground">Artists you have been invited by. Accepting lets you add your own artworks when the host opens the exhibition.</p>
          <div className="mt-6 max-w-2xl"><InvitationList /></div>
        </RequireVerifiedArtist>
      </RequireRole>
    </PageContainer>
  );
}
