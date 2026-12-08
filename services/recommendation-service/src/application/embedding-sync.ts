import type { Artwork } from "@atelier/contracts";
import { imageSource } from "../domain/image-source.ts";

const BATCH = 50;
const BUSY_DELAY_MS = 5_000;
const MAX_IMAGE_BYTES = 8_000_000;

export interface EmbeddingSyncDeps {
  artworks: () => Promise<Pick<Artwork, "id" | "imageUrl">[]>;
  embedded: () => Promise<Map<string, string>>;
  save: (input: { artworkId: string; imageUrl: string; model: string; embedding: number[] }) => Promise<void>;
  aiUrl: string;
  imageBaseUrl: string;
  fetcher?: typeof fetch;
}

/**
 * Computes the missing vectors, one picture at a time so uploads waiting on the same AI service are not starved.
 * `failed` remembers pictures that cannot be read, so they are not retried until a restart. When the AI service itself
 * is down the batch just stops and the next one tries again. Returns how many artworks were dealt with.
 */
export async function syncEmbeddings(deps: EmbeddingSyncDeps, failed: Set<string>): Promise<number> {
  const fetcher = deps.fetcher ?? fetch;
  const [artworks, embedded] = await Promise.all([deps.artworks(), deps.embedded()]);
  const pending = artworks.filter((artwork) => artwork.imageUrl && embedded.get(artwork.id) !== artwork.imageUrl && !failed.has(`${artwork.id} ${artwork.imageUrl}`)).slice(0, BATCH);
  let done = 0;
  for (const artwork of pending) {
    const skip = () => { failed.add(`${artwork.id} ${artwork.imageUrl}`); done += 1; };
    const source = imageSource(artwork.imageUrl, deps.imageBaseUrl);
    if (!source) { skip(); continue; }
    const image = await fetcher(source, { redirect: "error", signal: AbortSignal.timeout(15_000) }).catch(() => null);
    if (!image?.ok) { skip(); continue; }
    const bytes = await image.arrayBuffer();
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) { skip(); continue; }
    const form = new FormData();
    form.set("file", new Blob([bytes]), "artwork");
    const response = await fetcher(`${deps.aiUrl.replace(/\/$/, "")}/v1/embed`, { method: "POST", body: form, signal: AbortSignal.timeout(60_000) }).catch(() => null);
    if (response?.status === 400) { skip(); continue; }
    if (!response?.ok) break;
    const body = (await response.json()) as { embedding?: number[]; model?: string };
    if (!body.embedding?.length) break;
    await deps.save({ artworkId: artwork.id, imageUrl: artwork.imageUrl, model: body.model ?? "unknown", embedding: body.embedding });
    done += 1;
  }
  return done;
}

/** Runs batches back to back while there is work, then looks again after `idleMs`. */
export function startEmbeddingSync(deps: EmbeddingSyncDeps, idleMs: number): void {
  const failed = new Set<string>();
  const tick = async () => {
    const done = await syncEmbeddings(deps, failed).catch((error: unknown) => {
      console.error("Embedding sync failed", error);
      return 0;
    });
    if (done) console.log(`Embedding sync: handled ${done} artworks (${failed.size} unreadable so far)`);
    setTimeout(tick, done ? BUSY_DELAY_MS : idleMs).unref();
  };
  setTimeout(tick, BUSY_DELAY_MS).unref();
}
