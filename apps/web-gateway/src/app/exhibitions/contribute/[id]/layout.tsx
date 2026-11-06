import { WorkSurface } from "@/components/artist/WorkSurface";

/** An artist placing a work in a group exhibition: the full-screen editor, in the work theme, without the sidebar. */
export default function ContributeLayout({ children }: { children: React.ReactNode }) {
  return <WorkSurface>{children}</WorkSurface>;
}
