"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/client/hooks";

/** An artist's account page lives inside the workspace; /account (where signing in lands by default) sends them there. */
export function ArtistToWorkspace({ children }: { children: React.ReactNode }) {
  const artist = useAuth().currentUser?.role === "artist";
  const router = useRouter();
  React.useEffect(() => {
    if (artist) router.replace("/artist/account");
  }, [artist, router]);
  return artist ? null : <>{children}</>;
}
