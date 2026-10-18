import { GALLERY_ARTWORK_SLOTS, gallerySlotTransform, type Artwork, type Exhibition } from "@atelier/contracts";
import type { PlacedArtwork } from "../spatial/exhibition/ExhibitionLiveScene";

// Measured model materials matched to existing stable slots; never use environment-specific artwork IDs.
export const FITZ_MODEL_ARTWORKS: readonly (readonly [string, number])[] = [
  [
    "fitzwilliam:2387",
    32
  ],
  [
    "fitzwilliam:PD.6-2002",
    22
  ],
  [
    "fitzwilliam:2457",
    26
  ],
  [
    "fitzwilliam:PD.6-1984",
    2
  ],
  [
    "fitzwilliam:PD.7-1982",
    13
  ],
  [
    "fitzwilliam:728",
    9
  ],
  [
    "fitzwilliam:PD.207-1948",
    28
  ],
  [
    "fitzwilliam:PD.10-1966",
    18
  ],
  [
    "fitzwilliam:PD.44-1986",
    11
  ],
  [
    "fitzwilliam:2381",
    20
  ],
  [
    "fitzwilliam:PD.2-1953",
    14
  ],
  [
    "fitzwilliam:PD.9-1966",
    21
  ],
  [
    "fitzwilliam:PD.968-1963",
    23
  ],
  [
    "fitzwilliam:PD.108-1975",
    27
  ],
  [
    "fitzwilliam:PD.73-1978",
    1
  ],
  [
    "fitzwilliam:PD.27-1998",
    3
  ],
  [
    "fitzwilliam:PD.12-1972",
    7
  ],
  [
    "fitzwilliam:PD.13-1972",
    4
  ],
  [
    "fitzwilliam:1641",
    36
  ],
  [
    "fitzwilliam:PD.974-1963",
    19
  ],
  [
    "fitzwilliam:PD.4-1950",
    5
  ],
  [
    "fitzwilliam:PD.10-1955",
    37
  ],
  [
    "fitzwilliam:499*",
    8
  ],
  [
    "fitzwilliam:M.Add.3",
    10
  ],
  [
    "fitzwilliam:PD.26-1998",
    12
  ],
  [
    "fitzwilliam:PD.36-2005",
    39
  ],
  [
    "fitzwilliam:892",
    0
  ],
  [
    "fitzwilliam:1017",
    33
  ],
  [
    "fitzwilliam:1016",
    31
  ]
];

export const PREMADE_MODEL_ARTWORKS: Record<string, readonly (readonly [string, number])[]> = {
  "gallery-3-fitz-favourites": FITZ_MODEL_ARTWORKS,
  "the-picture-gallery": GALLERY_ARTWORK_SLOTS["the-picture-gallery"].map((_, index) => [`hallwyl:slot-${index}`, index]),
  "sbhs-art-gallery": GALLERY_ARTWORK_SLOTS["sbhs-art-gallery"].map((_, index) => [`sbhs:slot-${index}`, index]),
};

export function linkPremadeModelArtworks(exhibition: Exhibition, placed: PlacedArtwork[], catalog: { sourceKey: string; artwork: Artwork | null }[], savedPlacements: readonly { wallId?: string }[] = placed.map(work => work.placement)): PlacedArtwork[] {
  if (exhibition.type === "public") return placed;
  if (exhibition.roomTemplateId === "gallery-3-fitz-favourites" && !exhibition.scene?.builtinArtworks) return placed;
  const mapping = PREMADE_MODEL_ARTWORKS[exhibition.roomTemplateId];
  if (!mapping) return placed;
  const occupied = new Set([...savedPlacements.map(placement => placement.wallId), ...(exhibition.scene?.imagePlacements ?? []).map(image => image.wallId)]);
  const records = new Map(catalog.map(entry => [entry.sourceKey, entry.artwork]));
  const linked: PlacedArtwork[] = [];
  for (const [sourceKey, index] of mapping) {
    const artwork = records.get(sourceKey);
    const wallId = `premade-${exhibition.roomTemplateId}-${index}`;
    if (!artwork || artwork.verificationStatus !== "verified" || occupied.has(wallId)) continue;
    linked.push({ artwork, embedded: true, placement: {
      id: `embedded-${wallId}`, exhibitionId: exhibition.id, artworkId: artwork.id, wallId,
      ...gallerySlotTransform(GALLERY_ARTWORK_SLOTS[exhibition.roomTemplateId][index]),
      order: index, createdAt: exhibition.createdAt, updatedAt: exhibition.updatedAt,
    } });
  }
  return [...placed, ...linked];
}

export function premadeExhibitionPreview(exhibition: Exhibition, catalog: { sourceKey: string; artwork: Artwork | null }[], savedPlacements: readonly { wallId?: string }[]): Exhibition {
  const linked = linkPremadeModelArtworks(exhibition, [], catalog, savedPlacements);
  if (!linked.length) return exhibition;
  return { ...exhibition, artworkCount: exhibition.artworkCount + linked.length, previewArtworkId: exhibition.previewArtworkId ?? linked[0].artwork.id };
}
