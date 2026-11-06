import { ArtistShell } from "@/components/artist/ArtistShell";

/** The exhibition list lives in the artist workspace (sidebar and dark theme); the editor under manage/[id] is full screen. */
export default function ManageExhibitionsLayout({ children }: { children: React.ReactNode }) {
  return <ArtistShell>{children}</ArtistShell>;
}
