import type { Metadata } from "next";
import { PageContainer } from "@/components/layout/PageContainer";
import { RequireRole } from "@/components/auth/RequireRole";
import { AccountForm } from "@/components/account/AccountForm";
import { AddressBook } from "@/components/account/AddressBook";
import { ChangePasswordForm } from "@/components/account/ChangePasswordForm";

export const metadata: Metadata = {
  title: "Account · Artist workspace",
  description: "Manage your Atelier artist account.",
};

/** The artist's account inside the workspace (buyers and admins keep /account). Same content as /account: an artist also buys, so the address book stays. */
export default function ArtistAccountPage() {
  return (
    <PageContainer className="py-10">
      <RequireRole role="artist">
        <AccountForm passwordPanel={<ChangePasswordForm />} aside={<AddressBook />} />
      </RequireRole>
    </PageContainer>
  );
}
