import { ArtistShell } from "@/components/artist/ArtistShell";

export default function ArtistLayout({ children }: { children: React.ReactNode }) {
  return <ArtistShell>{children}</ArtistShell>;
}
