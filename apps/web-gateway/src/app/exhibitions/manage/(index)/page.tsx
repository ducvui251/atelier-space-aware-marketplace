import { ExhibitionManager } from "@/components/exhibitions/ExhibitionManager";
import { AdminToDashboard } from "@/components/exhibitions/AdminToDashboard";
import { RequireRole } from "@/components/auth/RequireRole";
import { RequireVerifiedArtist } from "@/components/auth/RequireVerifiedArtist";
import { PageContainer } from "@/components/layout/PageContainer";

export default function ManageExhibitionsPage() {
  return (
    <PageContainer className="py-12">
      <RequireRole role={["artist", "admin"]}>
        <RequireVerifiedArtist>
          <AdminToDashboard>
            <ExhibitionManager />
          </AdminToDashboard>
        </RequireVerifiedArtist>
      </RequireRole>
    </PageContainer>
  );
}
