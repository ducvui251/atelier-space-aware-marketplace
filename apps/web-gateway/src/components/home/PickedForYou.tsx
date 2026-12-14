"use client";

import * as React from "react";
import { moodLabel, type MoodSlug } from "@atelier/contracts";
import type { Artwork } from "@/types";
import { ArtworkGrid } from "@/components/artwork/ArtworkGrid";
import { Section } from "@/components/layout/Section";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { PageContainer } from "@/components/layout/PageContainer";
import { useAuth } from "@/lib/client/hooks";
import { readSignals, TASTE_EVENT } from "@/lib/client/taste-signals";

interface Picks {
  items: Artwork[];
  fresh: string[];
  basis: { mood: MoodSlug; kind: "mood" | "view" | "save" | "cart" } | null;
}

const VERB = { view: "viewed", save: "saved" } as const;

/** "Because you saved Calm works": the strongest thing the visitor did towards the mood most picks follow. */
export function reasonFor(basis: Picks["basis"]): string {
  if (!basis) return "Based on what you have looked at";
  const mood = moodLabel(basis.mood) ?? basis.mood;
  if (basis.kind === "mood") return `Because you explored ${mood}`;
  if (basis.kind === "cart") return `Because you added ${mood.toLowerCase()} works to your cart`;
  return `Because you ${VERB[basis.kind]} ${mood.toLowerCase()} works`;
}

/**
 * Home "Picked for you". A first-time visitor has nothing to go on, so nothing shows (the most-viewed carousel covers
 * them); after a mood click, a work opened, saved or carted, it appears with picks scored from those actions.
 */
export function PickedForYou() {
  const { currentUser } = useAuth();
  const [picks, setPicks] = React.useState<Picks | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const signals = readSignals();
      if (signals.length === 0 && currentUser?.role !== "buyer") return setPicks(null);
      try {
        const response = await fetch("/api/recommendations/picked", {
          method: "POST",
          headers: { "content-type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ signals }),
        });
        const body = (await response.json()) as Picks;
        if (!cancelled) setPicks(response.ok ? body : null);
      } catch {
        if (!cancelled) setPicks(null);
      }
    };
    void load();
    window.addEventListener(TASTE_EVENT, load);
    return () => {
      cancelled = true;
      window.removeEventListener(TASTE_EVENT, load);
    };
  }, [currentUser?.id, currentUser?.role]);

  if (!picks || picks.items.length === 0) return null;
  const fresh = new Set(picks.fresh);
  return (
    <Section spacing="compact">
      <PageContainer>
      <SectionHeader eyebrow={reasonFor(picks.basis)} title="Picked for you" description="Works close to what you like, with a couple of different moods mixed in." />
      <ArtworkGrid artworks={picks.items} columns={4} className="mt-10" />
      {fresh.size ? <p className="mt-4 text-caption text-muted-foreground">{fresh.size} of these are a change of pace, from moods you have not explored yet.</p> : null}
      </PageContainer>
    </Section>
  );
}
