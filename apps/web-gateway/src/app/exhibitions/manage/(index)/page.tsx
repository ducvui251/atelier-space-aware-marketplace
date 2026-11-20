import { ExhibitionManager } from "@/components/exhibitions/ExhibitionManager";
import { AdminToDashboard } from "@/components/exhibitions/AdminToDashboard";
import { RequireRole } from "@/components/auth/RequireRole";
import { RequireVerifiedArtist } from "@/components/auth/RequireVerifiedArtist";
import { AdminFitPage } from "@/components/admin/AdminFit";

export default function ManageExhibitionsPage() {
  return (
    <AdminFitPage>
      <RequireRole role={["artist", "admin"]}>
        <RequireVerifiedArtist>
          <AdminToDashboard>
            <ExhibitionManager />
          </AdminToDashboard>
        </RequireVerifiedArtist>
      </RequireRole>
    </AdminFitPage>
  );
}
