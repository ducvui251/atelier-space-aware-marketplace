import { aiFillModeFor, exhibitionTypeOptions } from "@/lib/private-group-ui";

export type NewExhibitionType = "individual" | "public" | "private";
export type NewExhibitionContent = "regular" | "ai";

const CARD = "rounded-lg border border-border p-5 text-left transition hover:border-primary hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50 disabled:hover:border-border disabled:hover:bg-transparent";

/**
 * The body of the "Create an exhibition" dialog, in two steps: first how the room is filled (curated, group, private
 * group), then whether it hangs normal artworks or AI-generated ones. Hook-free so it can be tested; the caller owns the
 * step in `pendingType`.
 */
export function CreateExhibitionChoice({ role, pendingType, creating, onPickType, onCreate, onBack }: {
  role: "admin" | "artist";
  pendingType: NewExhibitionType | null;
  creating: boolean;
  onPickType: (type: NewExhibitionType) => void;
  onCreate: (type: NewExhibitionType, content: NewExhibitionContent) => void;
  onBack: () => void;
}) {
  const options = exhibitionTypeOptions(role);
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
  const aiAvailable = aiFillModeFor(pendingType) !== null;
  return (
    <>
      <p className="mt-6 text-body-sm text-muted-foreground">{chosen.title}: what will it show?</p>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <button key="regular" type="button" disabled={creating} onClick={() => onCreate(pendingType, "regular")} className={CARD}>
          <span className="block font-medium">Normal exhibition</span>
          <span className="mt-2 block text-body-sm text-muted-foreground">Original artworks, including works that are for sale.</span>
        </button>
        <button key="ai" type="button" disabled={creating || !aiAvailable} onClick={() => onCreate(pendingType, "ai")} className={CARD}>
          <span className="block font-medium">AI exhibition</span>
          <span className="mt-2 block text-body-sm text-muted-foreground">
            {aiAvailable ? "AI-generated works, shown for viewing only and never sold." : "Not available for a group exhibition you host: AI exhibitions are always open to visitors."}
          </span>
        </button>
      </div>
      <button type="button" disabled={creating} onClick={onBack} className="mt-4 text-body-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">Back</button>
    </>
  );
}
