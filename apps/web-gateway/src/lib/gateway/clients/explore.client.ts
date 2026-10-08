import type { ExploreStatus } from "@atelier/contracts";
import { requestService } from "../http-client";

export async function getExploreStatus(ids: string[]): Promise<ExploreStatus[]> {
  const result = await requestService<{ items: ExploreStatus[] }>(
    "room-preview",
    `/v1/room-preview/explore?artworkIds=${ids.map(encodeURIComponent).join(",")}`,
  );
  return result.items;
}
