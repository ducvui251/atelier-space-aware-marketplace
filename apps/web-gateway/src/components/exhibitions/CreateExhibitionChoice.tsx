import { exhibitionTypeOptions } from "@/lib/private-group-ui";

import type { NewExhibitionContent, NewExhibitionType } from "@/lib/create-exhibition";

const CARD = "rounded-lg border border-border p-5 text-left transition hover:border-primary hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50 disabled:hover:border-border disabled:hover:bg-transparent";

/**
 * The creation dialog chooses how the room is filled, then whether it hangs normal artworks or AI-generated ones.
 */
export function CreateExhibitionChoice({ pendingType, creating, artistOwned = false, onPickType, onCreate }: {
  pendingType: NewExhibitionType | null;
  creating: boolean;
  artistOwned?: boolean;
  onPickType: (type: NewExhibitionType) => void;
  onCreate: (type: NewExhibitionType, content: NewExhibitionContent) => void;
}) {
  const options = exhibitionTypeOptions.filter(option => option.type === "individual" || option.type === (artistOwned ? "private" : "public"));
  const chosen = options.find(option => option.type === pendingType);
  if (!chosen || !pendingType) {
    return (
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {options.map(option => (
          <button key={option.type} type="button" disabled={creating} onClick={() => onPickType(option.type)} className={CARD}>
            <span className="block font-medium">{option.title}</span>
            <span className="mt-2 block text-body-sm text-muted-foreground">{option.description}</span>
          </button>
        ))}
      </div>
    );
  }
  return (
    <>
      <p className="mt-6 text-body-sm text-muted-foreground">{chosen.title}: what will it show?</p>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <button key="regular" type="button" disabled={creating} onClick={() => onCreate(pendingType, "regular")} className={CARD}>
          <span className="block font-medium">Normal exhibition</span>
          <span className="mt-2 block text-body-sm text-muted-foreground">Original artworks, including works that are for sale.</span>
        </button>
        {pendingType !== "private" && <button key="ai" type="button" disabled={creating} onClick={() => onCreate(pendingType, "ai")} className={CARD}>
          <span className="block font-medium">AI exhibition</span>
          <span className="mt-2 block text-body-sm text-muted-foreground">AI-generated works, shown for viewing only and never sold.</span>
        </button>}
      </div>
    </>
  );
}
