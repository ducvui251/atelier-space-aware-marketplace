import type { Metadata } from "next";
import { PageContainer } from "@/components/layout/PageContainer";
import { RequireRole } from "@/components/auth/RequireRole";
import { SavedView } from "@/components/saved/SavedView";

export const metadata: Metadata = {
  title: "Your favorite artworks",
  description: "The artworks you have marked as favorites.",
};

export default function SavedPage() {
  return (
    <PageContainer className="py-10">
      <RequireRole role={["buyer", "artist", "admin"]}>
        <SavedView />
      </RequireRole>
    </PageContainer>
  );
}
