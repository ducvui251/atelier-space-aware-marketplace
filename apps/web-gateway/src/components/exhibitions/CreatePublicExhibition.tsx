"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { GALLERY_ARTWORK_SLOTS, type Artwork, type Exhibition } from "@atelier/contracts";
import { apiFetch } from "@/lib/client/api";
import { useAuth } from "@/lib/client/hooks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function CreatePublicExhibition() {
  const { currentUser } = useAuth();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [model, setModel] = useState(Object.keys(GALLERY_ARTWORK_SLOTS)[0]);
  const [styles, setStyles] = useState<string[]>([]);
  const [style, setStyle] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (currentUser?.role === "admin") apiFetch<{ items: Artwork[] }>("/api/exhibitions/artworks").then(result => setStyles([...new Set(result.items.flatMap(a => a.style))].sort())).catch(() => setError("Không tải được chủ đề."));
  }, [currentUser?.role]);
  if (currentUser?.role !== "admin") return null;
  return <form className="my-5 grid gap-3 rounded border border-border p-4" onSubmit={async e => {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const exhibition = await apiFetch<Exhibition>("/api/exhibitions", { method: "POST", body: JSON.stringify({ type: "public", title, slug, themeStyle: style, roomTemplateId: model }) });
      await apiFetch(`/api/exhibitions/${exhibition.id}`, { method: "PATCH", body: JSON.stringify({ status: "published" }) });
      router.push(`/exhibitions/${exhibition.slug}`);
    } catch (error) { setError(error instanceof Error ? error.message : "Không tạo được exhibition."); }
    finally { setBusy(false); }
  }}>
    <p className="font-medium">Tạo public exhibition</p>
    <label>Tên<Input required value={title} onChange={e => setTitle(e.target.value)} /></label>
    <label>Đường dẫn<Input required pattern="[a-z0-9]+(-[a-z0-9]+)*" value={slug} onChange={e => setSlug(e.target.value)} /></label>
    <label>Model<select className="ml-2 rounded border bg-surface p-2" value={model} onChange={e => setModel(e.target.value)}>{Object.keys(GALLERY_ARTWORK_SLOTS).map(id => <option key={id}>{id}</option>)}</select></label>
    <label>Chủ đề<select required className="ml-2 rounded border bg-surface p-2" value={style} onChange={e => setStyle(e.target.value)}><option value="">Chọn style hiện có</option>{styles.map(s => <option key={s}>{s}</option>)}</select></label>
    <p>Model, bố cục và chủ đề được khóa khi công khai.</p>
    <Button disabled={busy || !style}>Tạo và công khai</Button>
    {error && <p role="alert">{error}</p>}
  </form>;
}
