"use client";

import { useRouter } from "next/navigation";
import { ExhibitionLoading } from "../spatial/exhibition/ExhibitionLoading";

export function ContributionLoading() {
  const router = useRouter();
  return <ExhibitionLoading title="Artist workspace" complete={false} onExit={() => router.push("/exhibitions/manage")} />;
}
