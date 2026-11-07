import { WorkSurface } from "@/components/artist/WorkSurface";

/** The editor takes the whole screen (it is fixed over the page), so it gets the work theme without the sidebar. */
export default function ExhibitionEditorLayout({ children }: { children: React.ReactNode }) {
  return <WorkSurface>{children}</WorkSurface>;
}
