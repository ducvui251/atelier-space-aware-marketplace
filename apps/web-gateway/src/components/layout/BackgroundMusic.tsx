"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { Volume2, VolumeX } from "lucide-react";
import { musicScopeFor } from "@/lib/music/page-route";

const STORAGE_KEY = "atelier-music";
const DEFAULTS = { volume: 0.4, muted: false };
type Prefs = typeof DEFAULTS;
type PlayingTrack = { id: string; title: string; url: string };

/** What the reader last chose, from localStorage text; anything unreadable gives the defaults. */
export function parsePrefs(raw: string | null): Prefs {
  try {
    const data = JSON.parse(raw ?? "");
    const volume = Number(data.volume);
    return { volume: Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : DEFAULTS.volume, muted: data.muted === true };
  } catch {
    return DEFAULTS;
  }
}

/** The same track keeps playing across pages (no restart); a different one replaces it; none means silence. */
export function trackIdToPlay(current: string | null, next: { id: string } | null): "keep" | "swap" | "stop" {
  if (!next) return "stop";
  return next.id === current ? "keep" : "swap";
}

const UNLOCK_EVENTS = ["pointerdown", "keydown", "touchend"] as const;
const waiting = new WeakSet<HTMLAudioElement>();

/** Play now; browsers refuse sound before the first tap or key, so then wait for one and try again. */
function startWhenAllowed(el: HTMLAudioElement) {
  void el.play().catch(() => {
    if (!el.getAttribute("src") || waiting.has(el)) return;
    waiting.add(el);
    const retry = () => {
      UNLOCK_EVENTS.forEach((name) => removeEventListener(name, retry));
      waiting.delete(el);
      startWhenAllowed(el);
    };
    UNLOCK_EVENTS.forEach((name) => addEventListener(name, retry));
  });
}

/** z-[46]: over the full-screen exhibition viewer (z-45, ExhibitionLandingClient), under dialogs (z-50). */
/** A faint speaker at the bottom right (inverted against whatever is behind it, so it shows on the dark hero and the light page alike); the volume slider and a background appear only under the pointer or focus. */
export function MusicControl({ silent, volume, onToggle, onVolume }: { silent: boolean; volume: number; onToggle: () => void; onVolume: (volume: number) => void }) {
  const reveal = "group-hover:opacity-100 group-focus-within:opacity-100";
  return (
    <div className="group fixed bottom-2 right-2 z-[46] sm:bottom-4 sm:right-4 flex items-center rounded-full border border-transparent p-0.5 text-foreground transition-colors duration-150 hover:border-border hover:bg-background/85 hover:shadow-sm hover:backdrop-blur-sm focus-within:border-border focus-within:bg-background/85 focus-within:shadow-sm focus-within:backdrop-blur-sm">
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={silent ? 0 : volume}
        onChange={(event) => onVolume(Number(event.target.value))}
        aria-label="Music volume"
        className={`hidden h-11 w-0 cursor-pointer opacity-0 accent-primary transition-[width,opacity] duration-150 group-hover:w-24 group-focus-within:w-24 sm:block ${reveal}`}
      />
      <button
        type="button"
        aria-label={silent ? "Unmute music" : "Mute music"}
        aria-pressed={silent}
        onClick={onToggle}
        className={`focus-ring flex size-9 items-center justify-center rounded-full sm:size-11 text-white mix-blend-difference opacity-50 transition-opacity duration-150 hover:bg-muted group-hover:text-foreground group-hover:mix-blend-normal group-focus-within:text-foreground group-focus-within:mix-blend-normal ${reveal}`}
      >
        {silent ? <VolumeX aria-hidden className="size-5" /> : <Volume2 aria-hidden className="size-5" />}
      </button>
    </div>
  );
}

/** The storefront's quiet music: on from the start, looping, the track chosen by the admin for this page (see /api/site/music). */
export function BackgroundMusic() {
  const audio = React.useRef<HTMLAudioElement>(null);
  const playing = React.useRef<string | null>(null);
  const [track, setTrack] = React.useState<PlayingTrack | null>(null);
  const [prefs, setPrefs] = React.useState<Prefs>(DEFAULTS);
  const slug = musicScopeFor(usePathname()).exhibitionSlug;

  // The reader's saved volume and mute.
  React.useEffect(() => {
    let saved = DEFAULTS;
    try {
      saved = parsePrefs(localStorage.getItem(STORAGE_KEY));
    } catch {} // storage blocked: the defaults will do
    setPrefs(saved);
    if (audio.current) {
      audio.current.volume = saved.volume;
      audio.current.muted = saved.muted;
    }
  }, []);

  // Which track this page wants. Only a different track id touches the audio element; a failed lookup leaves the music as it is.
  React.useEffect(() => {
    const el = audio.current;
    if (!el) return;
    let cancelled = false;
    fetch(`/api/site/music${slug ? `?exhibition=${encodeURIComponent(slug)}` : ""}`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { track?: PlayingTrack | null } | null) => {
        if (cancelled || !data || data.track === undefined) return;
        const next = data.track && typeof data.track.id === "string" && typeof data.track.url === "string" ? data.track : null;
        const decision = trackIdToPlay(playing.current, next);
        if (decision === "keep") return;
        if (decision === "stop" || !next) {
          el.pause();
          el.removeAttribute("src");
          el.load();
          playing.current = null;
          setTrack(null);
          return;
        }
        playing.current = next.id;
        setTrack(next);
        el.src = next.url;
        el.load();
        startWhenAllowed(el);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [slug]);

  // Other sound (the exhibition tour's narration) takes over: the music rests until it stops.
  React.useEffect(() => {
    const el = audio.current;
    if (!el) return;
    let resting = false;
    const other = (event: Event) => event.target !== el && event.target instanceof HTMLMediaElement;
    const onPlay = (event: Event) => {
      if (other(event) && !el.paused) {
        resting = true;
        el.pause();
      }
    };
    const onStop = (event: Event) => {
      if (other(event) && resting) {
        resting = false;
        void el.play().catch(() => {});
      }
    };
    document.addEventListener("play", onPlay, true);
    document.addEventListener("pause", onStop, true);
    document.addEventListener("ended", onStop, true);
    return () => {
      document.removeEventListener("play", onPlay, true);
      document.removeEventListener("pause", onStop, true);
      document.removeEventListener("ended", onStop, true);
    };
  }, []);

  function update(next: Prefs) {
    setPrefs(next);
    if (audio.current) {
      audio.current.volume = next.volume;
      audio.current.muted = next.muted;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {}
  }

  const silent = prefs.muted || prefs.volume === 0;
  return (
    <>
      <audio ref={audio} loop preload="none" />
      {track ? (
        <MusicControl
          silent={silent}
          volume={prefs.volume}
          onToggle={() => update({ volume: prefs.volume === 0 ? DEFAULTS.volume : prefs.volume, muted: !silent })}
          onVolume={(volume) => update({ volume, muted: volume === 0 })}
        />
      ) : null}
    </>
  );
}
