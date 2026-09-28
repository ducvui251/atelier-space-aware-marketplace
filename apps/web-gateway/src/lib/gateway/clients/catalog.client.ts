import type { Artwork, Collection } from "@atelier/contracts";
import { requestService, ServiceClientError } from "../http-client";

export async function listCollections(): Promise<Collection[]> {
  return (await requestService<{ items: Collection[]; total: number }>("catalog-discovery", "/v1/catalog/collections")).items;
}

export async function getCollection(slug: string): Promise<{ collection: Collection; artworks: Artwork[] } | null> {
  try {
    return await requestService<{ collection: Collection; artworks: Artwork[] }>("catalog-discovery", `/v1/catalog/collections/${encodeURIComponent(slug)}`);
  } catch (error) {
    if (error instanceof ServiceClientError && error.status === 404) return null;
    throw error;
  }
}
