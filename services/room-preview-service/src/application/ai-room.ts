import type { ExhibitionContentKind, ExhibitionFillMode, GroupExhibitionSlot } from "@atelier/contracts";

/** What the AI-exhibition sync needs to know about a work; no more, so the planner stays a pure function. */
export interface AiWork { id: string; artistId: string; widthCm: number; heightCm: number }

export interface PlannedExhibition {
  id: string;
  contentKind: ExhibitionContentKind;
  fillMode: ExhibitionFillMode;
  status: string;
  slots: GroupExhibitionSlot[];
  /** `slotId` is the placement's wall_id, which for group exhibitions is the slot it occupies. */
  placements: { id: string; artworkId: string; slotId: string | null }[];
}

export interface AiRoomPlanInput {
  /** Every AI-labelled work, hangable or not: none of them may hang in a regular exhibition. */
  allAiIds: ReadonlySet<string>;
  /** Verified AI works held by an unsuspended artist and not held for a prompt mismatch. */
  hangable: ReadonlyMap<string, AiWork>;
  /** The hangable works of artists who allow the public AI gallery, oldest first. */
  autoHangable: readonly AiWork[];
  /** Oldest first, so the earliest AI Gallery fills before a newer one. */
  exhibitions: readonly PlannedExhibition[];
}

export interface AiRoomPlan {
  removals: { placementId: string; exhibitionId: string; artworkId: string; reason: "ai-in-regular-exhibition" | "no-longer-hangable" }[];
  additions: { exhibitionId: string; slot: GroupExhibitionSlot; work: AiWork }[];
  /** Works that wanted a place in an auto AI exhibition but found no free slot. */
  leftover: AiWork[];
}

/** Placed first-come in the room's own slot order; works and slots beyond the shorter list stay unmatched. */
export function assignToSlots(slots: readonly GroupExhibitionSlot[], works: readonly AiWork[]): { slot: GroupExhibitionSlot; work: AiWork }[] {
  return slots.slice(0, works.length).map((slot, index) => ({ slot, work: works[index]! }));
}

/** Largest scale (at most 1) at which the work fits its slot; same rule as a human contribution in mutateContribution. */
export function slotScale(slot: Pick<GroupExhibitionSlot, "width" | "height" | "wallId">, work: Pick<AiWork, "widthCm" | "heightCm">): number | null {
  if (!slot.wallId) return null;
  return Math.min(1, (slot.width * 100) / work.widthCm, (slot.height * 100) / work.heightCm);
}

/**
 * Decides, without touching anything, how AI exhibitions should change so they match the current labels:
 *  - a regular exhibition drops any AI work (a work detected after it was hung there);
 *  - an AI exhibition drops works that are no longer hangable (cleared, unverified, suspended artist, prompt mismatch);
 *    an auto one also drops works of artists who opted out of the public gallery;
 *  - the free slots of published AI exhibitions in auto mode are filled with the remaining AI works, oldest first.
 * Manual and open-call AI exhibitions are only ever trimmed, never filled or rearranged.
 */
export function planAiExhibitions(input: AiRoomPlanInput): AiRoomPlan {
  const removals: AiRoomPlan["removals"] = [];
  const autoIds = new Set(input.autoHangable.map((work) => work.id));
  const survivors = new Map<string, Set<string>>(); // exhibition id -> slots still occupied
  const placedInAuto = new Set<string>();

  for (const exhibition of input.exhibitions) {
    const occupied = new Set<string>();
    survivors.set(exhibition.id, occupied);
    for (const placement of exhibition.placements) {
      const keep = exhibition.contentKind === "regular"
        ? !input.allAiIds.has(placement.artworkId)
        : (exhibition.fillMode === "auto" ? autoIds : input.hangable).has(placement.artworkId);
      if (!keep) {
        removals.push({ placementId: placement.id, exhibitionId: exhibition.id, artworkId: placement.artworkId, reason: exhibition.contentKind === "regular" ? "ai-in-regular-exhibition" : "no-longer-hangable" });
        continue;
      }
      if (placement.slotId) occupied.add(placement.slotId);
      if (exhibition.contentKind === "ai" && exhibition.fillMode === "auto") placedInAuto.add(placement.artworkId);
    }
  }

  let unplaced = input.autoHangable.filter((work) => !placedInAuto.has(work.id));
  const additions: AiRoomPlan["additions"] = [];
  for (const exhibition of input.exhibitions) {
    if (exhibition.contentKind !== "ai" || exhibition.fillMode !== "auto" || exhibition.status !== "published" || unplaced.length === 0) continue;
    const occupied = survivors.get(exhibition.id)!;
    const filled = assignToSlots(exhibition.slots.filter((slot) => !occupied.has(slot.id)), unplaced);
    for (const { slot, work } of filled) additions.push({ exhibitionId: exhibition.id, slot, work });
    const used = new Set(filled.map(({ work }) => work.id));
    unplaced = unplaced.filter((work) => !used.has(work.id));
  }
  return { removals, additions, leftover: unplaced };
}
