"use client";

import * as React from "react";
import { Trash2 } from "lucide-react";
import type { MusicTrack } from "@atelier/contracts";
import { MusicPicker } from "@/components/admin/MusicPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiFetch, ApiError } from "@/lib/client/api";

const megabytes = (bytes: number) => `${(bytes / 1048576).toFixed(1)} MB`;

/** Admin Config: which track plays across the storefront, plus the library (upload converts to a small MP3; delete). */
export function MusicConfigCard({ music, onSaved }: { music: { homeTrackId: string | null; tracks: MusicTrack[] }; onSaved: () => void }) {
  const [home, setHome] = React.useState<string | null>(music.homeTrackId);
  const [file, setFile] = React.useState<File | null>(null);
  const [title, setTitle] = React.useState("");
  const [busy, setBusy] = React.useState<"save" | "upload" | "delete" | null>(null);
  const [confirming, setConfirming] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const fileInput = React.useRef<HTMLInputElement>(null);

  async function run(kind: NonNullable<typeof busy>, job: () => Promise<void>) {
    setBusy(kind);
    setError(null);
    try {
      await job();
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "That did not work. Try again.");
    } finally {
      setBusy(null);
    }
  }

  const save = () => run("save", async () => { await apiFetch("/api/admin/config/music", { method: "PUT", body: JSON.stringify({ trackId: home }) }); });

  const upload = () =>
    run("upload", async () => {
      if (!file) return;
      const body = new FormData();
      body.set("file", file);
      if (title.trim()) body.set("title", title.trim());
      const response = await fetch("/api/admin/music", { method: "POST", body });
      if (!response.ok) throw new ApiError((await response.json().catch(() => null))?.error ?? "Could not upload that file", response.status);
      setFile(null);
      setTitle("");
      if (fileInput.current) fileInput.current.value = "";
    });

  const remove = (id: string) =>
    run("delete", async () => {
      await apiFetch(`/api/admin/music/${encodeURIComponent(id)}`, { method: "DELETE" });
      setConfirming(null);
    });

  return (
    <section className="rise-in rounded-lg border border-border bg-surface p-6" style={{ "--i": 2 } as React.CSSProperties}>
      <h2 className="font-display text-h3 text-foreground">Homepage music</h2>
      <p className="mt-1 text-body-sm text-muted-foreground">Plays quietly on every storefront page except exhibitions with their own track. Visitors can mute it or change the volume.</p>

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <MusicPicker tracks={music.tracks} value={home} onChange={setHome} noneLabel="No music" disabled={busy !== null} />
        </div>
        <Button onClick={save} disabled={busy !== null || home === music.homeTrackId}>{busy === "save" ? "Saving" : "Save"}</Button>
      </div>

      <h3 className="mt-8 text-label font-medium text-foreground">Library</h3>
      {music.tracks.length === 0 ? (
        <p className="mt-2 text-body-sm text-muted-foreground">No tracks yet. Upload one below.</p>
      ) : (
        <ul className="mt-2 divide-y divide-border">
          {music.tracks.map((track) => (
            <li key={track.id} className="flex min-h-11 items-center justify-between gap-3 py-1">
              <span className="min-w-0 truncate text-body-sm text-foreground" title={track.title}>{track.title}</span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="text-caption tabular-nums text-muted-foreground">{megabytes(track.sizeBytes)}</span>
                {confirming === track.id ? (
                  <>
                    <Button size="sm" variant="outline" className="text-destructive-foreground" disabled={busy !== null} onClick={() => void remove(track.id)}>{busy === "delete" ? "Deleting" : "Delete for good"}</Button>
                    <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => setConfirming(null)}>Cancel</Button>
                  </>
                ) : (
                  <Button size="icon" variant="ghost" aria-label={`Delete ${track.title}`} disabled={busy !== null} onClick={() => setConfirming(track.id)}>
                    <Trash2 aria-hidden />
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      <h3 className="mt-8 text-label font-medium text-foreground">Add a track</h3>
      <p className="mt-1 text-caption text-muted-foreground">FLAC, WAV, OGG or MP3, up to 120 MB. It is converted to a small MP3 (192 kbps), which can take a few seconds.</p>
      <div className="mt-3 flex flex-col gap-3">
        <input
          ref={fileInput}
          type="file"
          accept=".flac,.wav,.ogg,.mp3"
          aria-label="Audio file"
          disabled={busy !== null}
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          className="focus-ring block w-full text-body-sm text-foreground file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-md file:border file:border-border-strong file:bg-transparent file:px-4 file:text-label"
        />
        <Input value={title} maxLength={80} aria-label="Track title" placeholder="Title (defaults to the file name)" disabled={busy !== null} onChange={(event) => setTitle(event.target.value)} />
        <Button className="w-fit" onClick={() => void upload()} disabled={busy !== null || !file}>{busy === "upload" ? "Converting…" : "Upload"}</Button>
      </div>

      {error ? <p role="alert" className="mt-4 rounded-md border border-destructive bg-destructive-soft px-3 py-2 text-body-sm text-destructive-foreground">{error}</p> : null}
    </section>
  );
}
