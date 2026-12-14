"use client";

import { useState } from "react";
import Link from "next/link";
import { getGroupExhibitionSlots, type Exhibition, type ExhibitionPlacement } from "@atelier/contracts";
import { useApiResource, useAuth } from "@/lib/client/hooks";
import { apiFetch } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { PublicContributions } from "./PublicContributions";

export function GroupExhibitionSettings({ exhibition, artworkTitles, onChanged, onContributionsChanged }: { exhibition: Exhibition; artworkTitles: ReadonlyMap<string, string>; onChanged: (value: Exhibition) => void; onContributionsChanged?: () => void }) {
  const isAi = exhibition.contentKind === "ai";
  const { currentUser } = useAuth();
  const { data: catalogStyles, error: styleError } = useApiResource<{ items: string[] }>(isAi || exhibition.firstPublishedAt ? null : "/api/exhibitions/artworks?styles=1");
  const { data: placements, refresh } = useApiResource<{ items: ExhibitionPlacement[] }>(`/api/exhibitions/${exhibition.id}/placements`);
  const [theme, setTheme] = useState(exhibition.themeStyle ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const styles = [...new Set([...(exhibition.themeStyle ? [exhibition.themeStyle] : []), ...(catalogStyles?.items ?? [])])].sort();
  const slotCount = getGroupExhibitionSlots(exhibition.roomTemplateId, exhibition.scene).length;
  return <div className="grid gap-5 p-4">
    <div><h2 className="font-medium text-foreground">Add Content</h2><p className="mt-1 text-caption text-muted-foreground">Group Exhibition</p></div>
    <div className="rounded-lg border border-border bg-background p-3"><p className="text-sm font-medium text-foreground">Artist contributions</p><p className="mt-2 text-xs leading-relaxed text-muted-foreground">Verified artists add their own verified artworks when you open the exhibition for artists. Choose a theme to guide contributions.</p><p className="mt-3 text-xs text-muted-foreground">{placements?.items.length ?? 0} artworks · {slotCount} contribution positions</p></div>
    {isAi ? <div className="rounded-lg border border-border bg-muted p-3 text-body-sm"><p className="font-medium text-foreground">Exhibition theme: {exhibition.themeStyle ?? "AI-generated"}</p><p className="mt-1 text-caption text-muted-foreground">An AI exhibition hangs only AI-generated artworks. They are for viewing and are never sold.</p></div> : <label className="grid gap-2 text-body-sm">Exhibition theme
      <select className="rounded-md border border-border bg-surface p-3" value={theme} disabled={!!exhibition.firstPublishedAt || busy} onChange={e => setTheme(e.target.value)}>
        <option value="">Choose an artwork style</option>{styles.map(style => <option key={style}>{style}</option>)}
      </select>
    </label>}
    {!isAi && !exhibition.firstPublishedAt && <Button disabled={!theme || busy || theme === exhibition.themeStyle} onClick={async () => {
      setBusy(true); setError("");
      try { onChanged(await apiFetch<Exhibition>(`/api/exhibitions/${exhibition.id}`, { method: "PATCH", body: JSON.stringify({ themeStyle: theme }) })); }
      catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save theme."); }
      finally { setBusy(false); }
    }}>{busy ? "Saving…" : "Save theme"}</Button>}
    {(error || styleError) && <p role="alert" className="text-destructive">{error || styleError}</p>}
    <p className="text-caption text-muted-foreground">The gallery layout and theme lock when you open for artists.</p>
    {currentUser?.role === "artist" && exhibition.status === "artists" && <Button asChild variant="outline"><Link href={`/exhibitions/contribute/${encodeURIComponent(exhibition.id)}`}>Add my own artworks</Link></Button>}
    {exhibition.firstPublishedAt && <PublicContributions exhibition={exhibition} placements={placements?.items ?? []} artworkTitles={artworkTitles} onChanged={() => { refresh(); onContributionsChanged?.(); }} />}
  </div>;
}
